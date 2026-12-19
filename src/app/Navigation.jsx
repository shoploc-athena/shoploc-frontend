import { useDispatch, useSelector } from 'react-redux';
import { NavLink, useNavigate } from 'react-router-dom';
import { signedOut } from '../features/auth/authSlice';

export default function Navigation() {
    const { token, role, passwordChangeRequired } = useSelector((state) => state.auth);
    const dispatch = useDispatch();
    const navigate = useNavigate();

    function logout() {
        dispatch(signedOut());
        navigate('/login', { replace: true });
    }

    return (
        <nav aria-label="Navigation principale" className="app-navigation">
            {/* Restricted session: only the password change and the logout are available */}
            {!(token && passwordChangeRequired) && (
                <>
                    <NavLink to="/">Accueil</NavLink>
                    {token && role === 'MERCHANT' && <NavLink to="/merchant">Espace commerçant</NavLink>}
                    {token && role === 'ASSOCIATION' && <NavLink to="/admin">Espace association</NavLink>}
                </>
            )}
            {token
                ? <button type="button" onClick={logout}>Se déconnecter</button>
                : <NavLink to="/login">Se connecter</NavLink>}
        </nav>
    );
}