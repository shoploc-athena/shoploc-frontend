import { useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector, useStore } from 'react-redux';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { createApiClient } from '../../app/apiClient';
import { signedIn } from './authSlice';

export default function LoginPage() {
    const [error, setError] = useState(null);
    const [pending, setPending] = useState(false);
    const submitting = useRef(false);
    const store = useStore();
    const api = useMemo(() => createApiClient(store), [store]);
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const location = useLocation();
    const message = useSelector((state) => state.auth.message);

    async function submit(event) {
        event.preventDefault();
        if (submitting.current) return;
        submitting.current = true;
        setPending(true);
        setError(null);
        const form = event.currentTarget;
        const fields = new FormData(form);
        try {
            const response = await api('/api/users/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    email: fields.get('email'),
                    password: fields.get('password'),
                }),
            }, { anonymous: true });
            if (!response.ok) {
                if (response.status === 401) {
                    throw new Error('Adresse courriel ou mot de passe incorrect.');
                }
                if (response.status === 403) {
                    let details;
                    try {
                        details = await response.json();
                    } catch {
                        throw new Error('Votre compte n’est pas encore autorisé à se connecter ou a été désactivé.');
                    }
                    if (details.merchantRequestStatus === 'REFUSED'
                        && typeof details.refusalReason === 'string'
                        && details.refusalReason.length > 0) {
                        throw new Error(`Votre demande a été refusée. Motif : ${details.refusalReason}`);
                    }
                    throw new Error('Votre compte n’est pas encore autorisé à se connecter ou a été désactivé.');
                }
                throw new Error('La connexion est indisponible. Veuillez réessayer.');
            }
            const result = await response.json();
            const action = signedIn(result.accessToken);
            dispatch(action);
            form.reset();
            const { role, permissions } = action.payload;
            const home = role === 'MERCHANT' ? '/merchant'
                : role === 'ASSOCIATION' && permissions.includes('VALIDATE_MERCHANTS')
                    ? '/association' : '/';
            const from = location.state?.from;
            const allowed = typeof from === 'string'
                && ((role === 'MERCHANT' && /^\/merchant(?:\/|\?|$)/.test(from))
                    || (home === '/association' && /^\/association(?:\/|\?|$)/.test(from)));
            navigate(allowed ? from : home, { replace: true });
        } catch (failure) {
            setError(failure instanceof TypeError
                ? 'Impossible de joindre le service de connexion. Veuillez réessayer.'
                : failure.message);
        } finally {
            submitting.current = false;
            setPending(false);
        }
    }

    return (
        <>
            <h1>Se connecter</h1>
            {(message || location.state?.message) && (
                <p role="status">{message || location.state.message}</p>
            )}
            {error && <p role="alert">{error}</p>}
            <form onSubmit={submit} aria-busy={pending}>
                <div>
                    <label htmlFor="login-email">Adresse courriel</label>
                    <input id="login-email" name="email" type="email" autoComplete="username" required />
                </div>
                <div>
                    <label htmlFor="login-password">Mot de passe</label>
                    <input id="login-password" name="password" type="password"
                        autoComplete="current-password" required />
                </div>
                <button type="submit" disabled={pending}>
                    {pending ? 'Connexion en cours…' : 'Se connecter'}
                </button>
            </form>
            <p><Link to="/register/merchant">Inscrire mon commerce</Link></p>
        </>
    );
}
