import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppStore } from '../../app/store';
import { auditAccessibility } from '../../test/auditAccessibility';
import StoreHoursPage from './StoreHoursPage';

function response(status, body) {
    return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function renderPage(openingHoursService) {
    return render(
        <Provider store={createAppStore()}>
            <MemoryRouter><StoreHoursPage openingHoursService={openingHoursService} /></MemoryRouter>
        </Provider>,
    );
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

describe('page des horaires', () => {
    it('indique que la fonctionnalité est indisponible sans service', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, { id: 'store-123' })));
        const { container } = renderPage();

        expect(await screen.findByText('La gestion des horaires sera bientôt disponible.')).toBeTruthy();
        expect(screen.queryByRole('form', { name: 'Horaires d’ouverture' })).toBeNull();
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('invite à créer le commerce lorsqu’il est absent', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(404)));
        const service = { load: vi.fn(), save: vi.fn() };
        renderPage(service);

        expect((await screen.findByRole('link', { name: 'Créer mon commerce' })).getAttribute('href'))
            .toBe('/merchant/store');
        expect(service.load).not.toHaveBeenCalled();
    });

    it('permet de réessayer après une erreur de chargement du commerce', async () => {
        vi.stubGlobal('fetch', vi.fn()
            .mockResolvedValueOnce(response(500))
            .mockResolvedValueOnce(response(200, { id: 'store-123' })));
        renderPage();

        expect((await screen.findByRole('alert')).textContent).toContain('Impossible de charger le commerce.');
        fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
        expect(await screen.findByText('La gestion des horaires sera bientôt disponible.')).toBeTruthy();
    });

    it('charge et enregistre les horaires depuis la page dédiée', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, { id: 'store-123' })));
        const service = {
            load: vi.fn().mockResolvedValue([[{ openTime: '09:00', closeTime: '12:00' }], [], [], [], [], [], []]),
            save: vi.fn().mockResolvedValue(),
        };
        renderPage(service);

        const monday = within(await screen.findByRole('group', { name: 'Lundi' }));
        expect(monday.getByLabelText('Ouverture plage 1').value).toBe('09:00');
        expect(service.load).toHaveBeenCalledWith('store-123');
        fireEvent.change(monday.getByLabelText('Ouverture plage 1'), { target: { value: '10:00' } });
        fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les horaires' }));

        expect(await screen.findByText('Horaires enregistrés.')).toBeTruthy();
        expect(service.save).toHaveBeenCalledWith('store-123', [
            { dayOfWeek: 1, slots: [{ openTime: '10:00', closeTime: '12:00' }] },
            ...Array.from({ length: 6 }, (_, index) => ({ dayOfWeek: index + 2, slots: [] })),
        ]);
        expect(fetch).toHaveBeenCalledTimes(1);
    });

    it('annonce le chargement des horaires avant d’afficher l’éditeur', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, { id: 'store-123' })));
        let finishLoading;
        const service = {
            load: vi.fn(() => new Promise((resolve) => { finishLoading = resolve; })),
            save: vi.fn(),
        };
        renderPage(service);

        expect(await screen.findByText('Chargement des horaires…')).toBeTruthy();
        expect(screen.queryByRole('form', { name: 'Horaires d’ouverture' })).toBeNull();
        await waitFor(() => expect(service.load).toHaveBeenCalledWith('store-123'));
        finishLoading([[], [], [], [], [], [], []]);
        expect(await screen.findByRole('form', { name: 'Horaires d’ouverture' })).toBeTruthy();
    });

    it.each([
        [[{ openTime: 'invalide', closeTime: '12:00' }]],
        [[{ openTime: '09:00', closeTime: '12:00' }, { openTime: '11:00', closeTime: '13:00' }]],
        [Array.from({ length: 5 }, (_, index) => ({
            openTime: `${String(index + 9).padStart(2, '0')}:00`,
            closeTime: `${String(index + 10).padStart(2, '0')}:00`,
        }))],
    ])('refuse des horaires chargés non valides', async (monday) => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, { id: 'store-123' })));
        const service = {
            load: vi.fn().mockResolvedValue([monday, [], [], [], [], [], []]),
            save: vi.fn(),
        };
        renderPage(service);

        expect(await screen.findByText('Impossible de charger les horaires. Réessayez.')).toBeTruthy();
        expect(screen.queryByRole('form', { name: 'Horaires d’ouverture' })).toBeNull();
        expect(service.save).not.toHaveBeenCalled();
    });

    it('permet de réessayer après un chargement invalide et conserve la saisie après échec de sauvegarde', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, { id: 'store-123' })));
        const service = {
            load: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([[], [], [], [], [], [], []]),
            save: vi.fn().mockRejectedValue(new Error('offline')),
        };
        renderPage(service);

        expect(await screen.findByText('Impossible de charger les horaires. Réessayez.')).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
        const monday = within(await screen.findByRole('group', { name: 'Lundi' }));
        fireEvent.click(monday.getByRole('checkbox', { name: 'Fermé' }));
        fireEvent.change(monday.getByLabelText('Ouverture plage 1'), { target: { value: '09:00' } });
        fireEvent.change(monday.getByLabelText('Fermeture plage 1'), { target: { value: '12:00' } });
        fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les horaires' }));

        expect(await screen.findByText('Impossible d’enregistrer les horaires. Réessayez.')).toBeTruthy();
        expect(monday.getByLabelText('Ouverture plage 1').value).toBe('09:00');
        expect(screen.queryByText('Horaires enregistrés.')).toBeNull();
    });
});
