import { fireEvent, render, screen, within } from '@testing-library/react';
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

    it('charge les horaires du commerce avec le service fourni', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, { id: 'store-123' })));
        const service = {
            load: vi.fn().mockResolvedValue([[{ openTime: '09:00', closeTime: '12:00' }], [], [], [], [], [], []]),
            save: vi.fn(),
        };
        renderPage(service);

        const monday = within(await screen.findByRole('group', { name: 'Lundi' }));
        expect(monday.getByLabelText('Ouverture plage 1').value).toBe('09:00');
        expect(service.load).toHaveBeenCalledWith('store-123');
    });
});
