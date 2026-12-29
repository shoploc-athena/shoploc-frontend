import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { auditAccessibility } from '../../test/auditAccessibility';
import OpeningHoursEditor from './OpeningHoursEditor';

function day(name) {
    return within(screen.getByRole('group', { name }));
}

function openDay(name) {
    fireEvent.click(day(name).getByRole('checkbox', { name: 'Fermé' }));
}

function setSlot(name, index, open, close) {
    fireEvent.change(day(name).getByLabelText(`Ouverture plage ${index}`), { target: { value: open } });
    fireEvent.change(day(name).getByLabelText(`Fermeture plage ${index}`), { target: { value: close } });
}

afterEach(() => {
    vi.restoreAllMocks();
});

describe('éditeur des horaires', () => {
    it('affiche les sept jours fermés dans des groupes étiquetés, sans violation axe', async () => {
        const { container } = render(<OpeningHoursEditor onSave={vi.fn()} />);
        expect(screen.getAllByRole('group')).toHaveLength(7);
        for (const name of ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']) {
            expect(day(name).getByRole('checkbox', { name: 'Fermé' }).checked).toBe(true);
        }
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('transmet deux plages et les jours fermés dans l’ordre de la semaine', async () => {
        const onSave = vi.fn();
        render(<OpeningHoursEditor onSave={onSave} />);
        openDay('Lundi');
        setSlot('Lundi', 1, '09:00', '12:00');
        fireEvent.click(day('Lundi').getByRole('button', { name: 'Ajouter une plage' }));
        setSlot('Lundi', 2, '13:00', '18:00');
        fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les horaires' }));
        expect(onSave).toHaveBeenCalledOnce();
        expect(onSave.mock.calls[0][0]).toEqual([
            { dayOfWeek: 1, slots: [
                { openTime: '09:00', closeTime: '12:00' },
                { openTime: '13:00', closeTime: '18:00' },
            ] },
            ...Array.from({ length: 6 }, (_, index) => ({ dayOfWeek: index + 2, slots: [] })),
        ]);
        expect(await screen.findByText('Horaires enregistrés.')).toBeTruthy();
    });

    it('bloque une plage invalide et relie l’erreur aux deux champs', async () => {
        const onSave = vi.fn();
        const { container } = render(<OpeningHoursEditor onSave={onSave} />);
        openDay('Lundi');
        setSlot('Lundi', 1, '17:00', '09:00');
        fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les horaires' }));
        const error = day('Lundi').getByText('La fermeture doit être après l’ouverture.');
        expect(screen.getByRole('alert').textContent).toMatch(/Vérifiez/);
        expect(day('Lundi').getByLabelText('Ouverture plage 1').getAttribute('aria-describedby')).toBe(error.id);
        expect(day('Lundi').getByLabelText('Fermeture plage 1').getAttribute('aria-describedby')).toBe(error.id);
        expect(document.activeElement).toBe(day('Lundi').getByLabelText('Ouverture plage 1'));
        expect(onSave).not.toHaveBeenCalled();
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('bloque les plages qui se chevauchent et indique les deux erreurs', () => {
        const onSave = vi.fn();
        render(<OpeningHoursEditor onSave={onSave} />);
        openDay('Lundi');
        setSlot('Lundi', 1, '09:00', '12:00');
        fireEvent.click(day('Lundi').getByRole('button', { name: 'Ajouter une plage' }));
        setSlot('Lundi', 2, '11:00', '14:00');
        fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les horaires' }));
        expect(day('Lundi').getAllByText('Les plages horaires ne doivent pas se chevaucher.')).toHaveLength(2);
        expect(onSave).not.toHaveBeenCalled();
    });

    it('copie les plages sur tous les autres jours sans lier les modifications', () => {
        render(<OpeningHoursEditor onSave={vi.fn()} />);
        openDay('Lundi');
        setSlot('Lundi', 1, '09:00', '12:00');
        vi.spyOn(window, 'confirm').mockReturnValue(true);
        fireEvent.click(day('Lundi').getByRole('button', { name: 'Copier sur les autres jours' }));
        expect(window.confirm).not.toHaveBeenCalled();
        expect(day('Dimanche').getByLabelText('Ouverture plage 1').value).toBe('09:00');
        setSlot('Mardi', 1, '10:00', '14:00');
        expect(day('Lundi').getByLabelText('Ouverture plage 1').value).toBe('09:00');
        expect(day('Dimanche').getByLabelText('Ouverture plage 1').value).toBe('09:00');
    });

    it('confirme le remplacement des plages existantes et respecte une annulation', () => {
        render(<OpeningHoursEditor onSave={vi.fn()} />);
        openDay('Lundi');
        setSlot('Lundi', 1, '09:00', '12:00');
        openDay('Mardi');
        setSlot('Mardi', 1, '13:00', '18:00');
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
        const copyButton = day('Lundi').getByRole('button', { name: 'Copier sur les autres jours' });

        fireEvent.click(copyButton);
        expect(confirm).toHaveBeenCalledWith(
            'Des plages déjà saisies seront remplacées. Voulez-vous continuer ?',
        );
        expect(day('Mardi').getByLabelText('Ouverture plage 1').value).toBe('13:00');

        confirm.mockReturnValue(true);
        fireEvent.click(copyButton);
        expect(day('Mardi').getByLabelText('Ouverture plage 1').value).toBe('09:00');
    });

    it('limite à quatre plages et permet leur suppression', () => {
        render(<OpeningHoursEditor onSave={vi.fn()} />);
        openDay('Lundi');
        for (let index = 0; index < 3; index += 1) {
            fireEvent.click(day('Lundi').getByRole('button', { name: 'Ajouter une plage' }));
        }
        expect(day('Lundi').getByRole('button', { name: 'Ajouter une plage' }).disabled).toBe(true);
        fireEvent.click(day('Lundi').getByRole('button', { name: 'Supprimer la plage 4 de Lundi' }));
        expect(day('Lundi').getByRole('button', { name: 'Ajouter une plage' }).disabled).toBe(false);
    });

    it('déplace le focus vers la nouvelle plage, puis vers une plage restante après suppression', () => {
        render(<OpeningHoursEditor onSave={vi.fn()} />);
        openDay('Lundi');
        const addButton = day('Lundi').getByRole('button', { name: 'Ajouter une plage' });
        addButton.focus();
        fireEvent.click(addButton);
        expect(document.activeElement).toBe(day('Lundi').getByLabelText('Ouverture plage 2'));
        const removeButton = day('Lundi').getByRole('button', { name: 'Supprimer la plage 2 de Lundi' });
        removeButton.focus();
        fireEvent.click(removeButton);
        expect(document.activeElement).toBe(day('Lundi').getByLabelText('Ouverture plage 1'));
        fireEvent.click(day('Lundi').getByRole('button', { name: 'Supprimer la plage 1 de Lundi' }));
        expect(document.activeElement).toBe(day('Lundi').getByRole('checkbox', { name: 'Fermé' }));
    });

    it('affiche les horaires initiaux sans modifier les données fournies', () => {
        const initialWeek = [
            [{ openTime: '09:00', closeTime: '12:00' }, { openTime: '13:00', closeTime: '18:00' }],
            [], [], [], [], [], [],
        ];
        render(<OpeningHoursEditor initialWeek={initialWeek} onSave={vi.fn()} />);
        expect(day('Lundi').getByLabelText('Ouverture plage 2').value).toBe('13:00');
        expect(day('Mardi').getByRole('checkbox', { name: 'Fermé' }).checked).toBe(true);
        setSlot('Lundi', 1, '10:00', '12:00');
        expect(initialWeek[0][0].openTime).toBe('09:00');
    });

    it('annonce l’enregistrement et empêche les modifications et doubles envois', async () => {
        let resolve;
        const onSave = vi.fn(() => new Promise((done) => { resolve = done; }));
        render(<OpeningHoursEditor onSave={onSave} />);
        openDay('Lundi');
        setSlot('Lundi', 1, '09:00', '12:00');
        const form = screen.getByRole('form', { name: 'Horaires d’ouverture' });
        fireEvent.submit(form);
        expect(screen.getByRole('status').textContent).toBe('Enregistrement des horaires…');
        expect(screen.getByRole('button', { name: 'Enregistrer les horaires' }).disabled).toBe(true);
        expect(screen.getByRole('group', { name: 'Lundi' }).disabled).toBe(true);
        fireEvent.submit(form);
        expect(onSave).toHaveBeenCalledOnce();
        await act(async () => { resolve(); });
        expect(screen.getByRole('status').textContent).toBe('Horaires enregistrés.');
    });

    it('conserve les horaires après une erreur et permet de réessayer', async () => {
        const onSave = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce();
        render(<OpeningHoursEditor onSave={onSave} />);
        openDay('Lundi');
        setSlot('Lundi', 1, '09:00', '12:00');
        fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les horaires' }));
        expect((await screen.findByRole('alert')).textContent).toBe('Impossible d’enregistrer les horaires. Réessayez.');
        expect(day('Lundi').getByLabelText('Ouverture plage 1').value).toBe('09:00');
        fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les horaires' }));
        expect(await screen.findByText('Horaires enregistrés.')).toBeTruthy();
        expect(onSave).toHaveBeenCalledTimes(2);
    });

    it('conserve les autres erreurs lors de la correction d’un jour', () => {
        render(<OpeningHoursEditor onSave={vi.fn()} />);
        openDay('Lundi');
        openDay('Mardi');
        fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les horaires' }));
        setSlot('Lundi', 1, '09:00', '12:00');
        expect(day('Mardi').getByText(/Renseignez une heure/)).toBeTruthy();
        expect(screen.getByRole('alert').textContent).toMatch(/Vérifiez/);
    });
});
