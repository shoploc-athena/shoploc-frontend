import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppStore } from '../../app/store';
import { auditAccessibility } from '../../test/auditAccessibility';
import LoginPage from './LoginPage';
import { makeToken } from '../../test/authToken';

function Destination({ title }) {
    const { pathname, search } = useLocation();
    return <><h1>{title}</h1><p data-testid="destination">{pathname + search}</p></>;
}

function renderLogin(from) {
    const store = createAppStore();
    return {
        store,
        ...render(
            <Provider store={store}>
                <MemoryRouter initialEntries={[{ pathname: '/login', state: from ? { from } : null }]}>
                    <Routes>
                        <Route path="/login" element={<main><LoginPage /></main>} />
                        <Route path="/merchant/*" element={<Destination title="Espace commerçant" />} />
                        <Route path="/admin/*" element={<Destination title="Espace association" />} />
                        <Route path="/change-password" element={<Destination title="Changer le mot de passe" />} />
                        <Route path="/" element={<Destination title="Accueil" />} />
                    </Routes>
                </MemoryRouter>
            </Provider>,
        ),
    };
}

function submitLogin() {
    fireEvent.change(screen.getByLabelText('Adresse e-mail'), {
        target: { value: 'merchant@example.org' },
    });
    fireEvent.change(screen.getByLabelText('Mot de passe'), {
        target: { value: 'test-password' },
    });
    fireEvent.submit(screen.getByRole('form', { name: 'Connexion' }));
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

it('présente un formulaire vide, étiqueté et sans violation axe', async () => {
    const { container } = renderLogin();
    expect(screen.getByLabelText('Adresse e-mail').value).toBe('');
    expect(screen.getByLabelText('Mot de passe').value).toBe('');
    expect(screen.getByLabelText('Mot de passe').type).toBe('password');
    expect(screen.getByLabelText('Adresse e-mail').required).toBe(true);
    expect(screen.getByLabelText('Mot de passe').required).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

describe('messages selon l’état du compte', () => {
    it.each([
        {
            status: 401,
            body: {},
            message: 'Adresse e-mail ou mot de passe incorrect',
        },
        {
            status: 403,
            body: { code: 'ACCOUNT_PENDING', merchantRequestStatus: 'PENDING' },
            message: "Votre demande est en cours de validation par l'association des commerçants.",
        },
        {
            status: 403,
            body: { code: 'ACCOUNT_PENDING', merchantRequestStatus: 'REFUSED', refusalReason: 'Adresse incomplète.' },
            message: 'Votre demande a été refusée. Motif : Adresse incomplète.',
        },
        {
            status: 403,
            body: { code: 'ACCOUNT_DISABLED' },
            message: 'Votre compte est désactivé.',
        },
    ])('annonce $message et le relie aux champs', async ({ status, body, message }) => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: false, status, json: async () => body,
        }));
        const { store, container } = renderLogin();
        submitLogin();
        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toBe(message);
        await waitFor(() => expect(document.activeElement).toBe(alert));
        expect(screen.getByLabelText('Adresse e-mail').getAttribute('aria-describedby'))
            .toContain(alert.id);
        expect(screen.getByLabelText('Mot de passe').getAttribute('aria-describedby'))
            .toContain(alert.id);
        expect(screen.getByLabelText('Mot de passe').value).toBe('');
        expect(JSON.stringify(store.getState())).not.toContain('test-password');
        expect(store.getState().auth.token).toBeNull();
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('affiche le motif exact comme du texte sans interpréter le HTML', async () => {
        const reason = '<img src=x onerror="alert(1)"> <strong>Document manquant</strong>';
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
            ok: false,
            status: 403,
            json: async () => ({
                code: 'ACCOUNT_PENDING', merchantRequestStatus: 'REFUSED', refusalReason: reason,
            }),
        }));
        const { container } = renderLogin();
        submitLogin();
        expect((await screen.findByRole('alert')).textContent)
            .toBe(`Votre demande a été refusée. Motif : ${reason}`);
        expect(container.querySelector('img')).toBeNull();
        expect(container.querySelector('strong')).toBeNull();
    });

    it.each([
        { code: 'UNKNOWN' },
        { code: 'ACCOUNT_PENDING', merchantRequestStatus: 'UNKNOWN' },
        null,
    ])('signale un refus inattendu sans inventer un état de compte (%#)', async (body) => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => body }));
        renderLogin();
        submitLogin();
        expect((await screen.findByRole('alert')).textContent)
            .toBe('La connexion est indisponible. Veuillez réessayer.');
    });
});

it('annonce le chargement, empêche les doubles envois et efface immédiatement le mot de passe', async () => {
    let respond;
    const fetchMock = vi.fn(() => new Promise((resolve) => { respond = resolve; }));
    vi.stubGlobal('fetch', fetchMock);
    renderLogin();
    screen.getByLabelText('Adresse e-mail').focus();
    submitLogin();
    expect(screen.getByRole('status').textContent).toBe('Connexion en cours…');
    expect(screen.getByRole('button', { name: 'Se connecter' }).disabled).toBe(true);
    expect(screen.getAllByText('Connexion en cours…')).toHaveLength(1);
    expect(screen.getByLabelText('Mot de passe').value).toBe('');
    expect(screen.getByLabelText('Adresse e-mail').readOnly).toBe(true);
    expect(screen.getByLabelText('Mot de passe').readOnly).toBe(true);
    expect(document.activeElement).toBe(screen.getByLabelText('Adresse e-mail'));
    fireEvent.submit(screen.getByRole('form', { name: 'Connexion' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [path, options] = fetchMock.mock.calls[0];
    expect(path).toBe('/api/users/auth/login');
    expect(JSON.parse(options.body)).toEqual({ email: 'merchant@example.org', password: 'test-password' });
    expect(options.headers.has('Authorization')).toBe(false);
    await act(async () => { respond({ ok: false, status: 401 }); });
    expect(screen.getByRole('button', { name: 'Se connecter' }).disabled).toBe(false);
    expect(screen.getByLabelText('Adresse e-mail').readOnly).toBe(false);
});

it.each([
    { role: 'MERCHANT', title: 'Espace commerçant' },
    { role: 'ASSOCIATION', title: 'Espace association' },
])('enregistre la session et redirige $role vers son espace', async ({ role, title }) => {
    const token = makeToken({
        role,
        permissions: role === 'ASSOCIATION' ? ['VALIDATE_MERCHANTS'] : [],
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true, status: 200, json: async () => ({ accessToken: token }),
    }));
    const { store } = renderLogin();
    submitLogin();
    await screen.findByRole('heading', { name: title });
    expect(store.getState().auth).toMatchObject({ token, role });
    expect(JSON.stringify(store.getState())).not.toContain('test-password');
});

it('permet une nouvelle tentative après une panne réseau', async () => {
    vi.stubGlobal('fetch', vi.fn()
        .mockRejectedValueOnce(new TypeError('Network unavailable'))
        .mockResolvedValueOnce({ ok: false, status: 401 }));
    renderLogin();
    submitLogin();
    expect((await screen.findByRole('alert')).textContent)
        .toBe('La connexion est indisponible. Veuillez réessayer.');
    submitLogin();
    await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toBe('Adresse e-mail ou mot de passe incorrect');
    });
});

it.each([
    { role: 'MERCHANT', permissions: [], from: '/merchant/articles?sort=name', expected: '/merchant/articles?sort=name' },
    { role: 'MERCHANT', permissions: [], from: '/admin', expected: '/merchant' },
    { role: 'MERCHANT', permissions: [], from: '//example.org', expected: '/merchant' },
    { role: 'ASSOCIATION', permissions: ['VALIDATE_MERCHANTS'], from: '/admin/merchant-requests', expected: '/admin/merchant-requests' },
    { role: 'ASSOCIATION', permissions: ['VALIDATE_MERCHANTS'], from: '/merchant', expected: '/admin' },
    { role: 'ASSOCIATION', permissions: [], from: '/admin/merchant-requests', expected: '/admin/merchant-requests' },
])('redirige $role vers $expected pour la destination $from', async ({ role, permissions, from, expected }) => {
    const token = makeToken({ role, permissions });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true, status: 200, json: async () => ({ accessToken: token }),
    }));
    renderLogin(from);
    submitLogin();

    const headings = {
        merchant: 'Espace commerçant',
        admin: 'Espace association',
        '': 'Accueil',
    };
    const heading = headings[expected.split('/')[1]];
    await screen.findByRole('heading', { name: heading });
    expect(screen.getByTestId('destination').textContent).toBe(expected);
});

it.each([
    { label: 'invalide', token: 'not-a-token' },
    { label: 'expiré', token: () => makeToken({ expiresInSeconds: -1 }) },
])('refuse la connexion avec un jeton $label sans enregistrer de session', async ({ token }) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ accessToken: typeof token === 'function' ? token() : token }),
    }));
    const { store } = renderLogin();
    submitLogin();

    expect((await screen.findByRole('alert')).textContent)
        .toBe('La connexion est indisponible. Veuillez réessayer.');
    expect(store.getState().auth.token).toBeNull();
    expect(screen.getByRole('heading', { name: 'Se connecter' })).toBeDefined();
    expect(screen.queryByTestId('destination')).toBeNull();
});

it('annonce une erreur française pour un 403 dont le corps n’est pas du JSON', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => { throw new SyntaxError('Unexpected token <'); },
    }));
    const { store } = renderLogin();
    submitLogin();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('La connexion est indisponible. Veuillez réessayer.');
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(store.getState().auth.token).toBeNull();
    expect(screen.getByRole('button', { name: 'Se connecter' }).disabled).toBe(false);
});

it('annonce la limite de tentatives quand la passerelle répond 429', async () => {
    const json = vi.fn();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429, json }));
    const { store } = renderLogin();
    submitLogin();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Trop de tentatives de connexion. Veuillez réessayer dans une minute.');
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect(json).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Mot de passe').value).toBe('');
    expect(screen.getByLabelText('Adresse e-mail').getAttribute('aria-invalid')).toBeNull();
    expect(store.getState().auth.token).toBeNull();
    expect(screen.getByRole('button', { name: 'Se connecter' }).disabled).toBe(false);
});

it.each([
    { source: 'la réponse de connexion', token: () => makeToken({ role: 'ASSOCIATION' }), flag: true },
    { source: 'le jeton', token: () => makeToken({ role: 'ASSOCIATION', passwordChangeRequired: true }), flag: false },
])('envoie vers le changement de mot de passe quand $source l’exige', async ({ token, flag }) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true, status: 200, json: async () => ({ accessToken: token(), passwordChangeRequired: flag }),
    }));
    const { store } = renderLogin('/admin/merchant-requests');
    submitLogin();

    expect((await screen.findByTestId('destination')).textContent).toBe('/change-password');
    expect(store.getState().auth.passwordChangeRequired).toBe(true);
});
