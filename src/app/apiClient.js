import { sessionExpired, SESSION_EXPIRED } from '../features/auth/authSlice';

export function createApiClient(store) {
    return async function apiRequest(path, options = {}, { anonymous = false } = {}) {
        if (typeof path !== 'string' || !path.startsWith('/api/')) {
            throw new Error('Les appels API doivent utiliser un chemin local /api/.');
        }
        const session = store.getState().auth;
        const token = anonymous ? null : session.token;
        if (token && session.expiresAt <= Date.now()) {
            store.dispatch(sessionExpired());
            throw new Error(SESSION_EXPIRED);
        }

        const headers = new Headers(options.headers);
        headers.delete('Authorization');
        if (token) {
            headers.set('Authorization', `Bearer ${token}`);
        }
        const response = await fetch(path, {
            ...options,
            headers,
            credentials: 'omit',
            cache: 'no-store',
            redirect: 'error',
        });
        if (response.status === 401 && !anonymous
            && store.getState().auth.token === token) {
            store.dispatch(sessionExpired());
        }
        return response;
    };
}
