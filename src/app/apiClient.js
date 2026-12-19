import { passwordChangeDemanded, sessionExpired, SESSION_EXPIRED } from '../features/auth/authSlice';

export const PASSWORD_CHANGE_REQUIRED = 'PASSWORD_CHANGE_REQUIRED';

// Reads the problem code without consuming the body the caller will read
async function problemCode(response) {
    try {
        if (!response.headers.get('Content-Type')?.includes('json')) return null;
        return (await response.clone().json())?.code ?? null;
    } catch {
        return null;
    }
}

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
        if (response.status === 403 && !anonymous && token
            && store.getState().auth.token === token
            && await problemCode(response) === PASSWORD_CHANGE_REQUIRED) {
            store.dispatch(passwordChangeDemanded());
        }
        return response;
    };
}
