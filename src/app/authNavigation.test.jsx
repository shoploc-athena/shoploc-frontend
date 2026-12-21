import { afterEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import App from '../App';
import { createAppStore } from './store';
import { createApiClient } from './apiClient';
import authReducer, { signedIn } from '../features/auth/authSlice';
import { readSession } from '../features/auth/jwt';
import merchantRequestsReducer from '../features/merchantRequests/merchantRequestsSlice';
import productsReducer from '../features/products/productsSlice';
import { auditAccessibility } from '../test/auditAccessibility';
import { makeToken } from '../test/authToken';

function renderAt(path, store = createAppStore()) {
    window.history.replaceState(null, '', path);
    return {
        ...render(<Provider store={store}><App /></Provider>),
        store,
    };
}

function storeWithSession(role, permissions = [], expiresAt = Date.now() + 60000) {
    return configureStore({
        reducer: { auth: authReducer, products: productsReducer, merchantRequests: merchantRequestsReducer },
        preloadedState: {
            auth: { token: 'session-test', role, permissions, expiresAt, message: null },
        },
        devTools: false,
    });
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.history.replaceState(null, '', '/');
});

it.each([null, '', 'not-a-token'])('rejette un jeton malformé (%s)', (token) => {
    expect(() => readSession(token)).toThrow('La connexion a renvoyé un jeton invalide ou expiré.');
});

it('keeps the skip link first on initial load and marks the active navigation link', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const { container } = renderAt('/login');

    expect(document.activeElement).toBe(document.body);
    expect(screen.getByRole('link', { name: 'Se connecter' }).getAttribute('aria-current')).toBe('page');
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

it('moves focus to the new page heading only after navigation', async () => {
    vi.stubGlobal('fetch', vi.fn());
    renderAt('/login');
    const registrationLink = screen.getByRole('link', { name: 'Inscrire mon commerce' });

    expect(document.activeElement).toBe(document.body);
    fireEvent.click(registrationLink);

    const heading = await screen.findByRole('heading', { name: 'Inscrire mon commerce' });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByRole('link', { name: 'Accueil' }).getAttribute('aria-current')).toBeNull();
});

it('announces invalid credentials after a login 401 and passes the axe audit', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }));
    const { container } = renderAt('/login');

    fireEvent.change(screen.getByLabelText('Adresse e-mail'), {
        target: { value: 'merchant@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Mot de passe'), {
        target: { value: 'password-for-test' },
    });
    fireEvent.submit(screen.getByLabelText('Adresse e-mail').closest('form'));

    expect((await screen.findByRole('alert')).textContent)
        .toBe('Adresse e-mail ou mot de passe incorrect');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toBe('/api/users/auth/login');
    expect(fetch.mock.calls[0][1].headers.get('Authorization')).toBeNull();
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

it('shows the refusal reason returned with a 403 account status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({
            code: 'ACCOUNT_PENDING',
            merchantRequestStatus: 'REFUSED',
            refusalReason: 'Adresse du commerce non vérifiable.',
        }),
    }));
    renderAt('/login');

    fireEvent.change(screen.getByLabelText('Adresse e-mail'), {
        target: { value: 'merchant@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Mot de passe'), {
        target: { value: 'password-for-test' },
    });
    fireEvent.submit(screen.getByLabelText('Adresse e-mail').closest('form'));

    expect((await screen.findByRole('alert')).textContent)
        .toBe('Votre demande a été refusée. Motif : Adresse du commerce non vérifiable.');
});

it('redirige une personne non connectée vers la connexion pour une route protégée', async () => {
    renderAt('/merchant/articles?sort=name');
    await screen.findByRole('heading', { name: 'Se connecter' });
    expect(window.location.pathname).toBe('/login');
});

it('protège la page de profil et affiche le formulaire au commerçant connecté', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    const store = createAppStore();
    const token = makeToken({ role: 'MERCHANT' });
    store.dispatch(signedIn(token));
    renderAt('/merchant/store', store);

    expect(await screen.findByRole('form', { name: 'Profil du commerce' })).toBeTruthy();
    expect(fetch.mock.calls[0][0]).toBe('/api/stores/mine');
    expect(fetch.mock.calls[0][1].headers.get('Authorization')).toBe(`Bearer ${token}`);
});

it('permet au commerçant de rejoindre son profil depuis son espace', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    const store = createAppStore();
    store.dispatch(signedIn(makeToken({ role: 'MERCHANT' })));
    renderAt('/merchant', store);

    expect(screen.getByRole('link', { name: 'Gérer mes articles' }).getAttribute('href'))
        .toBe('/merchant/articles');
    fireEvent.click(screen.getByRole('link', { name: 'Gérer le profil du commerce' }));

    expect(await screen.findByRole('form', { name: 'Profil du commerce' })).toBeTruthy();
    expect(window.location.pathname).toBe('/merchant/store');
});

it('protège la page des horaires et redirige une personne non connectée', async () => {
    renderAt('/merchant/store/hours');
    await screen.findByRole('heading', { name: 'Se connecter' });
    expect(window.location.pathname).toBe('/login');
});

it('permet au commerçant de rejoindre la page des horaires depuis son espace', async () => {
    vi.stubGlobal('fetch', vi.fn((url) => Promise.resolve({
        ok: true, status: 200, json: async () => (
            url === '/api/stores/mine' ? { id: 'store-123' } : []
        ),
    })));
    const store = createAppStore();
    store.dispatch(signedIn(makeToken({ role: 'MERCHANT' })));
    renderAt('/merchant', store);

    fireEvent.click(screen.getByRole('link', { name: 'Gérer les horaires' }));
    expect(await screen.findByRole('heading', { name: 'Horaires du commerce' })).toBeTruthy();
    expect(await screen.findByRole('form', { name: 'Horaires d’ouverture' })).toBeTruthy();
    expect(window.location.pathname).toBe('/merchant/store/hours');
});

it('charge, enregistre et recharge les horaires via le contrat API', async () => {
    let ranges = [
        { dayOfWeek: 1, openTime: '09:00', closeTime: '12:00' },
        { dayOfWeek: 1, openTime: '13:00', closeTime: '18:00' },
        { dayOfWeek: 7, openTime: '10:00', closeTime: '11:00' },
    ];
    vi.stubGlobal('fetch', vi.fn((url, options) => {
        if (url === '/api/stores/mine') {
            return Promise.resolve({ ok: true, status: 200, json: async () => ({ id: 'store-123' }) });
        }
        if (options.method === 'PUT') ranges = JSON.parse(options.body);
        return Promise.resolve({ ok: true, status: 200, json: async () => ranges });
    }));
    const store = createAppStore();
    const token = makeToken({ role: 'MERCHANT' });
    store.dispatch(signedIn(token));
    const { unmount } = renderAt('/merchant/store/hours', store);

    const monday = within(await screen.findByRole('group', { name: 'Lundi' }));
    expect(monday.getByLabelText('Ouverture plage 2').value).toBe('13:00');
    fireEvent.change(monday.getByLabelText('Ouverture plage 1'), { target: { value: '08:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les horaires' }));
    expect(await screen.findByText('Horaires enregistrés.')).toBeTruthy();

    const [url, options] = fetch.mock.calls.find(([, request]) => request.method === 'PUT');
    expect(url).toBe('/api/stores/store-123/opening-hours');
    expect(options.headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(JSON.parse(options.body)).toEqual([
        { dayOfWeek: 1, openTime: '08:30', closeTime: '12:00' },
        { dayOfWeek: 1, openTime: '13:00', closeTime: '18:00' },
        { dayOfWeek: 7, openTime: '10:00', closeTime: '11:00' },
    ]);

    unmount();
    renderAt('/merchant/store/hours', store);
    expect(within(await screen.findByRole('group', { name: 'Lundi' }))
        .getByLabelText('Ouverture plage 1').value).toBe('08:30');
    expect(within(screen.getByRole('group', { name: 'Mardi' }))
        .getByRole('checkbox', { name: 'Fermé' }).checked).toBe(true);
});

it('signale une réponse invalide et conserve la saisie après un échec de sauvegarde', async () => {
    let reads = 0;
    vi.stubGlobal('fetch', vi.fn((url, options) => {
        if (url === '/api/stores/mine') {
            return Promise.resolve({ ok: true, status: 200, json: async () => ({ id: 'store-123' }) });
        }
        if (options.method === 'PUT') return Promise.resolve({ ok: false, status: 403 });
        reads += 1;
        return Promise.resolve({ ok: true, status: 200, json: async () => (
            reads === 1 ? [{ dayOfWeek: 8, openTime: '09:00', closeTime: '12:00' }] : []
        ) });
    }));
    const store = createAppStore();
    store.dispatch(signedIn(makeToken({ role: 'MERCHANT' })));
    renderAt('/merchant/store/hours', store);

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

it.each([
    { path: '/login', role: 'MERCHANT', permissions: [], expected: '/merchant', heading: 'Espace commerçant' },
    { path: '/login', role: 'ASSOCIATION', permissions: ['VALIDATE_MERCHANTS'], expected: '/admin', heading: 'Accueil de l’administration' },
    { path: '/merchant/articles?sort=name', role: 'MERCHANT', permissions: [], expected: '/merchant/articles?sort=name', heading: 'Mes articles' },
    { path: '/admin/merchant-requests?status=REFUSED', role: 'ASSOCIATION', permissions: ['VALIDATE_MERCHANTS'], expected: '/admin/merchant-requests?status=REFUSED', heading: 'Demandes d’adhésion' },
    { path: '/admin/merchant-requests', role: 'MERCHANT', permissions: [], expected: '/merchant', heading: 'Espace commerçant' },
    { path: '/merchant/articles', role: 'ASSOCIATION', permissions: ['VALIDATE_MERCHANTS'], expected: '/admin', heading: 'Accueil de l’administration' },
    { path: '/admin/merchant-requests', role: 'ASSOCIATION', permissions: [], expected: '/admin/merchant-requests', heading: 'Accès non autorisé' },
])('connecte $role depuis $path vers $expected sans persistance du jeton', async ({
                                                                                      path, role, permissions, expected, heading,
                                                                                  }) => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const token = makeToken({ role, permissions });
    vi.stubGlobal('fetch', vi.fn((url) => {
        if (url === '/api/users/auth/login') {
            return Promise.resolve({ ok: true, status: 200, json: async () => ({ accessToken: token }) });
        }
        return Promise.resolve({ ok: true, json: async () => [] });
    }));
    const { store } = renderAt(path);

    await screen.findByRole('heading', { name: 'Se connecter' });
    fireEvent.change(screen.getByLabelText('Adresse e-mail'), {
        target: { value: 'merchant@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Mot de passe'), {
        target: { value: 'password-for-test' },
    });
    fireEvent.submit(screen.getByLabelText('Adresse e-mail').closest('form'));

    await screen.findByRole('heading', { name: heading });
    expect(window.location.pathname + window.location.search).toBe(expected);
    expect(store.getState().auth).toMatchObject({ token, role, permissions });
    expect(store.getState().auth.expiresAt).toBeGreaterThan(Date.now());
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
    expect(JSON.stringify(log.mock.calls)).not.toContain(token);
});

it.each([
    ['/merchant', 'MERCHANT', [], 'Espace commerçant'],
    ['/admin', 'ASSOCIATION', ['VALIDATE_MERCHANTS'], 'Accueil de l’administration'],
    ['/admin', 'ASSOCIATION', [], 'Accueil de l’administration'],
    ['/merchant', 'ASSOCIATION', ['VALIDATE_MERCHANTS'], 'Accès non autorisé'],
    ['/admin', 'MERCHANT', [], 'Accès non autorisé'],
    ['/admin', 'CUSTOMER', [], 'Accès non autorisé'],
    ['/admin/merchant-requests', 'ASSOCIATION', [], 'Accès non autorisé'],
])('applique les permissions pour %s et le rôle %s', async (path, role, permissions, heading) => {
    const { container } = renderAt(path, storeWithSession(role, permissions));
    expect(await screen.findByRole('heading', { name: heading })).toBeDefined();
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

it('déconnecte le commerçant et supprime la session en mémoire', async () => {
    const store = storeWithSession('MERCHANT');
    renderAt('/merchant', store);
    expect(screen.getByRole('link', { name: 'Espace commerçant' }).getAttribute('aria-current'))
        .toBe('page');
    fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }));

    await screen.findByRole('heading', { name: 'Se connecter' });
    expect(store.getState().auth.token).toBeNull();
    expect(window.location.pathname).toBe('/login');
});

it('expire une session au retour du focus et redirige avec un message', async () => {
    const now = 2000000000000;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    const store = storeWithSession('MERCHANT', [], now + 1000);
    renderAt('/merchant', store);

    expect(screen.getByRole('heading', { name: 'Espace commerçant' })).toBeDefined();
    clock.mockReturnValue(now + 1000);
    fireEvent.focus(window);

    await screen.findByRole('heading', { name: 'Se connecter' });
    expect(store.getState().auth.token).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Votre session a expiré');
});

it('expire automatiquement une session à son échéance', () => {
    vi.useFakeTimers();
    const now = 2000000000000;
    vi.setSystemTime(now);
    const store = storeWithSession('MERCHANT', [], now + 1000);
    renderAt('/merchant', store);

    act(() => vi.advanceTimersByTime(1000));

    expect(store.getState().auth.token).toBeNull();
    expect(screen.getByRole('heading', { name: 'Se connecter' })).toBeDefined();
    expect(screen.getByRole('status').textContent).toBe('Votre session a expiré');
});

it('un 401 de service expire la session et redirige vers la connexion', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 401 }));
    const store = storeWithSession('MERCHANT');
    renderAt('/merchant', store);
    await act(async () => {
        await createApiClient(store)('/api/stores');
    });

    await screen.findByRole('heading', { name: 'Se connecter' });
    expect(store.getState().auth.token).toBeNull();
    expect(screen.getByRole('status').textContent).toBe('Votre session a expiré');
    expect(fetch.mock.calls[0][1].headers.get('Authorization')).toBe('Bearer session-test');
});

it('un 401 sur un appel anonyme ne déconnecte pas une session existante', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 401 }));
    const store = storeWithSession('MERCHANT');
    await createApiClient(store)('/api/users/auth/login', {}, { anonymous: true });

    expect(store.getState().auth.token).toBe('session-test');
    expect(fetch.mock.calls[0][1].headers.get('Authorization')).toBeNull();
});

it('refuse un appel authentifié lorsque la session est déjà expirée', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const store = storeWithSession('MERCHANT', [], Date.now() - 1);
    await expect(createApiClient(store)('/api/stores')).rejects.toThrow('Votre session a expiré');
    expect(fetch).not.toHaveBeenCalled();
    expect(store.getState().auth.token).toBeNull();
});
function problem(status, code) {
    return new Response(JSON.stringify({ status, code }), {
        status, headers: { 'Content-Type': 'application/problem+json' },
    });
}

it('un 403 PASSWORD_CHANGE_REQUIRED restreint la session et ouvre le changement de mot de passe', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(problem(403, 'PASSWORD_CHANGE_REQUIRED')));
    const store = storeWithSession('ASSOCIATION');
    renderAt('/admin', store);
    let response;
    await act(async () => {
        response = await createApiClient(store)('/api/merchant-requests');
    });

    await screen.findByRole('heading', { name: 'Changer le mot de passe' });
    expect(window.location.pathname).toBe('/change-password');
    expect(store.getState().auth.passwordChangeRequired).toBe(true);
    expect(store.getState().auth.token).toBe('session-test');
    // The caller can still read the body
    expect((await response.json()).code).toBe('PASSWORD_CHANGE_REQUIRED');
});

it.each([
    { label: 'un autre 403', response: () => problem(403, 'ACCOUNT_DISABLED') },
    { label: 'un 403 sans corps JSON', response: () => new Response('Forbidden', { status: 403 }) },
])('$label ne restreint pas la session', async ({ response }) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response()));
    const store = storeWithSession('ASSOCIATION');
    await createApiClient(store)('/api/merchant-requests');

    expect(store.getState().auth.passwordChangeRequired).toBeFalsy();
});

it('redirige une session restreinte depuis les espaces protégés', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const store = createAppStore();
    store.dispatch(signedIn(makeToken({ role: 'ASSOCIATION', passwordChangeRequired: true })));
    renderAt('/admin', store);

    await screen.findByRole('heading', { name: 'Changer le mot de passe' });
    expect(window.location.pathname).toBe('/change-password');
    expect(screen.getByText('Vous devez choisir un nouveau mot de passe avant d’utiliser l’application.'))
        .toBeDefined();
});

it('renvoie vers la connexion pour changer le mot de passe sans session', async () => {
    vi.stubGlobal('fetch', vi.fn());
    renderAt('/change-password');

    await screen.findByRole('heading', { name: 'Se connecter' });
    expect(window.location.pathname).toBe('/login');
});

it.each(['/', '/register/merchant', '/prototype/commande', '/merchant'])(
    'une session restreinte n’ouvre aucun autre écran (%s)',
    async (path) => {
        vi.stubGlobal('fetch', vi.fn());
        const store = createAppStore();
        store.dispatch(signedIn(makeToken({ role: 'ASSOCIATION', passwordChangeRequired: true })));
        renderAt(path, store);

        await screen.findByRole('heading', { name: 'Changer le mot de passe' });
        expect(window.location.pathname).toBe('/change-password');
        expect(screen.queryByRole('link', { name: 'Accueil' })).toBeNull();
        expect(screen.queryByRole('link', { name: 'Espace association' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeDefined();
    },
);

it('la déconnexion depuis une session restreinte ramène à la connexion', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const store = createAppStore();
    store.dispatch(signedIn(makeToken({ role: 'ASSOCIATION', passwordChangeRequired: true })));
    renderAt('/change-password', store);
    fireEvent.click(await screen.findByRole('button', { name: 'Se déconnecter' }));

    await screen.findByRole('heading', { name: 'Se connecter' });
    expect(store.getState().auth.token).toBeNull();
});

it('un changement valide ouvre l’espace association avec « Mot de passe modifié »', async () => {
    const fresh = makeToken({ role: 'ASSOCIATION', permissions: ['VALIDATE_MERCHANTS'] });
    vi.stubGlobal('fetch', vi.fn(async (path) => (path === '/api/users/me/password'
        ? new Response(JSON.stringify({ accessToken: fresh, passwordChangeRequired: false }), {
            status: 200, headers: { 'Content-Type': 'application/json' },
        })
        : new Response(JSON.stringify({ count: 0 }), {
            status: 200, headers: { 'Content-Type': 'application/json' },
        }))));
    const store = createAppStore();
    store.dispatch(signedIn(makeToken({ role: 'ASSOCIATION', passwordChangeRequired: true })));
    renderAt('/change-password', store);
    fireEvent.change(await screen.findByLabelText('Mot de passe actuel'), { target: { value: 'mot-de-passe-initial' } });
    fireEvent.change(screen.getByLabelText('Nouveau mot de passe'), { target: { value: 'nouveau-mot-de-passe-solide' } });
    fireEvent.change(screen.getByLabelText('Confirmer le nouveau mot de passe'), {
        target: { value: 'nouveau-mot-de-passe-solide' },
    });
    fireEvent.submit(screen.getByRole('form', { name: 'Changement de mot de passe' }));

    expect(await screen.findByText('Mot de passe modifié')).toBeDefined();
    expect(window.location.pathname).toBe('/admin');
    expect(store.getState().auth.passwordChangeRequired).toBe(false);
});
