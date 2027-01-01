import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppStore } from '../../app/store';
import StoreProfilePage from './StoreProfilePage';

const map = vi.hoisted(() => ({
    getZoom: vi.fn(() => 16),
    setView: vi.fn(),
}));

vi.mock('react-leaflet', () => ({
    MapContainer: ({ children }) => <div>{children}</div>,
    Marker: ({ position, draggable, eventHandlers }) => (
        <button
            type="button"
            data-position={position.join(',')}
            data-draggable={String(draggable)}
            onClick={() => eventHandlers.dragend({
                target: { getLatLng: () => (
                    position[0] === 48.123457
                        ? { lat: 49, lng: 3 }
                        : { lat: 48.1234568, lng: 2.1234568 }
                ) },
            })}
        >
            Déplacer le repère simulé
        </button>
    ),
    TileLayer: () => null,
    useMap: () => map,
    ZoomControl: () => null,
}));

const existingStore = {
    id: 'store-123',
    name: 'Maison Levain',
    description: 'Pain au levain',
    address: '12 rue Nationale, Lille',
    latitude: 50.64,
    longitude: 3.06,
    pickupExpiryDelayMin: 60,
    version: 3,
};

function response(status, body) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => body,
    };
}

function renderPage() {
    render(
        <Provider store={createAppStore()}>
            <MemoryRouter><StoreProfilePage /></MemoryRouter>
        </Provider>,
    );
}

function marker() {
    return screen.queryByRole('button', { name: 'Déplacer le repère simulé' });
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

describe('Carte du profil commerce', () => {
    it('affiche la carte seulement pour deux coordonnées valides et la masque si elles sont effacées', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(404)));
        renderPage();
        await screen.findByRole('form', { name: 'Profil du commerce' });
        const latitude = screen.getByLabelText('Latitude');
        const longitude = screen.getByLabelText('Longitude');

        expect(marker()).toBeNull();
        fireEvent.change(latitude, { target: { value: '0' } });
        expect(marker()).toBeNull();
        fireEvent.change(longitude, { target: { value: '181' } });
        expect(marker()).toBeNull();
        fireEvent.change(longitude, { target: { value: '0' } });
        expect(marker().dataset.position).toBe('0,0');
        fireEvent.change(latitude, { target: { value: '91' } });
        expect(marker()).toBeNull();
        fireEvent.change(latitude, { target: { value: '-90' } });
        fireEvent.change(longitude, { target: { value: '180' } });
        expect(marker().dataset.position).toBe('-90,180');
        fireEvent.change(longitude, { target: { value: '' } });
        expect(marker()).toBeNull();
    });

    it('synchronise une suggestion avec la carte et la masque si l’adresse est modifiée', async () => {
        vi.stubGlobal('fetch', vi.fn((url) => {
            if (String(url).startsWith('https://data.geopf.fr/')) {
                return Promise.resolve(response(200, { features: [{
                    properties: { label: '14 rue Nationale, Lille' },
                    geometry: { type: 'Point', coordinates: [3.0625, 50.6403] },
                }] }));
            }
            return Promise.resolve(response(200, existingStore));
        }));
        renderPage();
        const address = await screen.findByRole('combobox', { name: 'Adresse' });
        expect(marker().dataset.position).toBe('50.64,3.06');

        fireEvent.change(address, { target: { value: 'rue Nationale' } });
        expect(marker()).toBeNull();
        fireEvent.click(await screen.findByRole('option', { name: '14 rue Nationale, Lille' }));
        expect(marker().dataset.position).toBe('50.6403,3.0625');
        expect(screen.getByLabelText('Latitude').value).toBe('50.640300');
        expect(screen.getByLabelText('Longitude').value).toBe('3.062500');

        fireEvent.change(address, { target: { value: 'Adresse corrigée' } });
        expect(marker()).toBeNull();
        expect(screen.getByLabelText('Latitude').value).toBe('');
        expect(screen.getByLabelText('Longitude').value).toBe('');
    });

    it('enregistre le déplacement et ignore un événement tardif pendant la sauvegarde', async () => {
        let finishSave;
        vi.stubGlobal('fetch', vi.fn((url) => {
            if (url === '/api/stores/mine') return Promise.resolve(response(200, existingStore));
            return new Promise((resolve) => { finishSave = resolve; });
        }));
        renderPage();
        await screen.findByLabelText('Latitude');
        fireEvent.click(marker());
        expect(screen.getByLabelText('Latitude').value).toBe('48.123457');
        expect(screen.getByLabelText('Longitude').value).toBe('2.123457');

        fireEvent.submit(screen.getByRole('form', { name: 'Profil du commerce' }));
        expect(marker().dataset.draggable).toBe('false');
        fireEvent.click(marker());
        expect(screen.getByLabelText('Latitude').value).toBe('48.123457');
        expect(screen.getByLabelText('Longitude').value).toBe('2.123457');
        const saveCall = fetch.mock.calls.find(([url]) => url === '/api/stores/store-123');
        expect(saveCall[1].method).toBe('PUT');
        expect(JSON.parse(saveCall[1].body)).toMatchObject({
            latitude: 48.123457,
            longitude: 2.123457,
            version: 3,
        });
        finishSave(response(200, {
            ...existingStore,
            latitude: 48.123457,
            longitude: 2.123457,
            version: 4,
        }));
        expect(await screen.findByText('Profil enregistré.')).toBeTruthy();
    });
});
