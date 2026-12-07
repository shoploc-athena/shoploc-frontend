import { describe, it, expect, vi } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import reducer, { fetchProducts } from './productsSlice';

const products = [{ id: 'a1', name: 'Pain', priceCents: 120, inStock: true, images: [] }];

function storeAnswering(body) {
    const api = vi.fn().mockResolvedValue({ ok: true, json: async () => body });
    const store = configureStore({
        reducer: { products: reducer },
        middleware: (getDefaultMiddleware) => getDefaultMiddleware({ thunk: { extraArgument: { api } } }),
    });
    return { store, api };
}

describe('productsSlice', () => {
    it('passe en chargement quand la requête démarre', () => {
        const state = reducer(undefined, fetchProducts.pending('request'));
        expect(state.status).toBe('loading');
    });

    it('stocke les produits quand la requête réussit', () => {
        const state = reducer(undefined, fetchProducts.fulfilled(products, 'request'));
        expect(state.items).toEqual(products);
        expect(state.status).toBe('succeeded');
    });

    it('signale le rejet et conserve les produits déjà chargés', () => {
        const previous = reducer(undefined, fetchProducts.fulfilled(products, 'first'));
        const state = reducer(previous, fetchProducts.rejected(new Error('Connexion interrompue'), 'second'));
        expect(state).toEqual({ status: 'failed', items: products, error: 'Connexion interrompue' });
    });

    it('lit les produits dans le content de la Page Spring renvoyée par store-service', async () => {
        const { store, api } = storeAnswering({ content: products, totalPages: 1, totalElements: 1, number: 0, size: 20 });

        await store.dispatch(fetchProducts());

        expect(api).toHaveBeenCalledWith('/api/products');
        expect(store.getState().products).toEqual({ status: 'succeeded', items: products, error: null });
    });

    it('accepte aussi un simple tableau de produits', async () => {
        const { store } = storeAnswering(products);

        await store.dispatch(fetchProducts());

        expect(store.getState().products.items).toEqual(products);
    });

    it.each([[{ unexpected: true }], [null], [{ content: 'pas une liste' }]])(
        'refuse un corps de réponse inattendu (%#)',
        async (body) => {
            const { store } = storeAnswering(body);

            await store.dispatch(fetchProducts());

            expect(store.getState().products).toMatchObject({ status: 'failed', error: 'Format du catalogue inattendu' });
        },
    );
});
