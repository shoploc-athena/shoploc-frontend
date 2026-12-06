import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { EMPTY_MESSAGES, FILTER_LABELS, formatDateTime, LIST_PATH } from './format';
import {
    fetchMerchantRequests, filterChanged, pageChanged, STATUS_FILTERS,
} from './merchantRequestsSlice';

export default function MerchantRequestList() {
    const dispatch = useDispatch();
    const {
        items, status, error, page, totalPages, filter,
    } = useSelector((state) => state.merchantRequests.list);
    const notice = useSelector((state) => state.merchantRequests.notice);

    useEffect(() => {
        dispatch(fetchMerchantRequests({ status: filter, page }));
    }, [dispatch, filter, page]);

    // The last request of a page was just handled: go back to the last page that still exists
    useEffect(() => {
        if (status === 'success' && items.length === 0 && page > 0) {
            dispatch(pageChanged(Math.max(totalPages - 1, 0)));
        }
    }, [dispatch, status, items.length, page, totalPages]);

    return (
        <>
            <h1>Demandes d’adhésion</h1>
            {notice?.kind === 'success' && <p role="status">{notice.text}</p>}
            {notice?.kind === 'conflict' && <p role="alert">{notice.text}</p>}
            <div className="request-toolbar">
                <label htmlFor="request-status-filter">Statut</label>
                <select
                    id="request-status-filter"
                    value={filter}
                    onChange={(event) => dispatch(filterChanged(event.target.value))}
                >
                    {STATUS_FILTERS.map((value) => (
                        <option key={value} value={value}>{FILTER_LABELS[value]}</option>
                    ))}
                </select>
            </div>
            {status === 'loading' && <p role="status">Chargement des demandes…</p>}
            {status === 'error' && (
                <div role="alert">
                    <p>{error}</p>
                    <button
                        type="button"
                        onClick={() => dispatch(fetchMerchantRequests({ status: filter, page }))}
                    >
                        Réessayer
                    </button>
                </div>
            )}
            {status === 'success' && items.length === 0 && page === 0 && (
                <p role="status">{EMPTY_MESSAGES[filter]}</p>
            )}
            {status === 'success' && items.length > 0 && (
                <>
                    <table className="request-table">
                        <caption className="visually-hidden">
                            Demandes d’adhésion : {FILTER_LABELS[filter].toLowerCase()}
                        </caption>
                        <thead>
                        <tr>
                            <th scope="col">Commerce</th>
                            <th scope="col">Adresse</th>
                            <th scope="col">Demandeur</th>
                            <th scope="col">Date de la demande</th>
                        </tr>
                        </thead>
                        <tbody>
                        {items.map((request) => (
                            <tr key={request.id}>
                                <th scope="row">
                                    <Link to={`${LIST_PATH}/${request.id}`}>{request.storeName}</Link>
                                </th>
                                <td>{request.storeAddress}</td>
                                <td>{request.firstName} {request.lastName}</td>
                                <td>
                                    <time dateTime={request.createdAt}>{formatDateTime(request.createdAt)}</time>
                                </td>
                            </tr>
                        ))}
                        </tbody>
                    </table>
                    {totalPages > 1 && (
                        <nav aria-label="Pagination" className="request-pagination">
                            <button
                                type="button"
                                disabled={page === 0}
                                onClick={() => dispatch(pageChanged(page - 1))}
                            >
                                Précédent
                            </button>
                            <span>Page {page + 1} sur {totalPages}</span>
                            <button
                                type="button"
                                disabled={page + 1 >= totalPages}
                                onClick={() => dispatch(pageChanged(page + 1))}
                            >
                                Suivant
                            </button>
                        </nav>
                    )}
                </>
            )}
        </>
    );
}