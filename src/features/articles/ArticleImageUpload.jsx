import { useId, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { SESSION_EXPIRED } from '../auth/authSlice';
import { apiRequest, articlePath } from './articleApi';
import { validateArticleImage } from './articleImageValidation';

const UNCERTAIN_UPLOAD = 'Envoi non confirmé : l’image a peut-être été ajoutée. Réessayer risque de créer un doublon. Les images déjà envoyées ne peuvent pas encore être consultées ou supprimées ici.';

export default function ArticleImageUpload({ storeId, article, disabled, begin, end }) {
    const dispatch = useDispatch();
    const id = useId();
    const fileInput = useRef(null);
    const [open, setOpen] = useState(false);
    const [file, setFile] = useState(null);
    const [error, setError] = useState('');
    const [invalidFile, setInvalidFile] = useState(false);
    const [message, setMessage] = useState('');
    const [sending, setSending] = useState(false);

    async function submit(event) {
        event.preventDefault();
        if (disabled || sending) return;
        const validationError = file ? validateArticleImage(file) : 'Sélectionnez une image.';
        if (validationError) {
            setError(validationError);
            setInvalidFile(true);
            setMessage('');
            fileInput.current?.focus();
            return;
        }
        if (!begin()) return;
        setSending(true);
        setError('');
        setInvalidFile(false);
        setMessage('');
        try {
            const body = new FormData();
            body.append('file', file);
            const response = await dispatch(apiRequest(`${articlePath(storeId, article.id)}/images`, {
                method: 'POST',
                body,
            }));
            if (response.status === 409) {
                setError('Cet article a déjà atteint la limite de trois images.');
            } else if (response.status === 413) {
                setError('Image trop lourde (2 Mo maximum).');
                setInvalidFile(true);
            } else if (response.status === 415) {
                setError('Format non accepté (JPEG ou PNG).');
                setInvalidFile(true);
            } else if (response.status === 401) {
                setError('Votre session a expiré. Reconnectez-vous avant de réessayer.');
            } else if (response.status === 403) {
                setError('Vous n’êtes pas autorisé à ajouter une image à cet article.');
            } else if (response.status === 404) {
                setError('Article introuvable. Rechargez la page avant de réessayer.');
            } else if (response.status >= 500) {
                setError(UNCERTAIN_UPLOAD);
            } else if (response.status !== 201) {
                setError(`Impossible d’ajouter l’image (erreur ${response.status}).`);
            } else {
                setFile(null);
                if (fileInput.current) fileInput.current.value = '';
                setMessage('Image ajoutée.');
            }
        } catch (requestError) {
            setError(requestError instanceof Error && requestError.message === SESSION_EXPIRED
                ? SESSION_EXPIRED
                : UNCERTAIN_UPLOAD);
        } finally {
            setSending(false);
            end();
        }
    }

    return (
        <div className="article-image-upload">
            <button type="button" disabled={disabled || sending} aria-expanded={open} aria-controls={open ? `${id}-form` : undefined}
                aria-label={`Ajouter une image à ${article.name}`} onClick={() => {
                    if (open) {
                        setFile(null);
                        setError('');
                        setInvalidFile(false);
                        setMessage('');
                    }
                    setOpen(!open);
                }}>
                Image
            </button>
            {open && (
                <form id={`${id}-form`} onSubmit={submit} aria-label={`Envoi d’image pour ${article.name}`} noValidate>
                    <p id={`${id}-help`}>
                        JPEG ou PNG, 2 Mo maximum par image et trois images par article.
                        Les images existantes ne peuvent pas encore être consultées ou supprimées ici.
                    </p>
                    <label htmlFor={`${id}-file`}>Image pour {article.name}</label>
                    <input id={`${id}-file`} ref={fileInput} type="file" accept="image/jpeg,image/png"
                        disabled={disabled || sending} aria-invalid={invalidFile || undefined}
                        aria-describedby={`${id}-help${error ? ` ${id}-error` : ''}`}
                        onChange={(event) => {
                            setFile(event.target.files[0] ?? null);
                            setError('');
                            setInvalidFile(false);
                            setMessage('');
                        }} />
                    {error && <p role="alert" id={`${id}-error`}>{error}</p>}
                    <p role="status">{sending ? 'Envoi de l’image…' : message}</p>
                    <button type="submit" disabled={disabled || sending}>Envoyer l’image</button>
                </form>
            )}
        </div>
    );
}
