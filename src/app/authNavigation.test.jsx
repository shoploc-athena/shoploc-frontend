import { afterEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import App from '../App';
import { createAppStore } from './store';
import { createApiClient } from './apiClient';
import authReducer from '../features/auth/authSlice';
import { readSession } from '../features/auth/jwt';
import productsReducer from '../features/products/productsSlice';
import { auditAccessibility } from '../test/auditAccessibility';

function renderAt(path, store = createAppStore()) {
    window.history.replaceState(null, '', path);
    return {
        ...render(<Provider store={store}><App /></Provider>),
        store,
    };
}

function storeWithSession(role, permissions = [], expiresAt = Date.now() + 60000) {
    return configureStore({
        reducer: { auth: authReducer, products: productsReducer },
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

    fireEvent.change(screen.getByLabelText('Adresse courriel'), {
        target: { value: 'merchant@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Mot de passe'), {
        target: { value: 'password-for-test' },
    });
    fireEvent.submit(screen.getByLabelText('Adresse courriel').closest('form'));

    expect((await screen.findByRole('alert')).textContent)
        .toBe('Adresse courriel ou mot de passe incorrect.');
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
            merchantRequestStatus: 'REFUSED',
            refusalReason: 'Adresse du commerce non vérifiable.',
        }),
    }));
    renderAt('/login');

    fireEvent.change(screen.getByLabelText('Adresse courriel'), {
        target: { value: 'merchant@example.test' },
    });
    fireEvent.change(screen.getByLabelText('Mot de passe'), {
        target: { value: 'password-for-test' },
    });
    fireEvent.submit(screen.getByLabelText('Adresse courriel').closest('form'));

    expect((await screen.findByRole('alert')).textContent)
        .toBe('Votre demande a été refusée. Motif : Adresse du commerce non vérifiable.');
});

it('redirige une personne non connectée vers la connexion pour une route protégée', async () => {
    renderAt('/merchant/articles?sort=name');
    await screen.findByRole('heading', { name: 'Se connecter' });
    expect(window.location.pathname).toBe('/login');
    expect(window.history.state.usr.from).toBe('/merchant/articles?sort=name');
});

it.each([
    ['/merchant', 'MERCHANT', [], 'Espace commerçant'],
    ['/association', 'ASSOCIATION', ['VALIDATE_MERCHANTS'], 'Espace association'],
    ['/merchant', 'ASSOCIATION', ['VALIDATE_MERCHANTS'], 'Accès non autorisé'],
    ['/association', 'MERCHANT', [], 'Accès non autorisé'],
    ['/association', 'ASSOCIATION', [], 'Accès non autorisé'],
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
