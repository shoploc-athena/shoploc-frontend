import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AcceptDialog, RejectDialog } from './DecisionDialogs';
import { formatDateTime, LIST_PATH, STATUS_LABELS } from './format';
import {
    acceptMerchantRequest, decisionReset, fetchMerchantRequest, rejectMerchantRequest,
} from './merchantRequestsSlice';

export default function MerchantRequestDetail() {
    const { id } = useParams();
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const { request, status, error } = useSelector((state) => state.merchantRequests.detail);
    const decision = useSelector((state) => state.merchantRequests.decision);
    const [dialog, setDialog] = useState(null);
    const acceptButton = useRef(null);
    const rejectButton = useRef(null);
    const busy = decision.status === 'submitting';

    useEffect(() => {
        dispatch(fetchMerchantRequest(id));
    }, [dispatch, id]);

    function openDialog(name) {
        dispatch(decisionReset());
        setDialog(name);
    }

    // Success and "already handled" (409) both lead back to the list, which reloads itself
    async function decide(action) {
        const result = await dispatch(action);
        if (result.meta.requestStatus === 'fulfilled' || result.payload?.kind === 'conflict') {
            navigate(LIST_PATH);
        }
    }

    return (
        <>
            <h1>Demande d’adhésion</h1>
            <p><Link to={LIST_PATH}>Retour à la liste</Link></p>
            {status === 'loading' && <p role="status">Chargement de la demande…</p>}
            {status === 'error' && (
                <div role="alert">
                    <p>{error}</p>
                    <button type="button" onClick={() => dispatch(fetchMerchantRequest(id))}>Réessayer</button>
                </div>
            )}
            {status === 'success' && request && (
                <>
                    <dl className="request-details">
                        <dt>Commerce</dt>
                        <dd>{request.storeName}</dd>
                        <dt>Adresse</dt>
                        <dd>{request.storeAddress}</dd>
                        <dt>Demandeur</dt>
                        <dd>{request.firstName} {request.lastName}</dd>
                        <dt>Date de la demande</dt>
                        <dd><time dateTime={request.createdAt}>{formatDateTime(request.createdAt)}</time></dd>
                        <dt>Statut</dt>
                        <dd>{STATUS_LABELS[request.status] ?? request.status}</dd>
                        {request.reviewedAt && (
                            <>
                                <dt>Traitée le</dt>
                                <dd><time dateTime={request.reviewedAt}>{formatDateTime(request.reviewedAt)}</time></dd>
                            </>
                        )}
                        {request.refusalReason && (
                            <>
                                <dt>Motif du refus</dt>
                                <dd>{request.refusalReason}</dd>
                            </>
                        )}
                    </dl>
                    {request.status === 'PENDING' && (
                        <div className="request-actions">
                            <button type="button" ref={acceptButton} onClick={() => openDialog('accept')}>
                                Accepter
                            </button>
                            <button type="button" ref={rejectButton} onClick={() => openDialog('reject')}>
                                Refuser
                            </button>
                        </div>
                    )}
                    <AcceptDialog
                        open={dialog === 'accept'}
                        storeName={request.storeName}
                        busy={busy}
                        error={decision.error?.message}
                        onConfirm={() => decide(acceptMerchantRequest(request.id))}
                        onClose={() => setDialog(null)}
                        returnFocusRef={acceptButton}
                    />
                    <RejectDialog
                        open={dialog === 'reject'}
                        busy={busy}
                        error={decision.error?.message}
                        onSubmit={(refusalReason) => decide(rejectMerchantRequest({ id: request.id, refusalReason }))}
                        onClose={() => setDialog(null)}
                        returnFocusRef={rejectButton}
                    />
                </>
            )}
        </>
    );
}