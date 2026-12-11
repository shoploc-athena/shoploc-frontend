import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { auditAccessibility } from '../../test/auditAccessibility';
import AddressPicker from './AddressPicker';
import { searchAddresses } from './addressSearch';

vi.mock('./addressSearch', () => ({ searchAddresses: vi.fn() }));

const suggestions = [
    { address: '12 rue Nationale, Lille', latitude: 50.640224, longitude: 3.062451 },
    { address: '14 rue Nationale, Lille', latitude: 50.6403, longitude: 3.0625 },
];

function Form({ onSelect, address: initialAddress = '', ...props }) {
    const [address, setAddress] = useState(initialAddress);
    return (
        <AddressPicker
            {...props}
            address={address}
            onChange={setAddress}
            onSelect={(selection) => {
                setAddress(selection.address);
                onSelect?.(selection);
            }}
        />
    );
}

function addressInput() {
    return screen.getByRole('combobox', { name: 'Adresse' });
}

async function typeAndSearch(value = 'rue Nationale') {
    fireEvent.change(addressInput(), { target: { value } });
    await act(async () => {
        await vi.advanceTimersByTimeAsync(300);
    });
}

beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(searchAddresses).mockResolvedValue(suggestions);
});

afterEach(() => {
    vi.useRealTimers();
    vi.resetAllMocks();
});

describe('AddressPicker', () => {
    it.each(['l', 'li', ' li ', '😀a'])(
        'ne recherche pas une saisie de moins de trois caractères utiles : %s',
        async (value) => {
            render(<Form />);
            fireEvent.change(addressInput(), { target: { value } });

            await act(async () => {
                await vi.advanceTimersByTimeAsync(1000);
            });

            expect(searchAddresses).not.toHaveBeenCalled();
            expect(screen.getByRole('status').textContent)
                .toBe('Saisissez au moins 3 caractères pour les suggestions.');
            expect(screen.queryByRole('listbox')).toBeNull();
        },
    );

    it('recherche à partir de trois caractères après le délai de 300 ms', async () => {
        render(<Form />);
        fireEvent.change(addressInput(), { target: { value: 'lil' } });

        await act(async () => {
            await vi.advanceTimersByTimeAsync(299);
        });
        expect(searchAddresses).not.toHaveBeenCalled();

        await act(async () => {
            await vi.advanceTimersByTimeAsync(1);
        });
        expect(searchAddresses).toHaveBeenCalledTimes(1);
        expect(searchAddresses).toHaveBeenCalledWith('lil', expect.any(AbortSignal));
        expect(screen.getAllByRole('option')).toHaveLength(2);
    });

    it('annule la recherche et ignore sa réponse si la saisie repasse sous trois caractères', async () => {
        let resolveSearch;
        vi.mocked(searchAddresses).mockImplementationOnce(() => new Promise((resolve) => {
            resolveSearch = resolve;
        }));
        render(<Form />);
        await typeAndSearch('lil');
        const signal = vi.mocked(searchAddresses).mock.calls[0][1];

        fireEvent.change(addressInput(), { target: { value: 'li' } });
        expect(signal.aborted).toBe(true);
        await act(async () => {
            resolveSearch(suggestions);
            await vi.advanceTimersByTimeAsync(1000);
        });

        expect(searchAddresses).toHaveBeenCalledTimes(1);
        expect(screen.getByRole('status').textContent).toContain('Saisissez au moins 3 caractères');
        expect(screen.queryByRole('listbox')).toBeNull();
    });

    it('ne recherche pas une adresse déjà présente à l’ouverture du formulaire', async () => {
        render(<Form address="12 rue Nationale, Lille" />);

        await act(async () => {
            await vi.advanceTimersByTimeAsync(1000);
        });

        expect(addressInput().value).toBe('12 rue Nationale, Lille');
        expect(searchAddresses).not.toHaveBeenCalled();
    });

    it('attend 300 ms après la dernière frappe et annonce le chargement', async () => {
        render(<Form />);
        fireEvent.change(addressInput(), { target: { value: 'rue' } });
        expect(screen.getByRole('status').textContent).toContain('Recherche');

        await act(async () => {
            await vi.advanceTimersByTimeAsync(299);
        });
        expect(searchAddresses).not.toHaveBeenCalled();

        fireEvent.change(addressInput(), { target: { value: 'rue Nationale' } });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(299);
        });
        expect(searchAddresses).not.toHaveBeenCalled();

        await act(async () => {
            await vi.advanceTimersByTimeAsync(1);
        });
        expect(searchAddresses).toHaveBeenCalledTimes(1);
        expect(searchAddresses).toHaveBeenCalledWith('rue Nationale', expect.any(AbortSignal));
        expect(screen.getAllByRole('option')).toHaveLength(2);
    });

    it('parcourt les suggestions au clavier et transmet les coordonnées à six décimales', async () => {
        const onSelect = vi.fn();
        render(<Form onSelect={onSelect} />);
        const input = addressInput();
        input.focus();
        await typeAndSearch();

        fireEvent.keyDown(input, { key: 'ArrowUp' });
        const lastOption = screen.getAllByRole('option')[1];
        expect(input.getAttribute('aria-activedescendant')).toBe(lastOption.id);
        expect(lastOption.getAttribute('aria-selected')).toBe('true');

        fireEvent.keyDown(input, { key: 'ArrowDown' });
        fireEvent.keyDown(input, { key: 'Enter' });

        expect(onSelect).toHaveBeenCalledWith({
            address: suggestions[0].address,
            latitude: '50.640224',
            longitude: '3.062451',
        });
        expect(input.value).toBe(suggestions[0].address);
        expect(document.activeElement).toBe(input);
        expect(input.getAttribute('aria-expanded')).toBe('false');
        expect(screen.queryByRole('listbox')).toBeNull();
    });

    it('sélectionne une suggestion à la souris sans faire perdre le focus au champ', async () => {
        const onSelect = vi.fn();
        render(<Form onSelect={onSelect} />);
        addressInput().focus();
        await typeAndSearch();
        const option = screen.getAllByRole('option')[1];

        expect(fireEvent.mouseDown(option)).toBe(false);
        fireEvent.click(option);

        expect(onSelect).toHaveBeenCalledWith({
            address: suggestions[1].address,
            latitude: '50.640300',
            longitude: '3.062500',
        });
        expect(document.activeElement).toBe(addressInput());
        expect(screen.queryByRole('listbox')).toBeNull();
    });

    it.each(['Escape', 'blur', 'clear'])('ferme les suggestions avec %s', async (action) => {
        const onSelect = vi.fn();
        render(<Form onSelect={onSelect} />);
        await typeAndSearch();
        const signal = vi.mocked(searchAddresses).mock.calls[0][1];

        if (action === 'Escape') fireEvent.keyDown(addressInput(), { key: 'Escape' });
        if (action === 'blur') fireEvent.blur(addressInput());
        if (action === 'clear') fireEvent.change(addressInput(), { target: { value: '' } });

        expect(screen.queryByRole('listbox')).toBeNull();
        expect(addressInput().hasAttribute('aria-activedescendant')).toBe(false);
        expect(onSelect).not.toHaveBeenCalled();
        expect(signal.aborted).toBe(true);
    });

    it('annule une ancienne recherche et ignore sa réponse tardive', async () => {
        let resolveOldSearch;
        vi.mocked(searchAddresses).mockImplementationOnce(() => new Promise((resolve) => {
            resolveOldSearch = resolve;
        }));
        render(<Form />);
        await typeAndSearch('ancienne adresse');
        const oldSignal = vi.mocked(searchAddresses).mock.calls[0][1];

        await typeAndSearch('nouvelle adresse');
        expect(oldSignal.aborted).toBe(true);
        await act(async () => {
            resolveOldSearch([{ address: 'Ancien résultat', latitude: 48, longitude: 2 }]);
        });

        expect(screen.queryByRole('option', { name: 'Ancien résultat' })).toBeNull();
        expect(screen.getAllByRole('option')).toHaveLength(2);
    });

    it('annonce une liste vide sans empêcher la saisie manuelle', async () => {
        vi.mocked(searchAddresses).mockResolvedValue([]);
        render(<Form />);
        await typeAndSearch('adresse inconnue');

        expect(screen.getByRole('status').textContent).toContain('Aucune adresse trouvée');
        expect(addressInput().value).toBe('adresse inconnue');
        expect(addressInput().readOnly).toBe(false);
        expect(screen.queryByRole('listbox')).toBeNull();
    });

    it('annonce une erreur puis permet une nouvelle recherche', async () => {
        vi.mocked(searchAddresses).mockRejectedValueOnce(new TypeError('Failed to fetch'));
        render(<Form />);
        await typeAndSearch();

        expect(screen.getByRole('alert').textContent).toContain('saisir l’adresse manuellement');
        expect(addressInput().readOnly).toBe(false);
        await typeAndSearch('autre adresse');

        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getAllByRole('option')).toHaveLength(2);
    });

    it('bloque la sélection et annule la recherche pendant l’enregistrement', async () => {
        const onSelect = vi.fn();
        const { rerender } = render(<Form onSelect={onSelect} />);
        await typeAndSearch();
        fireEvent.keyDown(addressInput(), { key: 'ArrowDown' });
        const signal = vi.mocked(searchAddresses).mock.calls[0][1];

        rerender(<Form onSelect={onSelect} readOnly />);
        fireEvent.keyDown(addressInput(), { key: 'Enter' });

        expect(addressInput().readOnly).toBe(true);
        expect(screen.queryByRole('listbox')).toBeNull();
        expect(signal.aborted).toBe(true);
        expect(onSelect).not.toHaveBeenCalled();
    });

    it('annule la recherche lorsque le composant est retiré de la page', async () => {
        const { unmount } = render(<Form />);
        await typeAndSearch();
        const signal = vi.mocked(searchAddresses).mock.calls[0][1];

        unmount();

        expect(signal.aborted).toBe(true);
    });

    it('relie l’erreur au champ et ne présente aucune violation axe sur la liste ouverte', async () => {
        const { container } = render(<Form error="Adresse obligatoire." />);
        await typeAndSearch();
        fireEvent.keyDown(addressInput(), { key: 'ArrowDown' });
        vi.useRealTimers();
        const alert = screen.getByRole('alert');

        expect(addressInput().getAttribute('aria-invalid')).toBe('true');
        expect(addressInput().getAttribute('aria-describedby').split(' ')).toContain(alert.id);
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });
});
