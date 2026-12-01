import { configureStore } from '@reduxjs/toolkit';
import productsReducer from '../features/products/productsSlice';
import authReducer from '../features/auth/authSlice';
import { createApiClient } from './apiClient';

export function createAppStore() {
    let appStore;
    const api = createApiClient({
        getState: () => appStore.getState(),
        dispatch: (action) => appStore.dispatch(action),
    });
    appStore = configureStore({
        reducer: {
            products: productsReducer,
            auth: authReducer,
        },
        devTools: false,
        middleware: (getDefaultMiddleware) => getDefaultMiddleware({
            thunk: { extraArgument: { api } },
        }),
    });
    return appStore;
}

export const store = createAppStore();