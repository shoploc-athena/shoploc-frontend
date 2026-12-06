import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// jsdom does not implement showModal() and close() of <dialog>: minimal version for the tests.
// The real browsers also handle the focus trap and the Escape key.
if (typeof HTMLDialogElement !== 'undefined' && !HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal() {
        this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
        if (!this.hasAttribute('open')) return;
        this.removeAttribute('open');
        this.dispatchEvent(new Event('close'));
    };
}

afterEach(() => {
    cleanup();
});
