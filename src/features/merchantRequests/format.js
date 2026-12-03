export const STATUS_LABELS = {
    PENDING: 'En attente',
    ACCEPTED: 'Acceptée',
    REFUSED: 'Refusée',
};

export const FILTER_LABELS = {
    PENDING: 'En attente',
    ACCEPTED: 'Acceptées',
    REFUSED: 'Refusées',
};

export const EMPTY_MESSAGES = {
    PENDING: 'Aucune demande en attente.',
    ACCEPTED: 'Aucune demande acceptée.',
    REFUSED: 'Aucune demande refusée.',
};

const dateFormat = new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Europe/Paris',
});

export function formatDateTime(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date);
}

export const LIST_PATH = '/association/merchant-requests';