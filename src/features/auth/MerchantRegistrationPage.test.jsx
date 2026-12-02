import { afterEach, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import App from '../../App';
import { createAppStore } from '../../app/store';
import { auditAccessibility } from '../../test/auditAccessibility';

const VALID_FIELDS = {
    'Prénom': 'Marie',
    'Nom': 'Martin',
    'Adresse e-mail': 'marie@example.test',
    'Mot de passe': 'UnePhraseDeTest123!',
    'Nom du commerce': 'Maison Martin',
    'Adresse du commerce': '12 rue Nationale',
};

function renderRegistration() {
    window.history.replaceState(null, '', '/register/merchant');
    const store = createAppStore();
    return {
        ...render(<Provider store={store}><App /></Provider>),
        store,
    };
}

function fillForm(overrides = {}) {
    for (const [label, value] of Object.entries({ ...VALID_FIELDS, ...overrides })) {
        fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
}

function submitForm() {
    fireEvent.submit(screen.getByRole('form', { name: 'Inscription commerçant' }));
}

afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
});

it('ouvre un formulaire public vide, étiqueté et sans violation axe', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const { container } = renderRegistration();

    expect(screen.getByRole('heading', { name: 'Inscrire mon commerce' })).toBeDefined();
    for (const label of Object.keys(VALID_FIELDS)) {
        expect(screen.getByLabelText(label).value).toBe('');
    }
    expect(screen.getByLabelText('Prénom').autocomplete).toBe('given-name');
    expect(screen.getByLabelText('Nom').autocomplete).toBe('family-name');
    expect(screen.getByLabelText('Adresse e-mail').autocomplete).toBe('email');
    expect(screen.getByLabelText('Mot de passe').autocomplete).toBe('new-password');
    expect(screen.getByText('Les données servent uniquement à la gestion de votre compte.')).toBeDefined();
    expect(fetch).not.toHaveBeenCalled();
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

it('envoie le contrat US-03 anonymement et confirme sans connecter le commerçant', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 201 }));
    const { container, store } = renderRegistration();
    const authBefore = store.getState().auth;
    fillForm();
    submitForm();

    const confirmation = await screen.findByRole('heading', { name: 'Demande d’inscription envoyée' });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [path, options] = fetch.mock.calls[0];
    expect(path).toBe('/api/users/merchants');
    expect(options.method).toBe('POST');
    expect(options.headers.get('Content-Type')).toBe('application/json');
    expect(options.headers.get('Authorization')).toBeNull();
    expect(options.credentials).toBe('omit');
    expect(options.cache).toBe('no-store');
    expect(JSON.parse(options.body)).toEqual({
        firstName: 'Marie', lastName: 'Martin', email: 'marie@example.test',
        password: VALID_FIELDS['Mot de passe'],
        storeName: 'Maison Martin', storeAddress: '12 rue Nationale',
    });
    expect(screen.getByRole('status').textContent).toBe(
        "Votre demande a été envoyée. L'association des commerçants doit la valider avant l'activation de votre compte.",
    );
    expect(screen.queryByRole('form')).toBeNull();
    expect(store.getState().auth).toEqual(authBefore);
    expect(window.location.pathname).toBe('/register/merchant');
    await waitFor(() => expect(document.activeElement).toBe(confirmation));
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

it('permet d’afficher et de masquer le mot de passe sans envoyer de demande', () => {
    vi.stubGlobal('fetch', vi.fn());
    renderRegistration();
    const password = screen.getByLabelText('Mot de passe');
    fireEvent.change(password, { target: { value: VALID_FIELDS['Mot de passe'] } });

    fireEvent.click(screen.getByRole('button', { name: 'Afficher le mot de passe' }));
    expect(password.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Masquer le mot de passe' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Masquer le mot de passe' }));
    expect(password.type).toBe('password');
    expect(password.value).toBe(VALID_FIELDS['Mot de passe']);
    expect(fetch).not.toHaveBeenCalled();
});

it('annonce les champs obligatoires et leur associe les erreurs sans violation axe', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const { container } = renderRegistration();
    submitForm();

    const alert = screen.getByRole('alert');
    await waitFor(() => expect(document.activeElement).toBe(alert));
    for (const label of Object.keys(VALID_FIELDS)) {
        const input = screen.getByLabelText(label);
        expect(input.getAttribute('aria-invalid')).toBe('true');
        const errorId = `${input.id}-error`;
        expect(input.getAttribute('aria-describedby').split(' ')).toContain(errorId);
        expect(document.getElementById(errorId).textContent.length).toBeGreaterThan(0);
    }
    expect(fetch).not.toHaveBeenCalled();
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

it.each([
    ['trop court', 'a'.repeat(11)],
    ['trop long', 'a'.repeat(73)],
    ['trop long en UTF-8', 'é'.repeat(37)],
    ['trop long avec des caractères supplémentaires', '😀'.repeat(19)],
    ['composé uniquement d’espaces', ' '.repeat(12)],
])('refuse un mot de passe %s avant tout envoi', (_label, password) => {
    vi.stubGlobal('fetch', vi.fn());
    renderRegistration();
    fillForm({ 'Mot de passe': password });
    submitForm();

    expect(screen.getByLabelText('Mot de passe').getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toContain('72 octets UTF-8');
    expect(fetch).not.toHaveBeenCalled();
});

it.each([
    ['minimum', 'a'.repeat(12)],
    ['maximum ASCII', 'a'.repeat(72)],
    ['maximum UTF-8 accentué', 'é'.repeat(36)],
    ['maximum UTF-8 supplémentaire', '😀'.repeat(18)],
])('accepte un mot de passe à la limite %s', async (_label, password) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 201 }));
    renderRegistration();
    fillForm({ 'Mot de passe': password });
    submitForm();

    await screen.findByRole('heading', { name: 'Demande d’inscription envoyée' });
    expect(JSON.parse(fetch.mock.calls[0][1].body).password).toBe(password);
});

it.each([
    ['Prénom', 'a'.repeat(101)],
    ['Nom', 'a'.repeat(101)],
    ['Adresse e-mail', `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(63)}`],
    ['Adresse e-mail', 'adresse-invalide'],
    ['Nom du commerce', 'a'.repeat(151)],
    ['Adresse du commerce', 'a'.repeat(256)],
    ['Nom du commerce', '   '],
])('valide le champ %s avant tout envoi', (label, value) => {
    vi.stubGlobal('fetch', vi.fn());
    renderRegistration();
    fillForm({ [label]: value });
    submitForm();

    expect(screen.getByLabelText(label).getAttribute('aria-invalid')).toBe('true');
    expect(fetch).not.toHaveBeenCalled();
});

it('accepte les longueurs maximales autorisées pour les coordonnées', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 201 }));
    renderRegistration();
    const email = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(62)}`;
    expect(email.length).toBe(255);
    fillForm({
        'Prénom': 'a'.repeat(100),
        'Nom': 'b'.repeat(100),
        'Adresse e-mail': email,
        'Nom du commerce': 'c'.repeat(150),
        'Adresse du commerce': 'd'.repeat(255),
    });
    submitForm();

    await screen.findByRole('heading', { name: 'Demande d’inscription envoyée' });
    expect(JSON.parse(fetch.mock.calls[0][1].body).email).toBe(email);
});

it('empêche les doubles demandes et efface immédiatement le mot de passe pendant l’envoi', async () => {
    let completeRequest;
    vi.stubGlobal('fetch', vi.fn(() => new Promise((resolve) => {
        completeRequest = resolve;
    })));
    const { container } = renderRegistration();
    fillForm();
    fireEvent.click(screen.getByRole('button', { name: 'Afficher le mot de passe' }));
    submitForm();
    submitForm();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status').textContent).toContain('Envoi de votre demande en cours');
    expect(screen.getByRole('form').getAttribute('aria-busy')).toBe('true');
    expect(screen.getByRole('button', { name: 'Envoi en cours…' }).disabled).toBe(true);
    expect(screen.getByLabelText('Mot de passe').value).toBe('');
    expect(screen.getByLabelText('Mot de passe').type).toBe('password');
    expect((await auditAccessibility(container)).violations).toEqual([]);

    await act(async () => completeRequest({ status: 201 }));
    expect(screen.getByRole('heading', { name: 'Demande d’inscription envoyée' })).toBeDefined();
});

it('associe le conflit 409 au champ e-mail et conserve les autres informations', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 409 }));
    const { container } = renderRegistration();
    fillForm();
    submitForm();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Cette adresse e-mail est déjà utilisée');
    const email = screen.getByLabelText('Adresse e-mail');
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(email.getAttribute('aria-describedby')).toBe('registration-email-error');
    expect(screen.getByLabelText('Prénom').value).toBe('Marie');
    expect(screen.getByLabelText('Mot de passe').value).toBe('');
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

it('annonce les erreurs 400 champ par champ avec des messages français', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
        status: 400,
        json: async () => ({
            errors: [
                { field: 'lastName', message: 'must not be blank' },
                { field: 'storeAddress', message: 'size must be between 0 and 255' },
            ],
        }),
    }));
    const { container } = renderRegistration();
    fillForm();
    submitForm();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Le serveur a refusé les informations');
    expect(screen.getByLabelText('Nom').getAttribute('aria-describedby')).toBe('registration-lastName-error');
    expect(screen.getByLabelText('Adresse du commerce').getAttribute('aria-describedby'))
        .toBe('registration-storeAddress-error');
    expect(screen.getByLabelText('Adresse e-mail').getAttribute('aria-invalid')).toBeNull();
    expect(container.textContent).not.toContain('must not be blank');
    await waitFor(() => expect(document.activeElement).toBe(alert));
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

it('explique une erreur réseau et permet de réessayer après nouvelle saisie du mot de passe', async () => {
    vi.stubGlobal('fetch', vi.fn()
        .mockRejectedValueOnce(new TypeError('Failed to fetch'))
        .mockResolvedValueOnce({ status: 201 }));
    renderRegistration();
    fillForm();
    submitForm();

    expect((await screen.findByRole('alert')).textContent).toContain('Impossible de joindre le service');
    expect(screen.getByLabelText('Mot de passe').value).toBe('');
    fireEvent.change(screen.getByLabelText('Mot de passe'), {
        target: { value: VALID_FIELDS['Mot de passe'] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));

    await screen.findByRole('heading', { name: 'Demande d’inscription envoyée' });
    expect(fetch).toHaveBeenCalledTimes(2);
});

it.each([
    [503, async () => ({}), 'Le service d’inscription est indisponible'],
    [400, async () => { throw new SyntaxError('Invalid JSON'); }, 'La réponse du service d’inscription est invalide'],
    [400, async () => ({ errors: [{ field: 'unknown', message: 'Rejected' }] }), 'Le serveur a refusé les informations'],
])('annonce explicitement une réponse en erreur %s sans confirmer l’inscription', async (status, json, message) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status, json }));
    renderRegistration();
    fillForm();
    submitForm();

    expect((await screen.findByRole('alert')).textContent).toContain(message);
    expect(screen.queryByRole('heading', { name: 'Demande d’inscription envoyée' })).toBeNull();
    expect(screen.getByRole('form').getAttribute('aria-busy')).toBe('false');
    expect(fetch).toHaveBeenCalledTimes(1);
});
