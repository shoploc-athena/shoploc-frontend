import { afterEach, describe, expect, it, vi } from 'vitest';
import { searchAddresses } from './addressSearch';

const feature = {
    properties: { label: '12 rue Nationale, Lille' },
    geometry: { type: 'Point', coordinates: [3.062451, 50.640224] },
};

function mockResponse(body, ok = true) {
    return vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok,
        json: async () => body,
    }));
}

afterEach(() => {
    vi.unstubAllGlobals();
});

describe('searchAddresses', () => {
    it('envoie une recherche encodée sans authentification et transmet le signal d’annulation', async () => {
        mockResponse({ features: [feature] });
        const controller = new AbortController();

        await searchAddresses('  place de l’Église & mairie  ', controller.signal);

        expect(fetch).toHaveBeenCalledTimes(1);
        const [url, options] = fetch.mock.calls[0];
        const parsedUrl = new URL(url);
        expect(parsedUrl.origin + parsedUrl.pathname).toBe('https://data.geopf.fr/geocodage/search');
        expect([...parsedUrl.searchParams.entries()]).toEqual([
            ['q', 'place de l’Église & mairie'],
            ['limit', '5'],
        ]);
        expect(options).toEqual({
            signal: controller.signal,
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
        });
    });

    it('transforme les résultats GeoJSON en adresses avec latitude et longitude', async () => {
        mockResponse({ features: [{
            ...feature,
            properties: { label: ' 12 rue Nationale, Lille ' },
        }] });

        await expect(searchAddresses('rue Nationale')).resolves.toEqual([{
            address: '12 rue Nationale, Lille',
            latitude: 50.640224,
            longitude: 3.062451,
        }]);
    });

    it('limite les suggestions à cinq même si le service en renvoie davantage', async () => {
        mockResponse({ features: Array.from({ length: 6 }, () => feature) });

        await expect(searchAddresses('Lille')).resolves.toHaveLength(5);
    });

    it('renvoie une liste vide quand le service ne trouve aucune adresse', async () => {
        mockResponse({ features: [] });

        await expect(searchAddresses('adresse inconnue')).resolves.toEqual([]);
    });

    it('signale un échec HTTP au lieu de renvoyer une liste vide', async () => {
        mockResponse(null, false);

        await expect(searchAddresses('Lille')).rejects.toThrow('La recherche d’adresse est indisponible');
    });

    it.each([null, {}, { features: null }])('refuse une réponse mal formée : %j', async (body) => {
        mockResponse(body);

        await expect(searchAddresses('Lille')).rejects.toThrow('une réponse invalide');
    });

    it.each([
        null,
        { ...feature, properties: { label: ' ' } },
        { ...feature, properties: { label: 'A'.repeat(256) } },
        { ...feature, geometry: { type: 'LineString', coordinates: [3, 50] } },
        { ...feature, geometry: { type: 'Point', coordinates: null } },
    ])('refuse une suggestion mal formée : %j', async (invalidFeature) => {
        mockResponse({ features: [invalidFeature] });

        await expect(searchAddresses('Lille')).rejects.toThrow('une suggestion invalide');
    });

    it.each([
        [181, 50],
        [3, -91],
        ['3', 50],
        [3],
    ])('refuse des coordonnées invalides : %j', async (...coordinates) => {
        mockResponse({ features: [{
            ...feature,
            geometry: { type: 'Point', coordinates },
        }] });

        await expect(searchAddresses('Lille')).rejects.toThrow('des coordonnées invalides');
    });

    it('laisse remonter une panne réseau pour que l’interface puisse la signaler', async () => {
        const error = new TypeError('Failed to fetch');
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(error));

        await expect(searchAddresses('Lille')).rejects.toBe(error);
    });

    it('préserve l’erreur d’annulation pour la distinguer d’une panne', async () => {
        const error = new DOMException('Aborted', 'AbortError');
        vi.stubGlobal('fetch', vi.fn().mockRejectedValue(error));

        await expect(searchAddresses('Lille')).rejects.toBe(error);
    });
});
