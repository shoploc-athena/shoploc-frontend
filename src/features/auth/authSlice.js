import { createSlice } from '@reduxjs/toolkit';
import { readSession } from './jwt';

export const SESSION_EXPIRED = 'Votre session a expiré';

const initialState = {
    token: null,
    role: null,
    permissions: [],
    expiresAt: null,
    passwordChangeRequired: false,
    message: null,
};

const authSlice = createSlice({
    name: 'auth',
    initialState,
    reducers: {
        signedIn: {
            // The login response may also carry the flag next to the token: either source restricts the session
            prepare: (token, { passwordChangeRequired = false } = {}) => {
                const session = readSession(token);
                return {
                    payload: {
                        ...session,
                        passwordChangeRequired: session.passwordChangeRequired || passwordChangeRequired === true,
                    },
                };
            },
            reducer: (_state, action) => action.payload,
        },
        // A service answered 403 PASSWORD_CHANGE_REQUIRED: restrict the current session
        passwordChangeDemanded: (state) => {
            if (state.token) state.passwordChangeRequired = true;
        },
        signedOut: () => ({ ...initialState }),
        sessionExpired: () => ({ ...initialState, message: SESSION_EXPIRED }),
    },
});

export const {
    signedIn, signedOut, sessionExpired, passwordChangeDemanded,
} = authSlice.actions;
export default authSlice.reducer;
