import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import App from '../App';
import { createAppStore } from './store';
import { auditAccessibility } from '../test/auditAccessibility';

function renderAt(path) {
    window.history.replaceState(null, '', path);
    const store = createAppStore();
    return {
        ...render(<Provider store={store}><App /></Provider>),
        store,
    };
}

afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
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
