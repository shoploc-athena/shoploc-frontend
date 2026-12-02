import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createAppStore } from '../../app/store';
import { auditAccessibility } from '../../test/auditAccessibility';
import LoginPage from './LoginPage';
import { readSession } from './jwt';

// These component tests isolate JWT decoding; they do not generate or verify JWTs.
vi.mock('./jwt', () => ({ readSession: vi.fn() }));

function renderLogin() {
    const store = createAppStore();
    return {
        store,
        ...render(
            <Provider store={store}>
                <MemoryRouter initialEntries={['/login']}>
                    <Routes>
                        <Route path="/login" element={<main><LoginPage /></main>} />
                        <Route path="/merchant" element={<h1>Espace commerçant</h1>} />
                        <Route path="/association" element={<h1>Espace association</h1>} />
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
    submitLogin();
    expect(screen.getByRole('status').textContent).toBe('Connexion en cours…');
    expect(screen.getByRole('button', { name: 'Connexion en cours…' }).disabled).toBe(true);
    expect(screen.getByLabelText('Mot de passe').value).toBe('');
    fireEvent.submit(screen.getByRole('form', { name: 'Connexion' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [path, options] = fetchMock.mock.calls[0];
    expect(path).toBe('/api/users/auth/login');
    expect(JSON.parse(options.body)).toEqual({ email: 'merchant@example.org', password: 'test-password' });
    expect(options.headers.has('Authorization')).toBe(false);
    await act(async () => { respond({ ok: false, status: 401 }); });
    expect(screen.getByRole('button', { name: 'Se connecter' }).disabled).toBe(false);
});

it.each([
    { role: 'MERCHANT', title: 'Espace commerçant' },
    { role: 'ASSOCIATION', title: 'Espace association' },
])('enregistre la session et redirige $role vers son espace', async ({ role, title }) => {
    vi.mocked(readSession).mockReturnValue({
        token: 'opaque-session',
        role,
        permissions: role === 'ASSOCIATION' ? ['VALIDATE_MERCHANTS'] : [],
        expiresAt: 2000000000000,
        message: null,
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        ok: true, status: 200, json: async () => ({ accessToken: 'opaque-session' }),
    }));
    const { store } = renderLogin();
    submitLogin();
    await screen.findByRole('heading', { name: title });
    expect(readSession).toHaveBeenCalledWith('opaque-session');
    expect(store.getState().auth).toMatchObject({ token: 'opaque-session', role });
    expect(JSON.stringify(store.getState())).not.toContain('test-password');
});

it('permet une nouvelle tentative après une panne réseau', async () => {
    vi.stubGlobal('fetch', vi.fn()
        .mockRejectedValueOnce(new TypeError('Network unavailable'))
        .mockResolvedValueOnce({ ok: false, status: 401 }));
    renderLogin();
    submitLogin();
    await screen.findByRole('alert');
    submitLogin();
    await waitFor(() => {
        expect(screen.getByRole('alert').textContent).toBe('Adresse e-mail ou mot de passe incorrect');
    });
});
