import { useId, useRef, useState } from 'react';
import ModalDialog from '../../app/ModalDialog';

export const REASON_MAX_LENGTH = 255;

export function AcceptDialog({ open, storeName, busy, error, onConfirm, onClose, returnFocusRef }) {
    return (
        <ModalDialog
            open={open}
            title="Accepter la demande"
            busy={busy}
            onClose={onClose}
            returnFocusRef={returnFocusRef}
        >
            <p>
                Confirmer l’acceptation de la demande de « {storeName} » ?
                Le compte du commerçant sera activé.
            </p>
            {error && <p role="alert">{error}</p>}
            <div className="request-actions">
                <button type="button" data-autofocus onClick={onClose} disabled={busy}>Annuler</button>
                <button type="button" onClick={onConfirm} disabled={busy}>Confirmer l’acceptation</button>
            </div>
        </ModalDialog>
    );
}

export function RejectDialog({ open, busy, error, onSubmit, onClose, returnFocusRef }) {
    return (
        <ModalDialog
            open={open}
            title="Refuser la demande"
            busy={busy}
            onClose={onClose}
            returnFocusRef={returnFocusRef}
        >
            <RejectForm busy={busy} serverError={error} onSubmit={onSubmit} onCancel={onClose} />
        </ModalDialog>
    );
}

function RejectForm({ busy, serverError, onSubmit, onCancel }) {
    const [reason, setReason] = useState('');
    const [missing, setMissing] = useState(false);
    const fieldRef = useRef(null);
    const id = useId();
    const fieldId = `${id}-reason`;
    const counterId = `${id}-counter`;
    const errorId = `${id}-error`;

    function submit(event) {
        event.preventDefault();
        const trimmed = reason.trim();
        if (!trimmed) {
            setMissing(true);
            fieldRef.current.focus();
            return;
        }
        setMissing(false);
        onSubmit(trimmed);
    }

    return (
        <form onSubmit={submit} noValidate aria-busy={busy}>
            <div>
                <label htmlFor={fieldId}>Motif du refus</label>
                <textarea
                    id={fieldId}
                    ref={fieldRef}
                    data-autofocus
                    rows={4}
                    maxLength={REASON_MAX_LENGTH}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    aria-describedby={missing ? `${counterId} ${errorId}` : counterId}
                    aria-invalid={missing || undefined}
                    readOnly={busy}
                />
                <p id={counterId} className="field-counter">
                    {reason.length}/{REASON_MAX_LENGTH} caractères
                </p>
                {missing && <p id={errorId} role="alert">Le motif du refus est obligatoire.</p>}
            </div>
            {serverError && <p role="alert">{serverError}</p>}
            <div className="request-actions">
                <button type="button" onClick={onCancel} disabled={busy}>Annuler</button>
                <button type="submit" disabled={busy}>Confirmer le refus</button>
            </div>
        </form>
    );
}