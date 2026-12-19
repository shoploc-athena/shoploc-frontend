import { Fragment } from 'react';
import { useSelector } from 'react-redux';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { CHANGE_PASSWORD_PATH } from './homes';

// frame: wraps the "access denied" page when the route is outside the shared page layout
export default function ProtectedRoute({ role, permission, frame: Frame = Fragment }) {
    const session = useSelector((state) => state.auth);
    const location = useLocation();

    if (!session.token) {
        return (
            <Navigate to="/login" replace state={{
                from: location.pathname + location.search,
            }} />
        );
    }
    // Restricted session: every other page is refused by the services until the password changes
    if (session.passwordChangeRequired) {
        return <Navigate to={CHANGE_PASSWORD_PATH} replace />;
    }
    if (session.role !== role || (permission && !session.permissions.includes(permission))) {
        return (
            <Frame>
                <h1>Accès non autorisé</h1>
                <p>Votre compte ne permet pas d’accéder à cet espace.</p>
            </Frame>
        );
    }
    return <Outlet />;
}