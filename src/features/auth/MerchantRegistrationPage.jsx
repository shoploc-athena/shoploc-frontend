import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from 'react-redux';
import { Link } from 'react-router-dom';
import { createApiClient } from '../../app/apiClient';
import './AuthForm.css';

const FIELDS = [
    { name: 'firstName', label: 'Prénom', autoComplete: 'given-name', maxLength: 100 },
    { name: 'lastName', label: 'Nom', autoComplete: 'family-name', maxLength: 100 },
    { name: 'email', label: 'Adresse e-mail', autoComplete: 'email', type: 'email', maxLength: 255 },
    { name: 'password', label: 'Mot de passe', autoComplete: 'new-password', maxLength: 72 },
    { name: 'storeName', label: 'Nom du commerce', autoComplete: 'organization', maxLength: 150 },
    { name: 'storeAddress', label: 'Adresse du commerce', autoComplete: 'street-address', maxLength: 255 },
];

const FIELD_MESSAGES = {
    firstName: 'Renseignez un prénom de 100 caractères maximum.',
    lastName: 'Renseignez un nom de 100 caractères maximum.',
    email: 'Renseignez une adresse e-mail valide de 255 caractères maximum.',
    password: 'Renseignez un mot de passe de 12 à 72 caractères, sans dépasser 72 octets UTF-8.',
    storeName: 'Renseignez un nom de commerce de 150 caractères maximum.',
    storeAddress: 'Renseignez une adresse de commerce de 255 caractères maximum.',
};

const CONFIRMATION = "Votre demande a été envoyée. L'association des commerçants doit la valider avant l'activation de votre compte.";

function validate(form, values) {
    const errors = {};
    for (const field of FIELDS) {
        const value = values[field.name];
        if (!value.trim() || value.length > field.maxLength) {
            errors[field.name] = FIELD_MESSAGES[field.name];
        }
    }
    if (form.elements.namedItem('email').validity.typeMismatch) {
        errors.email = FIELD_MESSAGES.email;
    }
    if (values.password.length < 12 || new TextEncoder().encode(values.password).length > 72) {
        errors.password = FIELD_MESSAGES.password;
    }
    return errors;
}

export default function MerchantRegistrationPage() {
    const store = useStore();
    const api = useMemo(() => createApiClient(store), [store]);
    const [pending, setPending] = useState(false);
    const [success, setSuccess] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [feedback, setFeedback] = useState(null);
    const submitting = useRef(false);
    const alertRef = useRef(null);
    const confirmationRef = useRef(null);

    useEffect(() => {
        if (success) confirmationRef.current?.focus();
        else if (feedback) alertRef.current?.focus();
    }, [feedback, success]);

    async function submit(event) {
        event.preventDefault();
        if (submitting.current) return;
        const form = event.currentTarget;
        const values = Object.fromEntries(new FormData(form));
        const errors = validate(form, values);
        if (Object.keys(errors).length) {
            setFeedback({ message: 'Vérifiez les champs signalés.', fields: errors });
            return;
        }

        submitting.current = true;
        setPending(true);
        setFeedback(null);
        setShowPassword(false);
        const body = JSON.stringify(values);
        form.elements.namedItem('password').value = '';
        try {
            const response = await api('/api/users/merchants', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body,
            }, { anonymous: true });

            if (response.status === 201) {
                setSuccess(true);
            } else if (response.status === 409) {
                setFeedback({
                    message: 'Cette adresse e-mail est déjà utilisée',
                    fields: { email: 'Cette adresse e-mail est déjà utilisée' },
                });
            } else if (response.status === 400) {
                const problem = await response.json();
                const serverErrors = Array.isArray(problem?.errors) ? problem.errors : [];
                const fields = Object.fromEntries(FIELDS
                    .filter((field) => serverErrors.some((error) => error?.field === field.name))
                    .map((field) => [field.name, FIELD_MESSAGES[field.name]]));
                setFeedback({
                    message: 'Le serveur a refusé les informations. Vérifiez les champs du formulaire.',
                    fields,
                });
            } else {
                setFeedback({
                    message: 'Le service d’inscription est indisponible. Veuillez réessayer.',
                    fields: {},
                    retry: true,
                });
            }
        } catch (failure) {
            setFeedback({
                message: failure instanceof TypeError
                    ? 'Impossible de joindre le service d’inscription. Veuillez réessayer.'
                    : failure instanceof SyntaxError
                        ? 'La réponse du service d’inscription est invalide. Veuillez réessayer.'
                        : 'L’inscription a échoué. Veuillez réessayer.',
                fields: {},
                retry: true,
            });
        } finally {
            submitting.current = false;
            setPending(false);
        }
    }

    if (success) {
        return (
            <section className="auth-card registration-card" aria-labelledby="registration-confirmation-title">
                <h1 id="registration-confirmation-title" ref={confirmationRef} tabIndex={-1}>Demande d’inscription envoyée</h1>
                <p role="status">{CONFIRMATION}</p>
                <p><Link to="/login">Retour à la connexion</Link></p>
            </section>
        );
    }

    return (
        <section className="auth-card registration-card" aria-labelledby="registration-title">
            <h1 id="registration-title">Inscrire mon commerce</h1>
            <p>L’association des commerçants doit valider votre demande avant l’activation du compte.</p>
            <p id="registration-privacy">Les données servent uniquement à la gestion de votre compte.</p>
            <p role="status">{pending ? 'Envoi de votre demande en cours…' : ''}</p>
            {feedback && (
                <div ref={alertRef} role="alert" tabIndex={-1} id="registration-error">
                    <p>{feedback.message}</p>
                    {Object.entries(feedback.fields).length > 0 && (
                        <ul>
                            {Object.entries(feedback.fields).map(([name, message]) => (
                                <li key={name}><a href={`#registration-${name}`}>{message}</a></li>
                            ))}
                        </ul>
                    )}
                </div>
            )}
            <form onSubmit={submit} noValidate aria-label="Inscription commerçant"
                aria-describedby="registration-privacy" aria-busy={pending}>
                <fieldset disabled={pending}>
                    <legend>Vos informations et votre commerce</legend>
                    {FIELDS.map((field) => {
                        const fieldError = feedback?.fields[field.name];
                        const isPassword = field.name === 'password';
                        const errorId = `registration-${field.name}-error`;
                        const describedBy = [
                            isPassword && 'registration-password-help',
                            fieldError && errorId,
                        ].filter(Boolean).join(' ') || undefined;
                        return (
                            <div key={field.name}>
                                <label htmlFor={`registration-${field.name}`}>{field.label}</label>
                                <input id={`registration-${field.name}`} name={field.name}
                                    type={isPassword ? (showPassword ? 'text' : 'password') : (field.type || 'text')}
                                    autoComplete={field.autoComplete} maxLength={field.maxLength}
                                    minLength={isPassword ? 12 : undefined} required
                                    aria-invalid={fieldError ? true : undefined}
                                    aria-describedby={describedBy} />
                                {isPassword && (
                                    <>
                                        <button type="button" aria-controls="registration-password"
                                            aria-pressed={showPassword}
                                            onClick={() => setShowPassword((visible) => !visible)}>
                                            {showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                                        </button>
                                        <p id="registration-password-help">
                                            De 12 à 72 caractères, sans dépasser 72 octets UTF-8.
                                            Le mot de passe est effacé après chaque envoi :
                                            en cas d’échec, saisissez-le à nouveau.
                                        </p>
                                    </>
                                )}
                                {fieldError && <p id={errorId}>{fieldError}</p>}
                            </div>
                        );
                    })}
                    <button type="submit" disabled={pending}>
                        {pending ? 'Envoi en cours…' : feedback?.retry ? 'Réessayer' : 'Envoyer ma demande'}
                    </button>
                </fieldset>
            </form>
            <p><Link to="/login">J’ai déjà un compte</Link></p>
        </section>
    );
}
