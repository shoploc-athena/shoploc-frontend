import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { signedIn } from './authSlice';
import { HOMES } from './homes';
import './AuthForm.css';

const UNAVAILABLE = 'La connexion est indisponible. Veuillez réessayer.';
const TOO_MANY_ATTEMPTS = 'Trop de tentatives de connexion. Veuillez réessayer dans une minute.';

function accountError(details) {
    if (details?.code === 'ACCOUNT_DISABLED') {
        return 'Votre compte est désactivé.';
    }
    if (details?.code === 'ACCOUNT_PENDING') {
        if (details.merchantRequestStatus === 'PENDING') {
            return "Votre demande est en cours de validation par l'association des commerçants.";
        }
        if (details.merchantRequestStatus === 'REFUSED') {
            return typeof details.refusalReason === 'string' && details.refusalReason.trim()
                ? `Votre demande a été refusée. Motif : ${details.refusalReason}`
                : 'Votre demande a été refusée. Le service n’a pas fourni de motif.';
        }
    }
    return UNAVAILABLE;
}

export default function LoginPage() {
    const [error, setError] = useState(null);
    const [invalidCredentials, setInvalidCredentials] = useState(false);
    const [pending, setPending] = useState(false);
    const submitting = useRef(false);
    const errorRef = useRef(null);
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const location = useLocation();
    const message = useSelector((state) => state.auth.message);

    useEffect(() => {
        if (error) errorRef.current?.focus();
    }, [error]);

    async function submit(event) {
        event.preventDefault();
        if (submitting.current) return;
        submitting.current = true;
        setPending(true);
        setError(null);
        setInvalidCredentials(false);
        const form = event.currentTarget;
        const fields = new FormData(form);
        const body = JSON.stringify({
            email: fields.get('email'),
            password: fields.get('password'),
        });
        form.elements.namedItem('password').value = '';
        try {
            const response = await dispatch((_dispatch, _getState, { api }) => api('/api/users/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body,
            }, { anonymous: true }));
            if (!response.ok) {
                if (response.status === 401) {
                    setInvalidCredentials(true);
                    setError('Adresse e-mail ou mot de passe incorrect');
                    return;
                }
                if (response.status === 403) {
                    setError(accountError(await response.json()));
                    return;
                }
                if (response.status === 429) {
                    setError(TOO_MANY_ATTEMPTS);
                    return;
                }
                setError(UNAVAILABLE);
                return;
            }
            const result = await response.json();
            const action = signedIn(result.accessToken, {
                passwordChangeRequired: result.passwordChangeRequired,
            });
            dispatch(action);
            form.reset();
            if (action.payload.passwordChangeRequired) {
                navigate('/change-password', { replace: true });
                return;
            }
            const home = HOMES[action.payload.role] ?? '/';
            const from = location.state?.from;
            const allowed = typeof from === 'string' && home !== '/'
                && new RegExp(`^${home}(?:/|\\?|$)`).test(from);
            navigate(allowed ? from : home, { replace: true });
        } catch {
            setError(UNAVAILABLE);
        } finally {
            submitting.current = false;
            setPending(false);
        }
    }

    return (
        <section className="auth-card login-page" aria-labelledby="login-title">
            <h1 id="login-title">Se connecter</h1>
            <p id="login-help">Renseignez votre adresse e-mail et votre mot de passe.</p>
            <p role="status">{pending ? 'Connexion en cours…' : message}</p>
            {error && <p id="login-error" role="alert" tabIndex={-1} ref={errorRef}>{error}</p>}
            <form onSubmit={submit} aria-busy={pending} aria-label="Connexion">
                <div>
                    <label htmlFor="login-email">Adresse e-mail</label>
                    <input id="login-email" name="email" type="email" autoComplete="username"
                           aria-describedby={error ? 'login-help login-error' : 'login-help'}
                           aria-invalid={invalidCredentials || undefined} readOnly={pending} required />
                </div>
                <div>
                    <label htmlFor="login-password">Mot de passe</label>
                    <input id="login-password" name="password" type="password"
                           autoComplete="current-password"
                           aria-describedby={error ? 'login-help login-error' : 'login-help'}
                           aria-invalid={invalidCredentials || undefined} readOnly={pending} required />
                </div>
                <button type="submit" disabled={pending}>
                    Se connecter
                </button>
            </form>
            <p><Link to="/register/merchant">Inscrire mon commerce</Link></p>
        </section>
    );
}