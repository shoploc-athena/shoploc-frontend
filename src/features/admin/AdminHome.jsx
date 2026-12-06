import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { LIST_PATH } from '../merchantRequests/format';
import { fetchPendingCount } from '../merchantRequests/merchantRequestsSlice';

function pendingLabel(count) {
    if (count === 0) return 'Aucune demande en attente.';
    return count === 1 ? '1 demande en attente' : `${count} demandes en attente`;
}

export default function AdminHome() {
    const permissions = useSelector((state) => state.auth.permissions);

    return (
        <>
            <h1>Accueil de l’administration</h1>
            {permissions.includes('VALIDATE_MERCHANTS') && <PendingRequests />}
        </>
    );
}

function PendingRequests() {
    const dispatch = useDispatch();
    const { status, count, error } = useSelector((state) => state.merchantRequests.pending);

    useEffect(() => {
        dispatch(fetchPendingCount());
    }, [dispatch]);

    return (
        <section aria-labelledby="pending-title">
            <h2 id="pending-title">Demandes des commerçants</h2>
            {status === 'loading' && <p role="status">Chargement des demandes en attente…</p>}
            {status === 'error' && (
                <div role="alert">
                    <p>{error}</p>
                    <button type="button" onClick={() => dispatch(fetchPendingCount())}>Réessayer</button>
                </div>
            )}
            {status === 'success' && (
                <>
                    <p role="status">{pendingLabel(count)}</p>
                    <p><Link to={LIST_PATH}>Voir les demandes</Link></p>
                </>
            )}
        </section>
    );
}