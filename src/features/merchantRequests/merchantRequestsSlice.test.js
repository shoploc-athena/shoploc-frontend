import { configureStore } from '@reduxjs/toolkit';
import { describe, expect, it, vi } from 'vitest';
import reducer, {
    acceptMerchantRequest, fetchMerchantRequest, fetchMerchantRequests, fetchPendingCount, filterChanged,
    MESSAGES, pageChanged, rejectMerchantRequest,
} from './merchantRequestsSlice';

function json(status, body) {
    return { ok: status < 400, status, json: async () => body };
}

function makeStore(api) {
    return configureStore({
        reducer: { merchantRequests: reducer },
        middleware: (getDefaultMiddleware) => getDefaultMiddleware({ thunk: { extraArgument: { api } } }),
    });
}

const PAGE = { content: [{ id: 'a' }], page: { totalPages: 3, totalElements: 41 } };

describe('liste des demandes', () => {
    it('lit le contenu et la pagination renvoyés par le service', async () => {
        const api = vi.fn().mockResolvedValue(json(200, PAGE));
        const store = makeStore(api);

        await store.dispatch(fetchMerchantRequests({ status: 'PENDING', page: 0 }));

        expect(api).toHaveBeenCalledWith('/api/users/merchant-requests?status=PENDING&page=0&size=20');
        expect(store.getState().merchantRequests.list).toMatchObject({
            status: 'success', items: [{ id: 'a' }], totalPages: 3, totalElements: 41,
        });
    });

    it('lit totalPages et totalElements à la racine de la Page Spring renvoyée par user-service', async () => {
        const body = { content: [{ id: 'a' }], totalPages: 3, totalElements: 41, number: 0, size: 20 };
        const store = makeStore(vi.fn().mockResolvedValue(json(200, body)));

        await store.dispatch(fetchMerchantRequests({ status: 'PENDING', page: 0 }));

        expect(store.getState().merchantRequests.list).toMatchObject({
            status: 'success', items: [{ id: 'a' }], totalPages: 3, totalElements: 41,
        });
    });

    it.each([
        ['une réponse d’erreur', () => json(500, {})],
        ['un corps inattendu', () => json(200, { unexpected: true })],
    ])('signale une erreur pour %s', async (_label, answer) => {
        const store = makeStore(vi.fn().mockResolvedValue(answer()));

        await store.dispatch(fetchMerchantRequests({ status: 'PENDING', page: 0 }));

        expect(store.getState().merchantRequests.list).toMatchObject({
            status: 'error', error: MESSAGES.unavailable,
        });
    });

    it('signale une erreur quand le réseau est coupé', async () => {
        const store = makeStore(vi.fn().mockRejectedValue(new TypeError('offline')));

        await store.dispatch(fetchMerchantRequests({ status: 'PENDING', page: 0 }));

        expect(store.getState().merchantRequests.list.error).toBe(MESSAGES.unavailable);
    });

    it('ignore la réponse tardive d’une requête plus ancienne', async () => {
        const answers = {};
        const api = vi.fn((url) => new Promise((resolve) => {
            answers[new URL(url, 'http://x').searchParams.get('status')] = resolve;
        }));
        const store = makeStore(api);

        const pending = store.dispatch(fetchMerchantRequests({ status: 'PENDING', page: 0 }));
        const refused = store.dispatch(fetchMerchantRequests({ status: 'REFUSED', page: 0 }));
        answers.REFUSED(json(200, { content: [{ id: 'refused' }], page: { totalPages: 1 } }));
        await refused;
        answers.PENDING(json(200, { content: [{ id: 'pending' }], page: { totalPages: 1 } }));
        await pending;

        expect(store.getState().merchantRequests.list.items).toEqual([{ id: 'refused' }]);
    });

    it('revient à la première page quand le filtre change', () => {
        const store = makeStore(vi.fn());
        store.dispatch(pageChanged(2));

        store.dispatch(filterChanged('REFUSED'));

        expect(store.getState().merchantRequests.list).toMatchObject({ filter: 'REFUSED', page: 0 });
    });
});

describe('détail d’une demande', () => {
    it('encode l’identifiant dans l’URL', async () => {
        const api = vi.fn().mockResolvedValue(json(200, { id: 'a/b' }));
        const store = makeStore(api);

        await store.dispatch(fetchMerchantRequest('a/b'));

        expect(api).toHaveBeenCalledWith('/api/users/merchant-requests/a%2Fb');
        expect(store.getState().merchantRequests.detail.request).toEqual({ id: 'a/b' });
    });

    it('explique qu’une demande est introuvable', async () => {
        const store = makeStore(vi.fn().mockResolvedValue(json(404, {})));

        await store.dispatch(fetchMerchantRequest('missing'));

        expect(store.getState().merchantRequests.detail).toMatchObject({
            status: 'error', error: MESSAGES.notFound,
        });
    });
});

describe('décisions', () => {
    it('envoie l’acceptation puis garde un message de réussite', async () => {
        const api = vi.fn().mockResolvedValue(json(200, {}));
        const store = makeStore(api);

        await store.dispatch(acceptMerchantRequest('a'));

        expect(api.mock.calls[0][0]).toBe('/api/users/merchant-requests/a/accept');
        expect(api.mock.calls[0][1].method).toBe('POST');
        expect(store.getState().merchantRequests.notice).toEqual({ kind: 'success', text: MESSAGES.accepted });
    });

    it('envoie le motif du refus dans le corps', async () => {
        const api = vi.fn().mockResolvedValue(json(200, {}));
        const store = makeStore(api);

        await store.dispatch(rejectMerchantRequest({ id: 'a', refusalReason: 'Adresse invalide' }));

        expect(api.mock.calls[0][0]).toBe('/api/users/merchant-requests/a/reject');
        expect(JSON.parse(api.mock.calls[0][1].body)).toEqual({ refusalReason: 'Adresse invalide' });
        expect(store.getState().merchantRequests.notice).toEqual({ kind: 'success', text: MESSAGES.refused });
    });

    it.each([
        [409, 'conflict'],
        [404, 'notFound'],
        [403, 'forbidden'],
        [400, 'invalid'],
        [500, 'unavailable'],
    ])('classe la réponse %i comme « %s »', async (status, kind) => {
        const store = makeStore(vi.fn().mockResolvedValue(json(status, {})));

        await store.dispatch(acceptMerchantRequest('a'));

        expect(store.getState().merchantRequests.decision).toMatchObject({ status: 'idle', error: { kind } });
    });

    it('prépare un message pour la liste quand la demande a déjà été traitée (409)', async () => {
        const store = makeStore(vi.fn().mockResolvedValue(json(409, {})));

        await store.dispatch(rejectMerchantRequest({ id: 'a', refusalReason: 'x' }));

        expect(store.getState().merchantRequests.notice).toEqual({ kind: 'conflict', text: MESSAGES.conflict });
    });

    it('traite une panne réseau comme un service indisponible', async () => {
        const store = makeStore(vi.fn().mockRejectedValue(new TypeError('offline')));

        await store.dispatch(acceptMerchantRequest('a'));

        expect(store.getState().merchantRequests.decision.error.kind).toBe('unavailable');
    });
});

describe('compteur des demandes en attente', () => {
    it('demande une seule demande en attente et garde le total', async () => {
        const api = vi.fn().mockResolvedValue(json(200, PAGE));
        const store = makeStore(api);

        await store.dispatch(fetchPendingCount());

        expect(api).toHaveBeenCalledWith('/api/users/merchant-requests?status=PENDING&page=0&size=1');
        expect(store.getState().merchantRequests.pending).toMatchObject({ status: 'success', count: 41 });
    });

    it('lit le total à la racine de la Page Spring renvoyée par user-service', async () => {
        const body = { content: [{ id: 'a' }], totalPages: 7, totalElements: 7, number: 0, size: 1 };
        const store = makeStore(vi.fn().mockResolvedValue(json(200, body)));

        await store.dispatch(fetchPendingCount());

        expect(store.getState().merchantRequests.pending).toMatchObject({ status: 'success', count: 7 });
    });

    it.each([
        ['une réponse d’erreur', () => Promise.resolve(json(500, {}))],
        ['un réseau coupé', () => Promise.reject(new TypeError('offline'))],
    ])('signale une erreur pour %s', async (_label, answer) => {
        const store = makeStore(vi.fn().mockImplementation(answer));

        await store.dispatch(fetchPendingCount());

        expect(store.getState().merchantRequests.pending).toMatchObject({
            status: 'error', error: MESSAGES.unavailable,
        });
    });
});