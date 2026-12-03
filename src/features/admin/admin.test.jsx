import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { createAppStore } from '../../app/store';
import { auditAccessibility } from '../../test/auditAccessibility';
import { makeToken } from '../../test/authToken';
import { signedIn } from '../auth/authSlice';
import AdminLayout from './AdminLayout';
import { ADMIN_MENU, visibleEntries } from './menu';

const COUNT_URL = '/api/users/merchant-requests?status=PENDING&page=0&size=1';
const LIST_URL = '/api/users/merchant-requests?status=PENDING&page=0&size=20';
const MENU_NAME = 'Menu d’administration';
const ALL_RIGHTS = ['VALIDATE_MERCHANTS'];

function answer(status, body) {
    return { ok: status < 400, status, json: async () => body };
}

function pageOf(total, content = []) {
    return { content, page: { size: 1, number: 0, totalElements: total, totalPages: total } };
}

// fetch double: routes map a URL to a response (or to a function returning one)
function stubApi(routes = {}) {
    const fetchMock = vi.fn(async (path) => {
        const route = routes[path];
        if (route === undefined) throw new Error(`Unexpected request: ${path}`);
        return typeof route === 'function' ? route() : route;
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}

function storeFor(role, permissions) {
    const store = createAppStore();
    store.dispatch(signedIn(makeToken({ role, permissions })));
    return store;
}

function renderAt(path, { role = 'ASSOCIATION', permissions = ALL_RIGHTS } = {}) {
    window.history.replaceState(null, '', path);
    const store = storeFor(role, permissions);
    return { store, ...render(<Provider store={store}><App /></Provider>) };
}

function renderLayout({ menu, permissions = ALL_RIGHTS, path = '/admin' } = {}) {
    const store = storeFor('ASSOCIATION', permissions);
    return {
        store,
        ...render(
            <Provider store={store}>
                <MemoryRouter initialEntries={[path]}>
                    <Routes>
                        <Route path="/admin" element={<AdminLayout menu={menu} />}>
                            <Route index element={<h1>Page de test</h1>} />
                        </Route>
                        <Route path="/login" element={<h1>Connexion</h1>} />
                    </Routes>
                </MemoryRouter>
            </Provider>,
        ),
    };
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
});

describe('menu défini par des données', () => {
    it('garde les entrées sans droit requis et celles dont le droit est dans le jeton', () => {
        const labels = (permissions) => visibleEntries(ADMIN_MENU, permissions).map((entry) => entry.label);

        expect(labels(ALL_RIGHTS)).toEqual(['Accueil', 'Demandes des commerçants']);
        expect(labels([])).toEqual(['Accueil']);
        expect(labels(['AUTRE_DROIT'])).toEqual(['Accueil']);
    });
});

describe('AdminLayout', () => {
    it('affiche le menu adapté aux droits, la barre du haut et la zone de contenu', async () => {
        const { container } = renderLayout();

        const menu = screen.getByRole('navigation', { name: MENU_NAME });
        expect(within(menu).getAllByRole('link').map((link) => link.textContent))
            .toEqual(['Accueil', 'Demandes des commerçants']);
        expect(within(menu).getByRole('link', { name: 'Demandes des commerçants' }).getAttribute('href'))
            .toBe('/admin/merchant-requests');
        expect(screen.getByText('Compte : Association')).toBeDefined();
        expect(screen.getByRole('button', { name: 'Se déconnecter' })).toBeDefined();
        expect(screen.getByRole('main').id).toBe('admin-content');
        expect(screen.getByRole('link', { name: 'Aller au contenu' }).getAttribute('href')).toBe('#admin-content');
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('n’affiche pas une entrée dont le droit manque', () => {
        renderLayout({ permissions: [] });

        const menu = screen.getByRole('navigation', { name: MENU_NAME });
        expect(within(menu).getAllByRole('link').map((link) => link.textContent)).toEqual(['Accueil']);
    });

    it('accepte une nouvelle entrée ou un autre rôle sans changer la mise en page', () => {
        const menu = [
            ...ADMIN_MENU,
            { id: 'stats', label: 'Statistiques de la ville', to: '/admin/stats', permission: 'VIEW_CITY_STATS' },
        ];

        const { unmount } = renderLayout({ menu, permissions: ['VIEW_CITY_STATS'] });
        expect(screen.getByRole('link', { name: 'Statistiques de la ville' })).toBeDefined();
        expect(screen.queryByRole('link', { name: 'Demandes des commerçants' })).toBeNull();
        unmount();

        renderLayout({ menu, permissions: ALL_RIGHTS });
        expect(screen.queryByRole('link', { name: 'Statistiques de la ville' })).toBeNull();
        expect(screen.getByRole('link', { name: 'Demandes des commerçants' })).toBeDefined();
    });

    it('signale l’entrée active avec aria-current', () => {
        renderLayout();

        expect(screen.getByRole('link', { name: 'Accueil' }).getAttribute('aria-current')).toBe('page');
        expect(screen.getByRole('link', { name: 'Demandes des commerçants' }).getAttribute('aria-current'))
            .toBeNull();
    });

    it('replie et déplie la barre latérale avec un bouton', async () => {
        const { container } = renderLayout();
        const toggle = screen.getByRole('button', { name: 'Réduire le menu' });
        expect(toggle.getAttribute('aria-expanded')).toBe('true');
        expect(toggle.getAttribute('aria-controls')).toBe('admin-sidebar');

        fireEvent.click(toggle);

        expect(screen.queryByRole('navigation', { name: MENU_NAME })).toBeNull();
        expect(screen.getByRole('button', { name: 'Afficher le menu' }).getAttribute('aria-expanded')).toBe('false');
        expect((await auditAccessibility(container)).violations).toEqual([]);

        fireEvent.click(screen.getByRole('button', { name: 'Afficher le menu' }));

        expect(screen.getByRole('navigation', { name: MENU_NAME })).toBeDefined();
        expect(screen.getByRole('button', { name: 'Réduire le menu' }).getAttribute('aria-expanded')).toBe('true');
    });

    it('garde l’état replié en mémoire uniquement', () => {
        const setItem = vi.spyOn(Storage.prototype, 'setItem');
        renderLayout();

        fireEvent.click(screen.getByRole('button', { name: 'Réduire le menu' }));

        expect(setItem).not.toHaveBeenCalled();
        expect(window.localStorage.length).toBe(0);
        expect(window.sessionStorage.length).toBe(0);
    });

    it('déconnecte l’utilisateur et le renvoie vers la connexion', async () => {
        const { store } = renderLayout();

        fireEvent.click(screen.getByRole('button', { name: 'Se déconnecter' }));

        expect(await screen.findByRole('heading', { name: 'Connexion' })).toBeDefined();
        expect(store.getState().auth.token).toBeNull();
    });
});

describe('routes /admin', () => {
    it('montre la zone admin à l’association, avec le nombre de demandes en attente', async () => {
        const fetchMock = stubApi({ [COUNT_URL]: answer(200, pageOf(3)) });
        const { container } = renderAt('/admin');

        expect(await screen.findByRole('heading', { name: 'Accueil de l’administration' })).toBeDefined();
        expect((await screen.findByText('3 demandes en attente')).getAttribute('role')).toBe('status');
        expect(screen.getByRole('link', { name: 'Voir les demandes' }).getAttribute('href'))
            .toBe('/admin/merchant-requests');
        const menu = screen.getByRole('navigation', { name: MENU_NAME });
        expect(within(menu).getAllByRole('link').map((link) => link.textContent))
            .toEqual(['Accueil', 'Demandes des commerçants']);
        expect(within(menu).getByRole('link', { name: 'Accueil' }).getAttribute('aria-current')).toBe('page');
        // The admin area has its own layout: no public header around it
        expect(screen.queryByRole('navigation', { name: 'Navigation principale' })).toBeNull();
        expect(fetchMock.mock.calls[0][1].headers.get('Authorization')).toMatch(/^Bearer /);
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it.each([
        [0, 'Aucune demande en attente.'],
        [1, '1 demande en attente'],
        [12, '12 demandes en attente'],
    ])('annonce %i demande(s) en attente', async (total, message) => {
        stubApi({ [COUNT_URL]: answer(200, pageOf(total)) });
        renderAt('/admin');

        expect((await screen.findByText(message)).getAttribute('role')).toBe('status');
    });

    it('signale une erreur du service et permet de réessayer', async () => {
        let calls = 0;
        stubApi({ [COUNT_URL]: () => (++calls === 1 ? answer(500, {}) : answer(200, pageOf(2))) });
        const { container } = renderAt('/admin');

        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toContain('Le service est indisponible. Veuillez réessayer.');
        expect((await auditAccessibility(container)).violations).toEqual([]);

        fireEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }));

        expect(await screen.findByText('2 demandes en attente')).toBeDefined();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('cache le menu et le compteur sans le droit de valider les commerçants', async () => {
        const fetchMock = stubApi();
        renderAt('/admin', { permissions: [] });

        expect(await screen.findByRole('heading', { name: 'Accueil de l’administration' })).toBeDefined();
        const menu = screen.getByRole('navigation', { name: MENU_NAME });
        expect(within(menu).getAllByRole('link').map((link) => link.textContent)).toEqual(['Accueil']);
        expect(screen.queryByText('Demandes des commerçants', { selector: 'h2' })).toBeNull();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('refuse la page des demandes sans le droit, dans la mise en page admin', async () => {
        const fetchMock = stubApi();
        renderAt('/admin/merchant-requests', { permissions: [] });

        expect(await screen.findByRole('heading', { name: 'Accès non autorisé' })).toBeDefined();
        expect(screen.getByRole('navigation', { name: MENU_NAME })).toBeDefined();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each(['CUSTOMER', 'MERCHANT'])('refuse la zone admin à un compte %s sans afficher le menu admin', async (role) => {
        const fetchMock = stubApi();
        const { container } = renderAt('/admin', { role, permissions: [] });

        expect(await screen.findByRole('heading', { name: 'Accès non autorisé' })).toBeDefined();
        expect(screen.queryByRole('navigation', { name: MENU_NAME })).toBeNull();
        // The denial page uses the public layout, so the page is still usable
        expect(screen.getByRole('navigation', { name: 'Navigation principale' })).toBeDefined();
        expect(fetchMock).not.toHaveBeenCalled();
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('renvoie un visiteur anonyme vers la connexion', async () => {
        stubApi();
        window.history.replaceState(null, '', '/admin');
        render(<Provider store={createAppStore()}><App /></Provider>);

        expect(await screen.findByRole('heading', { name: 'Se connecter' })).toBeDefined();
        expect(window.location.pathname).toBe('/login');
    });

    it('garde les anciennes adresses /association en les redirigeant vers /admin', async () => {
        stubApi({
            '/api/users/merchant-requests/id-1': answer(200, {
                id: 'id-1', firstName: 'Camille', lastName: 'Durand', storeName: 'Maison 1',
                storeAddress: '1 rue Nationale', status: 'PENDING', createdAt: '2026-12-01T09:30:00Z',
            }),
        });
        renderAt('/association/merchant-requests/id-1?from=mail');

        expect(await screen.findByText('Maison 1')).toBeDefined();
        expect(window.location.pathname + window.location.search).toBe('/admin/merchant-requests/id-1?from=mail');
    });

    it('affiche une page introuvable dans la zone admin', async () => {
        stubApi();
        renderAt('/admin/inconnue');

        expect(await screen.findByRole('heading', { name: 'Page introuvable' })).toBeDefined();
        expect(screen.getByRole('link', { name: 'Retour à l’accueil de l’administration' }).getAttribute('href'))
            .toBe('/admin');
        expect(screen.getByRole('navigation', { name: MENU_NAME })).toBeDefined();
    });
});

describe('focus et navigation au clavier', () => {
    it('laisse le lien d’évitement en premier à l’ouverture directe, puis place le focus sur le titre', async () => {
        stubApi({ [COUNT_URL]: answer(200, pageOf(0)), [LIST_URL]: answer(200, pageOf(0)) });
        renderAt('/admin');
        await screen.findByRole('heading', { name: 'Accueil de l’administration' });

        expect(document.activeElement).toBe(document.body);

        fireEvent.click(screen.getByRole('link', { name: 'Demandes des commerçants' }));

        const title = await screen.findByRole('heading', { name: 'Demandes d’adhésion' });
        await waitFor(() => expect(document.activeElement).toBe(title));
        expect(screen.getByRole('link', { name: 'Demandes des commerçants' }).getAttribute('aria-current'))
            .toBe('page');
    });

    it('place le focus sur le titre quand l’agent arrive depuis la connexion', async () => {
        const token = makeToken({ role: 'ASSOCIATION', permissions: ALL_RIGHTS });
        stubApi({
            '/api/users/auth/login': answer(200, { accessToken: token }),
            [COUNT_URL]: answer(200, pageOf(0)),
        });
        window.history.replaceState(null, '', '/login');
        render(<Provider store={createAppStore()}><App /></Provider>);
        await screen.findByRole('heading', { name: 'Se connecter' });

        fireEvent.change(screen.getByLabelText('Adresse e-mail'), { target: { value: 'agent@example.test' } });
        fireEvent.change(screen.getByLabelText('Mot de passe'), { target: { value: 'password-for-test' } });
        fireEvent.submit(screen.getByLabelText('Adresse e-mail').closest('form'));

        const title = await screen.findByRole('heading', { name: 'Accueil de l’administration' });
        await waitFor(() => expect(document.activeElement).toBe(title));
        expect(window.location.pathname).toBe('/admin');
    });
});