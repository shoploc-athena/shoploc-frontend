import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import RouteNotice from '../../app/RouteNotice';
import { createAppStore } from '../../app/store';
import { auditAccessibility } from '../../test/auditAccessibility';
import { makeToken } from '../../test/authToken';
import { signedIn } from './authSlice';
import ChangePasswordPage from './ChangePasswordPage';

const CURRENT = 'mot-de-passe-initial';
const NEXT = 'nouveau-mot-de-passe-solide';

function Destination({ title }) {
    const { pathname } = useLocation();
    return <><RouteNotice /><h1>{title}</h1><p data-testid="destination">{pathname}</p></>;
}

function renderPage({ role = 'ASSOCIATION', restricted = true } = {}) {
    const store = createAppStore();
    const token = makeToken({ role, passwordChangeRequired: restricted ? true : undefined });
    store.dispatch(signedIn(token));
    return {
        store,
        token,
        ...render(
            <Provider store={store}>
                <MemoryRouter initialEntries={['/change-password']}>
                    <Routes>
                        <Route path="/change-password" element={<main><ChangePasswordPage /></main>} />
                        <Route path="/admin/*" element={<Destination title="Espace association" />} />
                        <Route path="/merchant/*" element={<Destination title="Espace commerçant" />} />
                        <Route path="/login" element={<Destination title="Se connecter" />} />
                    </Routes>
                </MemoryRouter>
            </Provider>,
        ),
    };
}

function fill({ current = CURRENT, next = NEXT, confirmation = next } = {}) {
    fireEvent.change(screen.getByLabelText('Mot de passe actuel'), { target: { value: current } });
    fireEvent.change(screen.getByLabelText('Nouveau mot de passe'), { target: { value: next } });
    fireEvent.change(screen.getByLabelText('Confirmer le nouveau mot de passe'), {
        target: { value: confirmation },
    });
    fireEvent.submit(screen.getByRole('form', { name: 'Changement de mot de passe' }));
}

function problem(status, code) {
    return new Response(JSON.stringify({ status, code }), {
        status, headers: { 'Content-Type': 'application/problem+json' },
    });
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
});

it('présente trois champs de mot de passe étiquetés, sans violation axe', async () => {
    const { container } = renderPage();

    for (const label of ['Mot de passe actuel', 'Nouveau mot de passe', 'Confirmer le nouveau mot de passe']) {
        expect(screen.getByLabelText(label).type).toBe('password');
        expect(screen.getByLabelText(label).required).toBe(true);
    }
    expect(screen.getByLabelText('Nouveau mot de passe').autocomplete).toBe('new-password');
    expect(screen.getByText('Vous devez choisir un nouveau mot de passe avant d’utiliser l’application.'))
        .toBeDefined();
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

it('affiche ou masque le nouveau mot de passe au clavier, puis le masque à l’envoi', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    renderPage();
    const field = screen.getByLabelText('Nouveau mot de passe');
    const toggle = screen.getByRole('button', { name: 'Afficher le nouveau mot de passe' });

    expect(toggle.getAttribute('aria-controls')).toBe(field.id);
    fireEvent.click(toggle);
    expect(field.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Masquer le nouveau mot de passe' })).toBe(toggle);
    expect(screen.getByLabelText('Mot de passe actuel').type).toBe('password');
    expect(screen.getByLabelText('Confirmer le nouveau mot de passe').type).toBe('password');

    fill();
    expect(field.type).toBe('password');
});

it('n’affiche pas l’obligation quand la session n’est pas restreinte', () => {
    renderPage({ restricted: false });

    expect(screen.queryByText(/Vous devez choisir/)).toBeNull();
});

describe('vérifications avant envoi', () => {
    it.each([
        { label: 'trop court', values: { next: 'court', confirmation: 'court' }, field: 'Nouveau mot de passe',
            message: 'Le nouveau mot de passe doit contenir entre 12 et 72 caractères.' },
        { label: 'trop long', values: { next: 'a'.repeat(73) }, field: 'Nouveau mot de passe',
            message: 'Le nouveau mot de passe doit contenir entre 12 et 72 caractères.' },
        { label: 'plus de 72 octets UTF-8', values: { next: 'é'.repeat(40) }, field: 'Nouveau mot de passe',
            message: 'Le nouveau mot de passe doit contenir entre 12 et 72 caractères.' },
        { label: 'identique à l’actuel', values: { next: CURRENT }, field: 'Nouveau mot de passe',
            message: 'Le nouveau mot de passe doit être différent de l’actuel.' },
        { label: 'confirmation différente', values: { confirmation: `${NEXT}!` },
            field: 'Confirmer le nouveau mot de passe',
            message: 'La confirmation ne correspond pas au nouveau mot de passe.' },
    ])('refuse un mot de passe $label sans appeler le service', async ({ values, field, message }) => {
        vi.stubGlobal('fetch', vi.fn());
        renderPage();
        fill(values);

        expect((await screen.findByRole('alert')).textContent).toBe(message);
        const text = document.getElementById('password-error');
        expect(text.textContent).toBe(message);
        await waitFor(() => expect(document.activeElement).toBe(text));
        expect(screen.getByLabelText(field).getAttribute('aria-invalid')).toBe('true');
        expect(screen.getByLabelText(field).getAttribute('aria-describedby')).toContain(text.id);
        expect(fetch).not.toHaveBeenCalled();
    });
});

it.each([
    { role: 'ASSOCIATION', home: '/admin' },
    { role: 'MERCHANT', home: '/merchant' },
])('change le mot de passe, remplace le jeton restreint et ouvre $home', async ({ role, home }) => {
    const fresh = makeToken({ role, sub: 'user-1' });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
        accessToken: fresh, tokenType: 'Bearer', expiresIn: 900, passwordChangeRequired: false,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
    const { store, token } = renderPage({ role });
    fill();

    expect((await screen.findByTestId('destination')).textContent).toBe(home);
    expect(screen.getByRole('status').textContent).toBe('Mot de passe modifié');
    const [path, options] = fetch.mock.calls[0];
    expect(path).toBe('/api/users/me/password');
    expect(options.method).toBe('POST');
    expect(options.headers.get('Authorization')).toBe(`Bearer ${token}`);
    expect(JSON.parse(options.body)).toEqual({ currentPassword: CURRENT, newPassword: NEXT });
    expect(store.getState().auth.token).toBe(fresh);
    expect(store.getState().auth.passwordChangeRequired).toBe(false);
    expect(JSON.stringify(store.getState())).not.toContain(NEXT);
});

it('annonce l’envoi, empêche les doubles envois et vide les champs', async () => {
    let respond;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => { respond = resolve; })));
    renderPage();
    fill();

    expect(screen.getByRole('status').textContent).toBe('Changement en cours…');
    expect(screen.getByRole('button', { name: 'Changer le mot de passe' }).disabled).toBe(true);
    expect(screen.getByLabelText('Mot de passe actuel').value).toBe('');
    expect(screen.getByLabelText('Nouveau mot de passe').value).toBe('');
    fireEvent.submit(screen.getByRole('form', { name: 'Changement de mot de passe' }));
    expect(fetch).toHaveBeenCalledTimes(1);

    respond(problem(400, 'INVALID_CURRENT_PASSWORD'));
    await screen.findByRole('alert');
});

describe('erreurs du service', () => {
    it.each([
        { code: 'INVALID_CURRENT_PASSWORD', field: 'Mot de passe actuel',
            message: 'Le mot de passe actuel est incorrect.' },
        { code: 'PASSWORD_UNCHANGED', field: 'Nouveau mot de passe',
            message: 'Le nouveau mot de passe doit être différent de l’actuel.' },
        { code: 'VALIDATION_ERROR', field: 'Nouveau mot de passe',
            message: 'Le nouveau mot de passe doit contenir entre 12 et 72 caractères.' },
    ])('relie $code au bon champ', async ({ code, field, message }) => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(problem(400, code)));
        const { store, token } = renderPage();
        fill();

        expect((await screen.findByRole('alert')).textContent).toBe(message);
        expect(screen.getByLabelText(field).getAttribute('aria-invalid')).toBe('true');
        expect(store.getState().auth.token).toBe(token);
        expect(store.getState().auth.passwordChangeRequired).toBe(true);
    });

    it.each([
        { response: () => problem(403, 'ACCOUNT_DISABLED'), message: 'Votre compte est désactivé.' },
        { response: () => problem(403, 'ACCOUNT_PENDING'), message: 'Votre compte n’est pas encore activé.' },
        { response: () => problem(409, 'CONCURRENT_UPDATE'),
            message: 'Le compte a été modifié entre-temps. Veuillez réessayer.' },
        { response: () => new Response('oops', { status: 500 }),
            message: 'Le changement de mot de passe est indisponible. Veuillez réessayer.' },
    ])('annonce $message', async ({ response, message }) => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response()));
        renderPage();
        fill();

        expect((await screen.findByRole('alert')).textContent).toBe(message);
    });

    it('signale une panne réseau et renvoie la même demande avec « Réessayer »', async () => {
        const fresh = makeToken({ role: 'ASSOCIATION' });
        vi.stubGlobal('fetch', vi.fn()
            .mockRejectedValueOnce(new TypeError('Failed to fetch'))
            .mockResolvedValueOnce(new Response(JSON.stringify({
                accessToken: fresh, passwordChangeRequired: false,
            }), { status: 200, headers: { 'Content-Type': 'application/json' } })));
        const { store } = renderPage();
        fill();

        const alert = await screen.findByRole('alert');
        expect(within(alert).getByText('Le service est injoignable. Vérifiez votre connexion puis réessayez.'))
            .toBeDefined();
        expect(screen.getByLabelText('Nouveau mot de passe').value).toBe('');
        fireEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }));

        expect((await screen.findByTestId('destination')).textContent).toBe('/admin');
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(fetch.mock.calls[1][1].body).toBe(fetch.mock.calls[0][1].body);
        expect(store.getState().auth.token).toBe(fresh);
    });

    it('n’offre pas « Réessayer » pour une réponse du service', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('oops', { status: 500 })));
        renderPage();
        fill();

        await screen.findByRole('alert');
        expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    });

    it('un 401 termine la session et renvoie vers la connexion', async () => {
        vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
        const { store } = renderPage();
        fill();

        expect((await screen.findByTestId('destination')).textContent).toBe('/login');
        expect(store.getState().auth.token).toBeNull();
        expect(screen.queryByRole('alert')).toBeNull();
    });
});
