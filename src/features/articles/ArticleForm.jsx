import { useEffect, useId, useRef, useState } from 'react';
import { centsToEuro, euroToCents } from './prices';

export default function ArticleForm({
    article = null,
    onSubmit,
    onCancel,
    pending = false,
    error = null,
    nameError = null,
}) {
    const prefix = useId();
    const errorRef = useRef(null);
    const [errors, setErrors] = useState({});
    const [fields, setFields] = useState(() => ({
        name: article?.name ?? '',
        description: article?.description ?? '',
        price: article ? centsToEuro(article.priceCents) : '',
        type: article?.type ?? 'PRODUCT',
        initialStock: '0',
        published: article?.published ?? false,
    }));
    const initialStockVisible = !article && fields.type === 'PRODUCT';
    const fieldErrors = { ...errors, name: errors.name || nameError };
    if (!initialStockVisible) delete fieldErrors.initialStock;
    const messages = [error, ...Object.values(fieldErrors)].filter(Boolean);

    useEffect(() => {
        if (error || nameError || Object.keys(errors).length > 0) {
            errorRef.current?.focus();
        }
    }, [error, nameError, errors]);

    function change(event) {
        const { name, value, type, checked } = event.target;
        setFields((previous) => ({ ...previous, [name]: type === 'checkbox' ? checked : value }));
    }

    function submit(event) {
        event.preventDefault();
        if (pending) return;
        const nextErrors = {};
        const name = fields.name.trim();
        if (!name || [...name].length > 150) {
            nextErrors.name = 'Le nom doit contenir entre 1 et 150 caractères.';
        }
        let priceCents;
        try {
            priceCents = euroToCents(fields.price);
        } catch (failure) {
            nextErrors.price = failure.message;
        }
        let initialStock;
        if (initialStockVisible) {
            if (!/^\d+$/.test(fields.initialStock)
                || Number(fields.initialStock) > 2147483647) {
                nextErrors.initialStock = 'Le stock initial doit être un entier entre 0 et 2147483647.';
            } else {
                initialStock = Number(fields.initialStock);
            }
        }
        setErrors(nextErrors);
        if (Object.keys(nextErrors).length > 0) return;
        const payload = {
            name,
            description: fields.description || null,
            priceCents,
            published: fields.published,
        };
        if (article) {
            payload.version = article.version;
        } else {
            payload.type = fields.type;
            if (initialStockVisible) payload.initialStock = initialStock;
        }
        onSubmit(payload);
    }

    function validationAttributes(name) {
        return {
            id: `${prefix}-${name}`,
            'aria-invalid': Boolean(fieldErrors[name]) || undefined,
            'aria-describedby': fieldErrors[name] ? `${prefix}-${name}-error` : undefined,
        };
    }

    return (
        <section className="article-form-card" aria-labelledby={`${prefix}-title`}>
            <h2 id={`${prefix}-title`}>{article ? 'Modifier l’article' : 'Créer un article'}</h2>
            <p role="status">{pending ? 'Enregistrement en cours…' : ''}</p>
            {messages.length > 0 && (
                <div role="alert" tabIndex={-1} ref={errorRef}>
                    <p>L’article n’a pas été enregistré.</p>
                    <ul>{messages.map((message, index) => <li key={index}>{message}</li>)}</ul>
                </div>
            )}
            <form onSubmit={submit} aria-labelledby={`${prefix}-title`} aria-busy={pending} noValidate>
                <fieldset disabled={pending}>
                    <legend>Informations de l’article</legend>
                    <div>
                        <label htmlFor={`${prefix}-name`}>Nom</label>
                        <input {...validationAttributes('name')} name="name"
                            value={fields.name} onChange={change} required />
                        {fieldErrors.name && <p id={`${prefix}-name-error`}>{fieldErrors.name}</p>}
                    </div>
                    <div>
                        <label htmlFor={`${prefix}-description`}>Description</label>
                        <textarea id={`${prefix}-description`} name="description"
                            value={fields.description} onChange={change} />
                    </div>
                    <div>
                        <label htmlFor={`${prefix}-price`}>Prix en euros</label>
                        <input {...validationAttributes('price')} name="price" type="text"
                            inputMode="decimal" value={fields.price} onChange={change} required />
                        {fieldErrors.price && <p id={`${prefix}-price-error`}>{fieldErrors.price}</p>}
                    </div>
                    <div>
                        <label htmlFor={`${prefix}-type`}>Type</label>
                        <select id={`${prefix}-type`} name="type" value={fields.type}
                            onChange={change} disabled={Boolean(article)}>
                            <option value="PRODUCT">Produit</option>
                            <option value="SERVICE">Service</option>
                        </select>
                    </div>
                    {initialStockVisible && (
                        <div>
                            <label htmlFor={`${prefix}-initialStock`}>Stock initial</label>
                            <input {...validationAttributes('initialStock')} name="initialStock"
                                type="number" min="0" max="2147483647" step="1"
                                value={fields.initialStock} onChange={change} />
                            {fieldErrors.initialStock && (
                                <p id={`${prefix}-initialStock-error`}>{fieldErrors.initialStock}</p>
                            )}
                        </div>
                    )}
                    <div className="article-published-field">
                        <label htmlFor={`${prefix}-published`}>
                            <input id={`${prefix}-published`} name="published" type="checkbox"
                                checked={fields.published} onChange={change} />
                            Visible dans le catalogue
                        </label>
                    </div>
                    <button type="submit">{article ? 'Enregistrer les modifications' : 'Créer l’article'}</button>
                </fieldset>
                {onCancel && <button type="button" onClick={onCancel} disabled={pending}>Annuler</button>}
            </form>
        </section>
    );
}
