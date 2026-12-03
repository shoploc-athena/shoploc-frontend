import { configureStore } from '@reduxjs/toolkit';
import productsReducer from '../features/products/productsSlice';
import authReducer from '../features/auth/authSlice';
import { createApiClient } from './apiClient';
import merchantRequestsReducer from '../features/merchantRequests/merchantRequestsSlice';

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
            merchantRequests: merchantRequestsReducer,
        },
        devTools: false,
        middleware: (getDefaultMiddleware) => getDefaultMiddleware({
            thunk: { extraArgument: { api } },
        }),
    });
    return appStore;
}

export const store = createAppStore();