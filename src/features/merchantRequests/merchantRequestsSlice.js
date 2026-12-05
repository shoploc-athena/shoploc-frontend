import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';

export const PAGE_SIZE = 20;
export const STATUS_FILTERS = ['PENDING', 'ACCEPTED', 'REFUSED'];

export const MESSAGES = {
    unavailable: 'Le service est indisponible. Veuillez réessayer.',
    forbidden: 'Vous n’avez pas le droit de traiter les demandes d’adhésion.',
    notFound: 'Cette demande est introuvable.',
    conflict: 'Cette demande a déjà été traitée par un autre agent',
    invalidReason: 'Le motif du refus est invalide.',
    accepted: 'La demande a été acceptée.',
    refused: 'La demande a été refusée.',
};

const BASE_URL = '/api/users/merchant-requests';

function failure(status) {
    if (status === 403) return { kind: 'forbidden', message: MESSAGES.forbidden };
    if (status === 404) return { kind: 'notFound', message: MESSAGES.notFound };
    if (status === 409) return { kind: 'conflict', message: MESSAGES.conflict };
    if (status === 400) return { kind: 'invalid', message: MESSAGES.invalidReason };
    return { kind: 'unavailable', message: MESSAGES.unavailable };
}

// user-service returns the Spring Page as is: { content: [...], totalPages, totalElements, ... }.
// The nested form { content: [...], page: { totalPages, ... } } (PagedModel) is accepted too.
function readPage(body) {
    if (!Array.isArray(body?.content)) {
        throw new Error('Unexpected list format');
    }
    return {
        items: body.content,
        totalPages: body.page?.totalPages ?? body.totalPages ?? 0,
        totalElements: body.page?.totalElements ?? body.totalElements ?? 0,
    };
}

export const fetchMerchantRequests = createAsyncThunk(
    'merchantRequests/fetchList',
    async ({ status, page }, { extra, rejectWithValue }) => {
        const query = new URLSearchParams({ status, page: String(page), size: String(PAGE_SIZE) });
        try {
            const response = await extra.api(`${BASE_URL}?${query}`);
            if (!response.ok) return rejectWithValue(failure(response.status).message);
            return readPage(await response.json());
        } catch {
            return rejectWithValue(MESSAGES.unavailable);
        }
    },
);

// Only the total matters for the admin home: ask for a single item
export const fetchPendingCount = createAsyncThunk(
    'merchantRequests/fetchPendingCount',
    async (_arg, { extra, rejectWithValue }) => {
        const query = new URLSearchParams({ status: 'PENDING', page: '0', size: '1' });
        try {
            const response = await extra.api(`${BASE_URL}?${query}`);
            if (!response.ok) return rejectWithValue(failure(response.status).message);
            return readPage(await response.json()).totalElements;
        } catch {
            return rejectWithValue(MESSAGES.unavailable);
        }
    },
);

export const fetchMerchantRequest = createAsyncThunk(
    'merchantRequests/fetchOne',
    async (id, { extra, rejectWithValue }) => {
        try {
            const response = await extra.api(`${BASE_URL}/${encodeURIComponent(id)}`);
            if (!response.ok) return rejectWithValue(failure(response.status).message);
            const body = await response.json();
            if (!body?.id) throw new Error('Unexpected request format');
            return body;
        } catch {
            return rejectWithValue(MESSAGES.unavailable);
        }
    },
);

async function decide(extra, rejectWithValue, id, action, body) {
    try {
        const response = await extra.api(`${BASE_URL}/${encodeURIComponent(id)}/${action}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        return response.ok ? { id } : rejectWithValue(failure(response.status));
    } catch {
        return rejectWithValue(failure(0));
    }
}

export const acceptMerchantRequest = createAsyncThunk(
    'merchantRequests/accept',
    (id, { extra, rejectWithValue }) => decide(extra, rejectWithValue, id, 'accept', {}),
);

export const rejectMerchantRequest = createAsyncThunk(
    'merchantRequests/reject',
    ({ id, refusalReason }, { extra, rejectWithValue }) => decide(
        extra, rejectWithValue, id, 'reject', { refusalReason },
    ),
);

const initialState = {
    list: {
        status: 'idle', items: [], page: 0, totalPages: 0, totalElements: 0,
        filter: 'PENDING', error: null, requestId: null,
    },
    detail: { status: 'idle', request: null, error: null, requestId: null },
    pending: { status: 'idle', count: 0, error: null, requestId: null },
    decision: { status: 'idle', error: null },
    // Message shown on the list after a decision: { kind: 'success' | 'conflict', text }
    notice: null,
};

const merchantRequestsSlice = createSlice({
    name: 'merchantRequests',
    initialState,
    reducers: {
        filterChanged(state, action) {
            state.list.filter = action.payload;
            state.list.page = 0;
            state.notice = null;
        },
        pageChanged(state, action) {
            state.list.page = action.payload;
            state.notice = null;
        },
        decisionReset(state) {
            state.decision = { status: 'idle', error: null };
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(fetchMerchantRequests.pending, (state, action) => {
                state.list.status = 'loading';
                state.list.error = null;
                state.list.requestId = action.meta.requestId;
            })
            // A late answer to an older request must not replace the current list
            .addCase(fetchMerchantRequests.fulfilled, (state, action) => {
                if (state.list.requestId !== action.meta.requestId) return;
                Object.assign(state.list, action.payload, { status: 'success' });
            })
            .addCase(fetchMerchantRequests.rejected, (state, action) => {
                if (state.list.requestId !== action.meta.requestId) return;
                state.list.status = 'error';
                state.list.error = action.payload ?? MESSAGES.unavailable;
            })
            .addCase(fetchPendingCount.pending, (state, action) => {
                state.pending = { status: 'loading', count: 0, error: null, requestId: action.meta.requestId };
            })
            .addCase(fetchPendingCount.fulfilled, (state, action) => {
                if (state.pending.requestId !== action.meta.requestId) return;
                state.pending.status = 'success';
                state.pending.count = action.payload;
            })
            .addCase(fetchPendingCount.rejected, (state, action) => {
                if (state.pending.requestId !== action.meta.requestId) return;
                state.pending.status = 'error';
                state.pending.error = action.payload ?? MESSAGES.unavailable;
            })
            .addCase(fetchMerchantRequest.pending, (state, action) => {
                state.detail = { status: 'loading', request: null, error: null, requestId: action.meta.requestId };
                state.notice = null;
            })
            .addCase(fetchMerchantRequest.fulfilled, (state, action) => {
                if (state.detail.requestId !== action.meta.requestId) return;
                state.detail.status = 'success';
                state.detail.request = action.payload;
            })
            .addCase(fetchMerchantRequest.rejected, (state, action) => {
                if (state.detail.requestId !== action.meta.requestId) return;
                state.detail.status = 'error';
                state.detail.error = action.payload ?? MESSAGES.unavailable;
            })
            .addCase(acceptMerchantRequest.fulfilled, (state) => {
                state.decision = { status: 'idle', error: null };
                state.notice = { kind: 'success', text: MESSAGES.accepted };
            })
            .addCase(rejectMerchantRequest.fulfilled, (state) => {
                state.decision = { status: 'idle', error: null };
                state.notice = { kind: 'success', text: MESSAGES.refused };
            })
            .addMatcher(
                (action) => [acceptMerchantRequest.pending, rejectMerchantRequest.pending].some((thunk) => thunk.match(action)),
                (state) => {
                    state.decision = { status: 'submitting', error: null };
                },
            )
            .addMatcher(
                (action) => [acceptMerchantRequest.rejected, rejectMerchantRequest.rejected].some((thunk) => thunk.match(action)),
                (state, action) => {
                    const error = action.payload ?? failure(0);
                    state.decision = { status: 'idle', error };
                    if (error.kind === 'conflict') {
                        state.notice = { kind: 'conflict', text: error.message };
                    }
                },
            );
    },
});

export const { filterChanged, pageChanged, decisionReset } = merchantRequestsSlice.actions;
export default merchantRequestsSlice.reducer;