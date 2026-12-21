import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import StoreOpeningHours from './StoreOpeningHours';

export default function StoreHoursPage({ openingHoursService }) {
    const dispatch = useDispatch();
    const [attempt, setAttempt] = useState(0);
    const [store, setStore] = useState({ status: 'loading' });

    useEffect(() => {
        let current = true;

        async function loadStore() {
            try {
                const response = await dispatch(
                    (_dispatch, _getState, { api }) => api('/api/stores/mine'),
                );
                if (response.status === 404) {
                    if (current) setStore({ status: 'missing' });
                    return;
                }
                if (!response.ok) throw new Error('Store request failed');
                const body = await response.json();
                if (typeof body?.id !== 'string' || !body.id) throw new Error('Invalid store');
                if (current) setStore({ status: 'ready', id: body.id });
            } catch {
                if (current) setStore({ status: 'error' });
            }
        }

        loadStore();
        return () => { current = false; };
    }, [dispatch, attempt]);

    function retry() {
        setStore({ status: 'loading' });
        setAttempt((value) => value + 1);
    }

    return (
        <section aria-labelledby="store-hours-page-title">
            <h1 id="store-hours-page-title">Horaires du commerce</h1>
            {store.status === 'loading' && <p role="status">Chargement du commerce…</p>}
            {store.status === 'missing' && (
                <p role="status">
                    Créez d’abord votre commerce pour gérer ses horaires.{' '}
                    <Link to="/merchant/store">Créer mon commerce</Link>
                </p>
            )}
            {store.status === 'error' && (
                <div role="alert">
                    <p>Impossible de charger le commerce. Réessayez.</p>
                    <button type="button" onClick={retry}>Réessayer</button>
                </div>
            )}
            {store.status === 'ready' && (
                <StoreOpeningHours storeId={store.id} service={openingHoursService} />
            )}
        </section>
    );
}
