import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Navigate, useNavigate } from 'react-router-dom';
import { signedIn } from './authSlice';
import { HOMES } from './homes';
import './AuthForm.css';

// Same limits as user-service (ChangePasswordRequest): 12 to 72 characters, at most 72 UTF-8 bytes (bcrypt)
const MIN_LENGTH = 12;
const MAX_LENGTH = 72;
const UNAVAILABLE = 'Le changement de mot de passe est indisponible. Veuillez réessayer.';
const NETWORK_ERROR = 'Le service est injoignable. Vérifiez votre connexion puis réessayez.';
const PASSWORD_CHANGED = 'Mot de passe modifié';
const LENGTH_RULE = `Le nouveau mot de passe doit contenir entre ${MIN_LENGTH} et ${MAX_LENGTH} caractères.`;

const SERVICE_ERRORS = {
    INVALID_CURRENT_PASSWORD: { field: 'current', message: 'Le mot de passe actuel est incorrect.' },
    PASSWORD_UNCHANGED: { field: 'new', message: 'Le nouveau mot de passe doit être différent de l’actuel.' },
    VALIDATION_ERROR: { field: 'new', message: LENGTH_RULE },
    ACCOUNT_DISABLED: { field: null, message: 'Votre compte est désactivé.' },
    ACCOUNT_PENDING: { field: null, message: 'Votre compte n’est pas encore activé.' },
    CONCURRENT_UPDATE: { field: null, message: 'Le compte a été modifié entre-temps. Veuillez réessayer.' },
};

function checkFields(current, next, confirmation) {
    if (next.length < MIN_LENGTH || next.length > MAX_LENGTH
        || new TextEncoder().encode(next).length > MAX_LENGTH) {
        return { field: 'new', message: LENGTH_RULE };
    }
    if (next === current) {
        return SERVICE_ERRORS.PASSWORD_UNCHANGED;
    }
    if (next !== confirmation) {
        return { field: 'confirmation', message: 'La confirmation ne correspond pas au nouveau mot de passe.' };
    }
    return null;
}

async function serviceError(response) {
    try {
        const details = await response.json();
        return SERVICE_ERRORS[details?.code] ?? { field: null, message: UNAVAILABLE };
    } catch {
        return { field: null, message: UNAVAILABLE };
    }
}

export default function ChangePasswordPage() {
    const [error, setError] = useState(null);
    const [pending, setPending] = useState(false);
    const [showNew, setShowNew] = useState(false);
    const submitting = useRef(false);
    // Request kept only after a network failure, for « Réessayer »; cleared on any answer
    const failedRequest = useRef(null);
    const errorRef = useRef(null);
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const { token, passwordChangeRequired } = useSelector((state) => state.auth);

    useEffect(() => {
        if (error) errorRef.current?.focus();
    }, [error]);

    useEffect(() => () => {
        failedRequest.current = null;
    }, []);

    if (!token) {
        return <Navigate to="/login" replace state={{ from: '/change-password' }} />;
    }

    async function submit(event) {
        event.preventDefault();
        if (submitting.current) return;
        const form = event.currentTarget;
        const fields = new FormData(form);
        const current = fields.get('currentPassword');
        const next = fields.get('newPassword');
        const invalid = checkFields(current, next, fields.get('confirmation'));
        if (invalid) {
            setError(invalid);
            return;
        }
        const body = JSON.stringify({ currentPassword: current, newPassword: next });
        form.reset();
        setShowNew(false);
        await send(body);
    }

    async function send(body) {
        if (submitting.current) return;
        submitting.current = true;
        failedRequest.current = null;
        setPending(true);
        setError(null);
        try {
            const response = await dispatch((_dispatch, _getState, { api }) => api('/api/users/me/password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body,
            }));
            if (response.status === 401) {
                // The API client already ended the session; SessionManager returns to the login page
                return;
            }
            if (!response.ok) {
                setError(await serviceError(response));
                return;
            }
            // The old token keeps its restriction until it expires: switch to the new one
            const result = await response.json();
            const action = signedIn(result.accessToken, {
                passwordChangeRequired: result.passwordChangeRequired,
            });
            dispatch(action);
            if (!action.payload.passwordChangeRequired) {
                navigate(HOMES[action.payload.role] ?? '/', {
                    replace: true, state: { notice: PASSWORD_CHANGED },
                });
            }
        } catch (failure) {
            if (failure instanceof TypeError) {
                // fetch rejects with a TypeError when the service cannot be reached
                failedRequest.current = body;
                setError({ field: null, message: NETWORK_ERROR, retry: true });
            } else {
                setError({ field: null, message: UNAVAILABLE });
            }
        } finally {
            submitting.current = false;
            setPending(false);
        }
    }

    function describedBy(field) {
        const ids = ['password-rule'];
        if (error && (error.field === field || error.field === null)) ids.push('password-error');
        return ids.join(' ');
    }

    return (
        <section className="auth-card change-password-page" aria-labelledby="change-password-title">
            <h1 id="change-password-title">Changer le mot de passe</h1>
            {passwordChangeRequired && (
                <p id="change-password-reason">
                    Vous devez choisir un nouveau mot de passe avant d’utiliser l’application.
                </p>
            )}
            <p id="password-rule">{LENGTH_RULE}</p>
            <p role="status">{pending ? 'Changement en cours…' : null}</p>
            {error && (
                <div role="alert" className="password-error">
                    <p id="password-error" tabIndex={-1} ref={errorRef}>{error.message}</p>
                    {error.retry && (
                        <button type="button" onClick={() => send(failedRequest.current)}>Réessayer</button>
                    )}
                </div>
            )}
            <form onSubmit={submit} aria-busy={pending} aria-label="Changement de mot de passe">
                <div>
                    <label htmlFor="current-password">Mot de passe actuel</label>
                    <input id="current-password" name="currentPassword" type="password"
                           autoComplete="current-password" aria-describedby={describedBy('current')}
                           aria-invalid={error?.field === 'current' || undefined}
                           readOnly={pending} required />
                </div>
                <div>
                    <label htmlFor="new-password">Nouveau mot de passe</label>
                    <div className="password-field">
                        <input id="new-password" name="newPassword" type={showNew ? 'text' : 'password'}
                               autoComplete="new-password" aria-describedby={describedBy('new')}
                               aria-invalid={error?.field === 'new' || undefined}
                               readOnly={pending} required />
                        <button type="button" className="password-toggle" aria-controls="new-password"
                                aria-label={`${showNew ? 'Masquer' : 'Afficher'} le nouveau mot de passe`}
                                onClick={() => setShowNew((value) => !value)}>
                            {showNew ? 'Masquer' : 'Afficher'}
                        </button>
                    </div>
                </div>
                <div>
                    <label htmlFor="confirm-password">Confirmer le nouveau mot de passe</label>
                    <input id="confirm-password" name="confirmation" type="password"
                           autoComplete="new-password" aria-describedby={describedBy('confirmation')}
                           aria-invalid={error?.field === 'confirmation' || undefined}
                           readOnly={pending} required />
                </div>
                <button type="submit" disabled={pending}>
                    Changer le mot de passe
                </button>
            </form>
        </section>
    );
}
