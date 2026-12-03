import { useSelector } from 'react-redux';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

export default function ProtectedRoute({ role, permission }) {
    const session = useSelector((state) => state.auth);
    const location = useLocation();

    if (!session.token) {
        return (
            <Navigate to="/login" replace state={{
                from: location.pathname + location.search,
            }} />
        );
    }
    if (session.role !== role || (permission && !session.permissions.includes(permission))) {
        return (
            <>
                <h1>Accès non autorisé</h1>
                <p>Votre compte ne permet pas d’accéder à cet espace.</p>
            </>
        );
    }
    return <Outlet />;
}
