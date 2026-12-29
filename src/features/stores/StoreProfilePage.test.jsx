import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppStore } from '../../app/store';
import { auditAccessibility } from '../../test/auditAccessibility';
import StoreProfilePage from './StoreProfilePage';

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
    const store = createAppStore();
    return {
        store,
        ...render(<Provider store={store}>
            <MemoryRouter>
                <StoreProfilePage />
            </MemoryRouter>
        </Provider>),
    };
}

function submitForm() {
    fireEvent.submit(screen.getByRole('form', { name: 'Profil du commerce' }));
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    vi.restoreAllMocks();
});

describe('StoreProfilePage', () => {
    it('renvoie vers la page dédiée sans charger un second éditeur', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, existingStore)));
        const { container } = renderPage();

        const link = await screen.findByRole('link', { name: 'Gérer les horaires d’ouverture' });
        expect(link.getAttribute('href')).toBe('/merchant/store/hours');
        expect(screen.queryByRole('form', { name: 'Horaires d’ouverture' })).toBeNull();
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('demande confirmation avant de quitter un profil modifié et conserve les changements si annulé', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, existingStore)));
        renderPage();

        const name = await screen.findByLabelText('Nom du commerce');
        fireEvent.change(name, { target: { value: 'Maison Levain modifiée' } });
        const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
        const link = screen.getByRole('link', { name: 'Gérer les horaires d’ouverture' });
        const click = new MouseEvent('click', { bubbles: true, cancelable: true });

        link.dispatchEvent(click);

        expect(confirm).toHaveBeenCalledWith(
            'Vos modifications ne sont pas enregistrées. Voulez-vous quitter cette page ?',
        );
        expect(click.defaultPrevented).toBe(true);
        expect(name.value).toBe('Maison Levain modifiée');
    });

    it('efface les coordonnées préchargées ou saisies manuellement quand l’adresse change', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, existingStore)));
        renderPage();
        const address = await screen.findByRole('combobox', { name: 'Adresse' });
        const latitude = screen.getByLabelText('Latitude');
        const longitude = screen.getByLabelText('Longitude');

        expect(latitude.value).toBe('50.64');
        expect(longitude.value).toBe('3.06');
        fireEvent.change(address, { target: { value: 'Nouvelle adresse' } });
        expect(latitude.value).toBe('');
        expect(longitude.value).toBe('');

        fireEvent.change(latitude, { target: { value: '48' } });
        fireEvent.change(longitude, { target: { value: '2' } });
        fireEvent.change(address, { target: { value: 'Adresse corrigée' } });
        expect(latitude.value).toBe('');
        expect(longitude.value).toBe('');
    });

    it('efface les coordonnées d’une suggestion modifiée et envoie null lors de l’enregistrement', async () => {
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
        fireEvent.change(address, { target: { value: 'rue Nationale' } });
        fireEvent.click(await screen.findByRole('option', { name: '14 rue Nationale, Lille' }));
        expect(screen.getByLabelText('Latitude').value).toBe('50.640300');
        expect(screen.getByLabelText('Longitude').value).toBe('3.062500');

        fireEvent.change(address, { target: { value: '16 rue Nationale, Lille' } });
        expect(screen.getByLabelText('Latitude').value).toBe('');
        expect(screen.getByLabelText('Longitude').value).toBe('');
        submitForm();

        await screen.findByText('Profil enregistré.');
        const saveCall = fetch.mock.calls.find(([url, options]) =>
            url === '/api/stores/store-123' && options.method === 'PUT');
        expect(saveCall).toBeTruthy();
        expect(JSON.parse(saveCall[1].body)).toMatchObject({
            address: '16 rue Nationale, Lille',
            latitude: null,
            longitude: null,
        });
    });

    it('sélectionne une adresse, efface les erreurs GPS et enregistre ses coordonnées', async () => {
        const address = '14 rue Nationale, Lille';
        vi.stubGlobal('fetch', vi.fn((url) => {
            if (String(url).startsWith('https://data.geopf.fr/')) {
                return Promise.resolve(response(200, { features: [{
                    properties: { label: address },
                    geometry: { type: 'Point', coordinates: [3.0625, 50.6403] },
                }] }));
            }
            return Promise.resolve(response(200, existingStore));
        }));
        const { container } = renderPage();
        const input = await screen.findByRole('combobox', { name: 'Adresse' });
        fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '' } });
        submitForm();
        expect(screen.getByText('Renseignez la latitude et la longitude ensemble.')).toBeTruthy();

        fireEvent.change(input, { target: { value: 'rue Nationale' } });
        fireEvent.click(await screen.findByRole('option', { name: address }));

        expect(input.value).toBe(address);
        expect(screen.getByLabelText('Latitude').value).toBe('50.640300');
        expect(screen.getByLabelText('Longitude').value).toBe('3.062500');
        expect(screen.getByLabelText('Latitude').getAttribute('aria-invalid')).toBe('false');
        expect(screen.queryByText('Renseignez la latitude et la longitude ensemble.')).toBeNull();
        expect((await auditAccessibility(container)).violations).toEqual([]);
        submitForm();

        await screen.findByText('Profil enregistré.');
        const saveCall = fetch.mock.calls.find(([url, options]) =>
            url === '/api/stores/store-123' && options.method === 'PUT');
        expect(saveCall).toBeTruthy();
        expect(JSON.parse(saveCall[1].body)).toMatchObject({
            name: existingStore.name,
            address,
            latitude: 50.6403,
            longitude: 3.0625,
            version: existingStore.version,
        });
    });

    it('enregistre une adresse manuelle même si le service de recherche est indisponible', async () => {
        vi.stubGlobal('fetch', vi.fn((url) => {
            if (String(url).startsWith('https://data.geopf.fr/')) {
                return Promise.resolve(response(503));
            }
            if (url === '/api/stores/mine') return Promise.resolve(response(404));
            return Promise.resolve(response(201, existingStore));
        }));
        renderPage();
        const input = await screen.findByRole('combobox', { name: 'Adresse' });
        fireEvent.change(screen.getByLabelText('Nom du commerce'), {
            target: { value: existingStore.name },
        });
        fireEvent.change(input, { target: { value: 'Adresse saisie manuellement' } });
        await screen.findByText('La recherche d’adresse a échoué. Vous pouvez saisir l’adresse manuellement.');
        fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '50.640123' } });
        fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '3.062456' } });
        submitForm();

        await screen.findByText('Profil enregistré.');
        const saveCall = fetch.mock.calls.find(([url, options]) =>
            url === '/api/stores' && options.method === 'POST');
        expect(saveCall).toBeTruthy();
        expect(JSON.parse(saveCall[1].body)).toMatchObject({
            address: 'Adresse saisie manuellement',
            latitude: 50.640123,
            longitude: 3.062456,
        });
    });

    it('informe lorsque les coordonnées sont absentes et refuse plus de six décimales', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(200, existingStore)));
        const { container } = renderPage();
        const latitude = await screen.findByLabelText('Latitude');
        const longitude = screen.getByLabelText('Longitude');
        expect(screen.getByRole('group', { name: 'Position GPS (facultative)' })).toBeTruthy();
        const warning = document.getElementById('store-location-warning');
        expect(warning.getAttribute('role')).toBe('status');
        expect(warning.textContent).toBe('');

        fireEvent.change(latitude, { target: { value: '' } });
        fireEvent.change(longitude, { target: { value: '' } });
        expect(warning.textContent).toBe('Sans coordonnées GPS, la position de votre commerce ne pourra pas être utilisée.');
        expect(latitude.getAttribute('aria-describedby')).toContain('store-location-warning');
        expect(longitude.getAttribute('aria-describedby')).toContain('store-location-warning');

        fireEvent.change(latitude, { target: { value: '50.1234567' } });
        fireEvent.change(longitude, { target: { value: '3.1234567' } });
        expect(warning.textContent).toBe('');
        expect(latitude.getAttribute('aria-describedby')).not.toContain('store-location-warning');
        expect(longitude.getAttribute('aria-describedby')).not.toContain('store-location-warning');
        submitForm();
        expect(latitude.getAttribute('aria-invalid')).toBe('true');
        expect(longitude.getAttribute('aria-invalid')).toBe('true');
        expect(latitude.getAttribute('aria-describedby')).toContain('store-latitude-error');
        expect(longitude.getAttribute('aria-describedby')).toContain('store-longitude-error');
        expect(fetch).toHaveBeenCalledTimes(1);
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('accepte les coordonnées décimales sans zéro initial', async () => {
        vi.stubGlobal('fetch', vi.fn()
            .mockResolvedValueOnce(response(200, existingStore))
            .mockResolvedValueOnce(response(200, existingStore)));
        renderPage();
        fireEvent.change(await screen.findByLabelText('Latitude'), { target: { value: '-.5' } });
        fireEvent.change(screen.getByLabelText('Longitude'), { target: { value: '.5' } });
        submitForm();
        await screen.findByText('Profil enregistré.');
        const saveCall = fetch.mock.calls.find(([url, options]) =>
            url === '/api/stores/store-123' && options.method === 'PUT');
        expect(JSON.parse(saveCall[1].body)).toMatchObject({ latitude: -0.5, longitude: 0.5 });
    });

    it('annonce le chargement, puis propose la création après une réponse 404', async () => {
        let finishRequest;
        vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => {
            finishRequest = resolve;
        })));
        const { container } = renderPage();

        expect(screen.getByRole('status').textContent).toContain('Chargement du profil');
        finishRequest(response(404));

        expect(await screen.findByText('Aucun profil existant. Vous pouvez créer votre commerce ici.'))
            .toBeTruthy();
        expect(screen.getByLabelText('Nom du commerce').value).toBe('');
        expect(screen.getByLabelText('Délai de retrait en minutes').value).toBe('60');
        expect(screen.queryByRole('link', { name: 'Gérer les horaires d’ouverture' })).toBeNull();
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('valide les champs, relie les erreurs et annonce les compteurs', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(404)));
        const { container } = renderPage();
        await screen.findByRole('form', { name: 'Profil du commerce' });

        fireEvent.change(screen.getByLabelText('Nom du commerce'), {
            target: { value: 'A'.repeat(150) },
        });
        fireEvent.change(screen.getByLabelText('À propos'), {
            target: { value: 'B'.repeat(2000) },
        });
        expect(screen.getByText('150 / 150 caractères').getAttribute('aria-live')).toBe('polite');
        expect(screen.getByText('2000 / 2 000 caractères').getAttribute('aria-live')).toBe('polite');

        fireEvent.change(screen.getByLabelText('Nom du commerce'), { target: { value: ' ' } });
        fireEvent.change(screen.getByLabelText('Adresse'), { target: { value: '' } });
        fireEvent.change(screen.getByLabelText('Latitude'), { target: { value: '50' } });
        fireEvent.change(screen.getByLabelText('Délai de retrait en minutes'), { target: { value: '0' } });
        submitForm();

        expect(screen.getByLabelText('Nom du commerce').getAttribute('aria-invalid')).toBe('true');
        expect(screen.getByLabelText('Adresse').getAttribute('aria-invalid')).toBe('true');
        expect(screen.getByLabelText('Latitude').getAttribute('aria-invalid')).toBe('true');
        expect(screen.getByLabelText('Longitude').getAttribute('aria-invalid')).toBe('true');
        expect(screen.getByLabelText('Délai de retrait en minutes').getAttribute('aria-invalid')).toBe('true');
        expect(screen.getByLabelText('Nom du commerce').getAttribute('aria-describedby'))
            .toContain('store-name-count-error');
        expect(fetch).toHaveBeenCalledTimes(1);
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('préremplit le profil puis envoie une modification avec sa version', async () => {
        vi.stubGlobal('fetch', vi.fn()
            .mockResolvedValueOnce(response(200, existingStore))
            .mockResolvedValueOnce(response(200, { ...existingStore, name: 'Maison Levain Nord', version: 4 })));
        renderPage();

        expect((await screen.findByLabelText('Nom du commerce')).value).toBe('Maison Levain');
        expect(screen.getByLabelText('Latitude').value).toBe('50.64');
        fireEvent.change(screen.getByLabelText('Nom du commerce'), {
            target: { value: 'Maison Levain Nord' },
        });
        submitForm();

        expect((await screen.findByText('Profil enregistré.')).getAttribute('role')).toBe('status');
        expect(fetch.mock.calls[1][0]).toBe('/api/stores/store-123');
        expect(fetch.mock.calls[1][1].method).toBe('PUT');
        expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({
            name: 'Maison Levain Nord',
            latitude: 50.64,
            longitude: 3.06,
            pickupExpiryDelayMin: 60,
            version: 3,
        });
        expect(screen.queryByRole('form', { name: 'Profil du commerce' })).toBeNull();
        const editButton = screen.getByRole('button', { name: 'Modifier le profil' });
        await waitFor(() => expect(document.activeElement).toBe(editButton));
        fireEvent.click(editButton);
        expect(screen.getByLabelText('Nom du commerce').value).toBe('Maison Levain Nord');
        expect(document.activeElement).toBe(screen.getByLabelText('Nom du commerce'));
    });

    it('crée le profil, avec les champs facultatifs sous forme de null', async () => {
        vi.stubGlobal('fetch', vi.fn()
            .mockResolvedValueOnce(response(404))
            .mockResolvedValueOnce(response(201, { ...existingStore, latitude: null, longitude: null })));
        renderPage();
        await screen.findByRole('form', { name: 'Profil du commerce' });
        fireEvent.change(screen.getByLabelText('Nom du commerce'), {
            target: { value: 'Maison Levain' },
        });
        fireEvent.change(screen.getByLabelText('Adresse'), {
            target: { value: '12 rue Nationale, Lille' },
        });
        submitForm();

        await screen.findByText('Profil enregistré.');
        expect(screen.queryByRole('form', { name: 'Profil du commerce' })).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Modifier le profil' }));
        expect(screen.getByLabelText('Nom du commerce').value).toBe('Maison Levain');
        expect(fetch.mock.calls[1][0]).toBe('/api/stores');
        expect(fetch.mock.calls[1][1].method).toBe('POST');
        expect(JSON.parse(fetch.mock.calls[1][1].body)).toMatchObject({
            name: 'Maison Levain',
            address: '12 rue Nationale, Lille',
            latitude: null,
            longitude: null,
            pickupExpiryDelayMin: 60,
        });
    });

    it('conserve le conflit pendant le chargement puis le supprime après rechargement', async () => {
        let finishReload;
        vi.stubGlobal('fetch', vi.fn()
            .mockResolvedValueOnce(response(200, existingStore))
            .mockResolvedValueOnce(response(409, {}))
            .mockImplementationOnce(() => new Promise((resolve) => { finishReload = resolve; })));
        renderPage();
        await screen.findByLabelText('Nom du commerce');
        fireEvent.change(screen.getByLabelText('Nom du commerce'), { target: { value: 'Modification locale' } });
        submitForm();

        const conflict = await screen.findByRole('alert');
        expect(conflict.textContent).toContain('Ce profil a été modifié ailleurs.');
        fireEvent.click(screen.getByRole('button', { name: 'Recharger le profil' }));
        expect(screen.getByRole('alert').textContent).toContain('Ce profil a été modifié ailleurs.');
        finishReload(response(200, { ...existingStore, name: 'Nouvelle version', version: 4 }));

        await waitFor(() => expect(screen.getByLabelText('Nom du commerce').value).toBe('Nouvelle version'));
        expect(screen.queryByRole('alert')).toBeNull();
        expect(screen.getByText('Dernière version du profil chargée.').getAttribute('role')).toBe('status');
        expect(fetch).toHaveBeenCalledTimes(3);
    });

    it('conserve le conflit si le rechargement échoue', async () => {
        vi.stubGlobal('fetch', vi.fn()
            .mockResolvedValueOnce(response(200, existingStore))
            .mockResolvedValueOnce(response(409, {}))
            .mockRejectedValueOnce(new Error('offline')));
        renderPage();
        await screen.findByLabelText('Nom du commerce');
        submitForm();

        await screen.findByText('Ce profil a été modifié ailleurs. Rechargez la page pour voir la dernière version.');
        fireEvent.click(screen.getByRole('button', { name: 'Recharger le profil' }));
        expect(await screen.findByText('Impossible de charger le profil du commerce. Réessayez.')).toBeTruthy();
        expect(screen.getByText('Ce profil a été modifié ailleurs. Rechargez la page pour voir la dernière version.'))
            .toBeTruthy();
    });

    it('annonce les erreurs réseau et permet de réessayer', async () => {
        vi.stubGlobal('fetch', vi.fn()
            .mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValueOnce(response(404)));
        renderPage();

        expect((await screen.findByRole('alert')).textContent)
            .toContain('Impossible de charger le profil du commerce.');
        fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
        expect(await screen.findByRole('form', { name: 'Profil du commerce' })).toBeTruthy();
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    it('traduit les erreurs de validation du serveur et les associe aux champs', async () => {
        vi.stubGlobal('fetch', vi.fn()
            .mockResolvedValueOnce(response(404))
            .mockResolvedValueOnce(response(400, {
                errors: [{ field: 'name', message: 'must not be blank' }],
            })));
        renderPage();
        await screen.findByRole('form', { name: 'Profil du commerce' });
        fireEvent.change(screen.getByLabelText('Nom du commerce'), { target: { value: 'Maison Levain' } });
        fireEvent.change(screen.getByLabelText('Adresse'), { target: { value: '12 rue Nationale' } });
        submitForm();

        expect(await screen.findByText('Saisissez un nom de commerce valide (150 caractères maximum).'))
            .toBeTruthy();
        expect(screen.getByRole('form', { name: 'Profil du commerce' })).toBeTruthy();
        expect(screen.getByLabelText('Nom du commerce').getAttribute('aria-invalid')).toBe('true');
        expect(screen.getByLabelText('Nom du commerce').getAttribute('aria-describedby'))
            .toContain('store-name-count-error');
    });
});
