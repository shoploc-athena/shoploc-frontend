import { useId, useState } from 'react';
import { useDispatch } from 'react-redux';
import { apiRequest, articlePath, jsonOptions, problemCode, UNAVAILABLE } from './articleApi';

export default function StockEditor({ storeId, article, onUpdated, disabled, begin, end }) {
    const dispatch = useDispatch();
    const id = useId();
    const [state, setState] = useState({ status: 'idle', error: null, stock: null, quantity: '' });
    const path = `${articlePath(storeId, article.id)}/stock`;

    async function load() {
        if (!begin()) return;
        setState({ status: 'loading', error: null, stock: null, quantity: '' });
        try {
            const response = await dispatch(apiRequest(path));
            if (!response.ok) throw new Error(UNAVAILABLE);
            const stock = await response.json();
            if (stock?.articleId !== article.id || !Number.isInteger(stock.version) || stock.version < 0
                || !Number.isInteger(stock.availableQuantity) || stock.availableQuantity < 0
                || !Number.isInteger(stock.reservedQuantity) || stock.reservedQuantity < 0) {
                throw new Error('Réponse du stock invalide.');
            }
            setState({ status: 'ready', error: null, stock, quantity: String(stock.availableQuantity) });
        } catch {
            setState({ status: 'error', error: UNAVAILABLE, stock: null, quantity: '' });
        } finally {
            end();
        }
    }

    async function submit(event) {
        event.preventDefault();
        if (disabled || state.status !== 'ready') return;
        if (!/^\d+$/.test(state.quantity) || Number(state.quantity) > 2147483647) {
            setState((previous) => ({
                ...previous, error: 'Le stock doit être un entier entre 0 et 2147483647.',
            }));
            return;
        }
        if (!begin()) return;
        setState((previous) => ({ ...previous, status: 'saving', error: null }));
        try {
            const response = await dispatch(apiRequest(path, jsonOptions('PUT', {
                availableQuantity: Number(state.quantity), version: state.stock.version,
            })));
            if (response.status === 409 && await problemCode(response) === 'STALE_STOCK_VERSION') {
                setState((previous) => ({
                    ...previous, status: 'conflict',
                    error: 'Le stock a changé, rechargez pour voir la valeur actuelle.',
                }));
                return;
            }
            if (!response.ok) throw new Error(UNAVAILABLE);
            onUpdated();
        } catch {
            setState((previous) => ({ ...previous, status: 'ready', error: UNAVAILABLE }));
        } finally {
            end();
        }
    }

    if (state.status === 'idle') {
        return <button type="button" disabled={disabled} onClick={load} aria-label={`Modifier le stock de ${article.name}`}>Stock</button>;
    }
    return (
        <div className="article-stock-editor">
            <p role="status">{state.status === 'loading' ? 'Chargement du stock…' : state.status === 'saving' ? 'Mise à jour du stock…' : ''}</p>
            {state.error && <p role="alert" id={`${id}-error`}>{state.error}</p>}
            {(state.status === 'error' || state.status === 'conflict') && (
                <button type="button" disabled={disabled} onClick={load}>Recharger le stock</button>
            )}
            {(state.status === 'ready' || state.status === 'saving') && (
                <form onSubmit={submit} noValidate>
                    <label htmlFor={`${id}-quantity`}>Stock disponible de {article.name}</label>
                    <input id={`${id}-quantity`} type="number" min="0" max="2147483647" step="1"
                        value={state.quantity} disabled={disabled || state.status === 'saving'}
                        aria-invalid={state.error?.startsWith('Le stock doit') ? true : undefined}
                        aria-describedby={state.error ? `${id}-error` : undefined}
                        onChange={(event) => setState((previous) => ({ ...previous, quantity: event.target.value }))} />
                    <button type="submit" aria-label={`Mettre à jour le stock de ${article.name}`}
                        disabled={disabled || state.status === 'saving'}>Mettre à jour</button>
                </form>
            )}
        </div>
    );
}
