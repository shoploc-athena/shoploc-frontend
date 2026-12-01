import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate } from 'react-router-dom';
import { signedOut } from '../features/auth/authSlice';

export default function Navigation() {
    const { token, role, permissions } = useSelector((state) => state.auth);
    const dispatch = useDispatch();
    const navigate = useNavigate();

    function logout() {
        dispatch(signedOut());
        navigate('/login', { replace: true });
    }

    return (
        <nav aria-label="Navigation principale" className="app-navigation">
            <Link to="/">Accueil</Link>
            {token && role === 'MERCHANT' && <Link to="/merchant">Espace commerçant</Link>}
            {token && role === 'ASSOCIATION' && permissions.includes('VALIDATE_MERCHANTS')
                && <Link to="/association">Espace association</Link>}
            {token
                ? <button type="button" onClick={logout}>Se déconnecter</button>
                : <Link to="/login">Se connecter</Link>}
        </nav>
    );
}
