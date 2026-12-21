import { useSelector } from 'react-redux';
import { Navigate, useLocation } from 'react-router-dom';
import { CHANGE_PASSWORD_PATH } from './homes';

// Restricted session: no screen but the password change, public pages included
export default function PasswordChangeGuard() {
    const restricted = useSelector((state) => state.auth.token && state.auth.passwordChangeRequired);
    const { pathname } = useLocation();
    return restricted && pathname !== CHANGE_PASSWORD_PATH
        ? <Navigate to={CHANGE_PASSWORD_PATH} replace />
        : null;
}
