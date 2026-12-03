import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { createAppStore } from '../../app/store';
import { signedIn } from '../auth/authSlice';
import { auditAccessibility } from '../../test/auditAccessibility';
import { makeToken } from '../../test/authToken';
import { formatDateTime } from './format';

const LIST_URL = '/api/users/merchant-requests?status=PENDING&page=0&size=20';

function aRequest(n, overrides = {}) {
    return {
        id: `id-${n}`,
        firstName: 'Camille',
        lastName: `Durand${n}`,
        storeName: `Maison ${n}`,
        storeAddress: `${n} rue Nationale, Lille`,
        status: 'PENDING',
        createdAt: '2026-12-01T09:30:00Z',
        reviewedAt: null,
        refusalReason: null,
        ...overrides,
    };
}

function aPage(content, { number = 0, totalPages = 1 } = {}) {
    return { content, page: { size: 20, number, totalElements: content.length, totalPages } };
}

function answer(status, body) {
    return { ok: status < 400, status, json: async () => body };
}

// fetch double: the routes map "METHOD url" to a response, or to a function returning one
function stubApi(routes) {
    const fetchMock = vi.fn(async (path, options = {}) => {
        const route = routes[`${options.method ?? 'GET'} ${path}`];
        if (route === undefined) throw new Error(`Unexpected request: ${path}`);
        return typeof route === 'function' ? route() : route;
    });
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
}

function renderAt(path, { role = 'ASSOCIATION', permissions = ['VALIDATE_MERCHANTS'] } = {}) {
    window.history.replaceState(null, '', path);
    const store = createAppStore();
    store.dispatch(signedIn(makeToken({ role, permissions })));
    return { store, ...render(<Provider store={store}><App /></Provider>) };
}

function callsTo(fetchMock, method, path) {
    return fetchMock.mock.calls.filter(([url, options]) => url === path && (options?.method ?? 'GET') === method);
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
});

describe('liste des demandes', () => {
    it('annonce le chargement puis affiche les demandes en attente', async () => {
        let release;
        const fetchMock = stubApi({
            [`GET ${LIST_URL}`]: () => new Promise((resolve) => {
                release = () => resolve(answer(200, aPage([aRequest(1), aRequest(2)])));
            }),
        });
        const { container } = renderAt('/association/merchant-requests');

        expect((await screen.findByRole('status')).textContent).toBe('Chargement des demandes…');
        await act(async () => release());

        const rows = within(await screen.findByRole('table')).getAllByRole('row');
        expect(rows).toHaveLength(3);
        const first = within(rows[1]);
        expect(first.getByRole('link', { name: 'Maison 1' }).getAttribute('href'))
            .toBe('/association/merchant-requests/id-1');
        expect(first.getByText('1 rue Nationale, Lille')).toBeDefined();
        expect(first.getByText('Camille Durand1')).toBeDefined();
        expect(first.getByText(formatDateTime('2026-12-01T09:30:00Z'))).toBeDefined();
        expect(screen.getAllByRole('columnheader').map((header) => header.textContent))
            .toEqual(['Commerce', 'Adresse', 'Demandeur', 'Date de la demande']);
        expect(fetchMock.mock.calls[0][1].headers.get('Authorization')).toMatch(/^Bearer /);
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('annonce « Aucune demande en attente. » quand la liste est vide', async () => {
        stubApi({ [`GET ${LIST_URL}`]: answer(200, aPage([])) });
        const { container } = renderAt('/association/merchant-requests');

        expect((await screen.findByText('Aucune demande en attente.')).getAttribute('role')).toBe('status');
        expect(screen.queryByRole('table')).toBeNull();
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('signale une erreur et permet de réessayer', async () => {
        let calls = 0;
        stubApi({
            [`GET ${LIST_URL}`]: () => (++calls === 1
                ? answer(500, {})
                : answer(200, aPage([aRequest(1)]))),
        });
        const { container } = renderAt('/association/merchant-requests');

        const alert = await screen.findByRole('alert');
        expect(alert.textContent).toContain('Le service est indisponible. Veuillez réessayer.');
        expect((await auditAccessibility(container)).violations).toEqual([]);

        fireEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }));

        expect(await screen.findByRole('link', { name: 'Maison 1' })).toBeDefined();
        expect(screen.queryByRole('alert')).toBeNull();
    });

    it('filtre par statut et revient à la première page', async () => {
        const fetchMock = stubApi({
            [`GET ${LIST_URL}`]: answer(200, aPage([aRequest(1)])),
            'GET /api/users/merchant-requests?status=REFUSED&page=0&size=20': answer(200, aPage([])),
        });
        renderAt('/association/merchant-requests');
        await screen.findByRole('link', { name: 'Maison 1' });

        fireEvent.change(screen.getByLabelText('Statut'), { target: { value: 'REFUSED' } });

        expect((await screen.findByText('Aucune demande refusée.')).getAttribute('role')).toBe('status');
        expect(callsTo(fetchMock, 'GET', '/api/users/merchant-requests?status=REFUSED&page=0&size=20'))
            .toHaveLength(1);
        expect(screen.queryByRole('link', { name: 'Maison 1' })).toBeNull();
    });

    it('permet de passer d’une page à l’autre', async () => {
        const fetchMock = stubApi({
            [`GET ${LIST_URL}`]: answer(200, aPage([aRequest(1)], { totalPages: 2 })),
            'GET /api/users/merchant-requests?status=PENDING&page=1&size=20':
                answer(200, aPage([aRequest(2)], { number: 1, totalPages: 2 })),
        });
        const { container } = renderAt('/association/merchant-requests');
        await screen.findByRole('link', { name: 'Maison 1' });
        // The navigation is rebuilt after each load: look it up again every time
        const pagination = () => screen.getByRole('navigation', { name: 'Pagination' });
        expect(pagination().textContent).toContain('Page 1 sur 2');
        expect(within(pagination()).getByRole('button', { name: 'Précédent' }).disabled).toBe(true);

        fireEvent.click(within(pagination()).getByRole('button', { name: 'Suivant' }));

        expect(await screen.findByRole('link', { name: 'Maison 2' })).toBeDefined();
        expect(pagination().textContent).toContain('Page 2 sur 2');
        expect(within(pagination()).getByRole('button', { name: 'Suivant' }).disabled).toBe(true);
        expect((await auditAccessibility(container)).violations).toEqual([]);

        fireEvent.click(within(pagination()).getByRole('button', { name: 'Précédent' }));

        expect(await screen.findByRole('link', { name: 'Maison 1' })).toBeDefined();
        expect(callsTo(fetchMock, 'GET', LIST_URL)).toHaveLength(2);
    });

    it('recule d’une page quand la dernière demande de la page vient d’être traitée', async () => {
        const second = 'GET /api/users/merchant-requests?status=PENDING&page=1&size=20';
        let secondCalls = 0;
        stubApi({
            [`GET ${LIST_URL}`]: answer(200, aPage([aRequest(1)], { totalPages: 2 })),
            // First visit of page 2: one request. Later (after it was handled): the page no longer exists
            [second]: () => (++secondCalls === 1
                ? answer(200, aPage([aRequest(2)], { number: 1, totalPages: 2 }))
                : answer(200, aPage([], { number: 1, totalPages: 1 }))),
        });
        renderAt('/association/merchant-requests');
        await screen.findByRole('link', { name: 'Maison 1' });
        fireEvent.click(within(screen.getByRole('navigation', { name: 'Pagination' }))
            .getByRole('button', { name: 'Suivant' }));
        await screen.findByRole('link', { name: 'Maison 2' });

        fireEvent.click(screen.getByRole('link', { name: 'Maison 2' }));
        await screen.findByRole('heading', { name: 'Demande d’adhésion' });
        fireEvent.click(screen.getByRole('link', { name: 'Retour à la liste' }));

        expect(await screen.findByRole('link', { name: 'Maison 1' })).toBeDefined();
    });
});

describe('accès à la page', () => {
    it('refuse l’accès à un commerçant sans appeler le service', async () => {
        const fetchMock = stubApi({});
        renderAt('/association/merchant-requests', { role: 'MERCHANT', permissions: [] });

        expect(await screen.findByRole('heading', { name: 'Accès non autorisé' })).toBeDefined();
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it('renvoie un visiteur anonyme vers la connexion', async () => {
        stubApi({});
        window.history.replaceState(null, '', '/association/merchant-requests/id-1');
        render(<Provider store={createAppStore()}><App /></Provider>);

        expect(await screen.findByRole('heading', { name: 'Se connecter' })).toBeDefined();
    });

    it('propose le lien depuis l’espace association', async () => {
        stubApi({});
        renderAt('/association');

        const link = await screen.findByRole('link', { name: 'Demandes d’adhésion' });
        expect(link.getAttribute('href')).toBe('/association/merchant-requests');
    });
});

describe('détail d’une demande', () => {
    const DETAIL_URL = 'GET /api/users/merchant-requests/id-1';

    it('affiche la demande avec les boutons Accepter et Refuser', async () => {
        stubApi({ [DETAIL_URL]: answer(200, aRequest(1)) });
        const { container } = renderAt('/association/merchant-requests/id-1');

        expect(await screen.findByText('Maison 1')).toBeDefined();
        const terms = screen.getAllByRole('term').map((term) => term.textContent);
        expect(terms).toEqual(['Commerce', 'Adresse', 'Demandeur', 'Date de la demande', 'Statut']);
        expect(screen.getByText('En attente')).toBeDefined();
        expect(screen.getByRole('button', { name: 'Accepter' })).toBeDefined();
        expect(screen.getByRole('button', { name: 'Refuser' })).toBeDefined();
        expect(screen.getByRole('link', { name: 'Retour à la liste' }).getAttribute('href'))
            .toBe('/association/merchant-requests');
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('n’offre aucune décision pour une demande déjà traitée et montre le motif', async () => {
        stubApi({
            [DETAIL_URL]: answer(200, aRequest(1, {
                status: 'REFUSED',
                reviewedAt: '2026-12-02T10:00:00Z',
                refusalReason: 'Adresse non vérifiable.',
            })),
        });
        renderAt('/association/merchant-requests/id-1');

        expect(await screen.findByText('Adresse non vérifiable.')).toBeDefined();
        expect(screen.getByText('Refusée')).toBeDefined();
        expect(screen.queryByRole('button', { name: 'Accepter' })).toBeNull();
        expect(screen.queryByRole('button', { name: 'Refuser' })).toBeNull();
    });

    it('annonce le chargement puis une demande introuvable', async () => {
        stubApi({ [DETAIL_URL]: answer(404, {}) });
        const { container } = renderAt('/association/merchant-requests/id-1');

        expect((await screen.findByRole('alert')).textContent).toContain('Cette demande est introuvable.');
        expect(screen.getByRole('link', { name: 'Retour à la liste' })).toBeDefined();
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });
});

describe('accepter une demande', () => {
    const DETAIL_URL = 'GET /api/users/merchant-requests/id-1';
    const ACCEPT_URL = 'POST /api/users/merchant-requests/id-1/accept';

    it('demande une confirmation, rend le focus au bouton à l’annulation', async () => {
        const fetchMock = stubApi({ [DETAIL_URL]: answer(200, aRequest(1)) });
        renderAt('/association/merchant-requests/id-1');
        const opener = await screen.findByRole('button', { name: 'Accepter' });

        fireEvent.click(opener);

        const dialog = screen.getByRole('dialog', { name: 'Accepter la demande' });
        expect(dialog.textContent).toContain('Confirmer l’acceptation de la demande de « Maison 1 » ?');
        expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Annuler' }));

        fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));

        expect(screen.queryByRole('dialog')).toBeNull();
        expect(document.activeElement).toBe(opener);
        expect(callsTo(fetchMock, 'POST', '/api/users/merchant-requests/id-1/accept')).toHaveLength(0);
    });

    it('envoie l’acceptation puis la demande disparaît de la liste', async () => {
        let pending = [aRequest(1), aRequest(2)];
        const fetchMock = stubApi({
            [DETAIL_URL]: answer(200, aRequest(1)),
            [ACCEPT_URL]: () => {
                pending = [aRequest(2)];
                return answer(200, aRequest(1, { status: 'ACCEPTED' }));
            },
            [`GET ${LIST_URL}`]: () => answer(200, aPage(pending)),
        });
        renderAt('/association/merchant-requests/id-1');
        fireEvent.click(await screen.findByRole('button', { name: 'Accepter' }));

        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmer l’acceptation' }));

        expect((await screen.findByRole('status')).textContent).toBe('La demande a été acceptée.');
        expect(await screen.findByRole('link', { name: 'Maison 2' })).toBeDefined();
        expect(screen.queryByRole('link', { name: 'Maison 1' })).toBeNull();
        const [, options] = callsTo(fetchMock, 'POST', '/api/users/merchant-requests/id-1/accept')[0];
        expect(options.headers.get('Authorization')).toMatch(/^Bearer /);
        expect(window.location.pathname).toBe('/association/merchant-requests');
    });

    it('désactive les boutons pendant l’envoi', async () => {
        let release;
        stubApi({
            [DETAIL_URL]: answer(200, aRequest(1)),
            [ACCEPT_URL]: () => new Promise((resolve) => { release = () => resolve(answer(200, {})); }),
            [`GET ${LIST_URL}`]: answer(200, aPage([])),
        });
        renderAt('/association/merchant-requests/id-1');
        fireEvent.click(await screen.findByRole('button', { name: 'Accepter' }));
        const dialog = screen.getByRole('dialog');

        fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmer l’acceptation' }));

        await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Confirmer l’acceptation' }).disabled).toBe(true));
        expect(within(dialog).getByRole('button', { name: 'Annuler' }).disabled).toBe(true);
        const cancel = new Event('cancel', { cancelable: true });
        dialog.dispatchEvent(cancel);
        expect(cancel.defaultPrevented).toBe(true);
        await act(async () => release());
        await screen.findByText('Aucune demande en attente.');
    });

    it('explique qu’un autre agent a déjà traité la demande (409) puis recharge la liste', async () => {
        let listCalls = 0;
        const fetchMock = stubApi({
            [DETAIL_URL]: answer(200, aRequest(1)),
            [ACCEPT_URL]: answer(409, { code: 'MERCHANT_REQUEST_ALREADY_DECIDED' }),
            [`GET ${LIST_URL}`]: () => {
                listCalls += 1;
                return answer(200, aPage([aRequest(2)]));
            },
        });
        const { container } = renderAt('/association/merchant-requests/id-1');
        fireEvent.click(await screen.findByRole('button', { name: 'Accepter' }));

        fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirmer l’acceptation' }));

        expect(await screen.findByRole('link', { name: 'Maison 2' })).toBeDefined();
        expect(screen.getByRole('alert').textContent)
            .toBe('Cette demande a déjà été traitée par un autre agent');
        expect(listCalls).toBe(1);
        expect(callsTo(fetchMock, 'POST', '/api/users/merchant-requests/id-1/accept')).toHaveLength(1);
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('garde la fenêtre ouverte avec un message quand le service est indisponible', async () => {
        stubApi({
            [DETAIL_URL]: answer(200, aRequest(1)),
            [ACCEPT_URL]: answer(500, {}),
        });
        renderAt('/association/merchant-requests/id-1');
        fireEvent.click(await screen.findByRole('button', { name: 'Accepter' }));
        const dialog = screen.getByRole('dialog');

        fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmer l’acceptation' }));

        expect((await within(dialog).findByRole('alert')).textContent)
            .toBe('Le service est indisponible. Veuillez réessayer.');
        expect(within(dialog).getByRole('button', { name: 'Confirmer l’acceptation' }).disabled).toBe(false);
    });
});

describe('refuser une demande', () => {
    const DETAIL_URL = 'GET /api/users/merchant-requests/id-1';
    const REJECT_URL = 'POST /api/users/merchant-requests/id-1/reject';

    async function openRejectDialog() {
        const opener = await screen.findByRole('button', { name: 'Refuser' });
        fireEvent.click(opener);
        return { opener, dialog: screen.getByRole('dialog', { name: 'Refuser la demande' }) };
    }

    it('place le focus sur le motif, exige un motif et le relie à l’erreur', async () => {
        const fetchMock = stubApi({ [DETAIL_URL]: answer(200, aRequest(1)) });
        const { container } = renderAt('/association/merchant-requests/id-1');
        const { dialog } = await openRejectDialog();
        const field = within(dialog).getByLabelText('Motif du refus');

        expect(document.activeElement).toBe(field);
        expect(field.getAttribute('maxlength')).toBe('255');
        expect(within(dialog).getByText('0/255 caractères')).toBeDefined();
        expect(field.getAttribute('aria-describedby')).toContain(within(dialog).getByText('0/255 caractères').id);

        fireEvent.change(field, { target: { value: '    ' } });
        fireEvent.submit(field.closest('form'));

        const alert = within(dialog).getByRole('alert');
        expect(alert.textContent).toBe('Le motif du refus est obligatoire.');
        expect(field.getAttribute('aria-describedby')).toContain(alert.id);
        expect(field.getAttribute('aria-invalid')).toBe('true');
        expect(document.activeElement).toBe(field);
        expect(callsTo(fetchMock, 'POST', '/api/users/merchant-requests/id-1/reject')).toHaveLength(0);
        expect((await auditAccessibility(container)).violations).toEqual([]);
    });

    it('compte les caractères saisis', async () => {
        stubApi({ [DETAIL_URL]: answer(200, aRequest(1)) });
        renderAt('/association/merchant-requests/id-1');
        const { dialog } = await openRejectDialog();

        fireEvent.change(within(dialog).getByLabelText('Motif du refus'), { target: { value: 'Adresse invalide' } });

        expect(within(dialog).getByText('16/255 caractères')).toBeDefined();
    });

    it('transmet le motif nettoyé au service puis revient à la liste', async () => {
        const fetchMock = stubApi({
            [DETAIL_URL]: answer(200, aRequest(1)),
            [REJECT_URL]: answer(200, aRequest(1, { status: 'REFUSED' })),
            [`GET ${LIST_URL}`]: answer(200, aPage([])),
        });
        renderAt('/association/merchant-requests/id-1');
        const { dialog } = await openRejectDialog();

        fireEvent.change(within(dialog).getByLabelText('Motif du refus'), {
            target: { value: '  Adresse non vérifiable.  ' },
        });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmer le refus' }));

        expect((await screen.findByText('La demande a été refusée.')).getAttribute('role')).toBe('status');
        expect(await screen.findByText('Aucune demande en attente.')).toBeDefined();
        const [, options] = callsTo(fetchMock, 'POST', '/api/users/merchant-requests/id-1/reject')[0];
        expect(JSON.parse(options.body)).toEqual({ refusalReason: 'Adresse non vérifiable.' });
        expect(options.headers.get('Authorization')).toMatch(/^Bearer /);
    });

    it('referme la fenêtre avec Annuler et rend le focus au bouton Refuser', async () => {
        stubApi({ [DETAIL_URL]: answer(200, aRequest(1)) });
        renderAt('/association/merchant-requests/id-1');
        const { opener, dialog } = await openRejectDialog();

        fireEvent.click(within(dialog).getByRole('button', { name: 'Annuler' }));

        expect(screen.queryByRole('dialog')).toBeNull();
        expect(document.activeElement).toBe(opener);
    });

    it('rend le focus au bouton quand le navigateur ferme la fenêtre (Échap) et vide le motif', async () => {
        stubApi({ [DETAIL_URL]: answer(200, aRequest(1)) });
        renderAt('/association/merchant-requests/id-1');
        const { opener, dialog } = await openRejectDialog();
        fireEvent.change(within(dialog).getByLabelText('Motif du refus'), { target: { value: 'Brouillon' } });

        // Escape makes the browser close the dialog: it fires "close" like close() does
        act(() => dialog.close());

        expect(screen.queryByRole('dialog')).toBeNull();
        expect(document.activeElement).toBe(opener);
        fireEvent.click(opener);
        expect(within(screen.getByRole('dialog')).getByLabelText('Motif du refus').value).toBe('');
    });

    it('explique un motif refusé par le service (400) sans fermer la fenêtre', async () => {
        stubApi({
            [DETAIL_URL]: answer(200, aRequest(1)),
            [REJECT_URL]: answer(400, {}),
        });
        renderAt('/association/merchant-requests/id-1');
        const { dialog } = await openRejectDialog();

        fireEvent.change(within(dialog).getByLabelText('Motif du refus'), { target: { value: 'Motif' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmer le refus' }));

        expect((await within(dialog).findByRole('alert')).textContent).toBe('Le motif du refus est invalide.');
        expect(screen.getByRole('dialog')).toBeDefined();
        expect(within(dialog).getByLabelText('Motif du refus').value).toBe('Motif');
    });

    it('explique le 409 sur la liste quand un autre agent a déjà refusé la demande', async () => {
        stubApi({
            [DETAIL_URL]: answer(200, aRequest(1)),
            [REJECT_URL]: answer(409, {}),
            [`GET ${LIST_URL}`]: answer(200, aPage([aRequest(2)])),
        });
        renderAt('/association/merchant-requests/id-1');
        const { dialog } = await openRejectDialog();

        fireEvent.change(within(dialog).getByLabelText('Motif du refus'), { target: { value: 'Motif' } });
        fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmer le refus' }));

        expect(await screen.findByRole('link', { name: 'Maison 1' }).catch(() => null) ?? await screen.findByRole('link', { name: 'Maison 2' })).toBeDefined();
        expect(screen.getByRole('alert').textContent)
            .toBe('Cette demande a déjà été traitée par un autre agent');
    });
});