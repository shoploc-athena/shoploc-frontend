import { useEffect, useId, useRef } from 'react';

// Native <dialog> opened with showModal(): the browser traps the focus inside,
// makes the rest of the page inert and closes the dialog with the Escape key.
// The content is only rendered while the dialog is open, so a form always starts empty.
export default function ModalDialog({ open, title, onClose, busy = false, returnFocusRef, children }) {
    const dialogRef = useRef(null);
    const titleId = useId();

    useEffect(() => {
        const dialog = dialogRef.current;
        if (open && !dialog.open) {
            dialog.showModal();
            dialog.querySelector('[data-autofocus]')?.focus();
        } else if (!open && dialog.open) {
            dialog.close();
        }
    }, [open]);

    // Escape does nothing while a request is being sent
    function handleCancel(event) {
        if (busy) event.preventDefault();
    }

    // Fired by Escape and by close(): give the focus back to the button that opened the dialog
    function handleClose() {
        returnFocusRef?.current?.focus();
        onClose();
    }

    return (
        <dialog ref={dialogRef} aria-labelledby={titleId} onCancel={handleCancel} onClose={handleClose}>
            {open && (
                <>
                    <h2 id={titleId}>{title}</h2>
                    {children}
                </>
            )}
        </dialog>
    );
}