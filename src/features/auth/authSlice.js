import { createSlice } from '@reduxjs/toolkit';
import { readSession } from './jwt';

export const SESSION_EXPIRED = 'Votre session a expiré';

const initialState = {
    token: null,
    role: null,
    permissions: [],
    expiresAt: null,
    message: null,
};

const authSlice = createSlice({
    name: 'auth',
    initialState,
    reducers: {
        signedIn: {
            prepare: (token) => ({ payload: readSession(token) }),
            reducer: (_state, action) => action.payload,
        },
        signedOut: () => ({ ...initialState }),
        sessionExpired: () => ({ ...initialState, message: SESSION_EXPIRED }),
    },
});

export const { signedIn, signedOut, sessionExpired } = authSlice.actions;
export default authSlice.reducer;
