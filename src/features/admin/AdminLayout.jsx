import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import RouteNotice from '../../app/RouteNotice';
import { signedOut } from '../auth/authSlice';
import { ADMIN_MENU, visibleEntries } from './menu';

const ROLE_LABELS = {
    ASSOCIATION: 'Association',
    TOWN_HALL: 'Mairie',
};

export default function AdminLayout({ menu = ADMIN_MENU }) {
    const { role, permissions } = useSelector((state) => state.auth);
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const location = useLocation();
    // The state is only kept in memory: the menu is open again after a reload
    const [collapsed, setCollapsed] = useState(false);
    const arrivalKey = useRef(location.key);

    // The code of this area is loaded on demand, after the route change: the global focus
    // handling has already run. Move the focus to the title unless the page was opened directly
    // ("default" key), so that the skip link stays the first stop of the keyboard.
    useEffect(() => {
        if (arrivalKey.current === 'default') return;
        const title = document.querySelector('main h1');
        if (title) {
            title.tabIndex = -1;
            title.focus();
        }
    }, []);

    function logout() {
        dispatch(signedOut());
        navigate('/login', { replace: true });
    }

    return (
        <div className="admin-shell">
            <a className="skip-link" href="#admin-content">Aller au contenu</a>
            <header className="admin-topbar">
                <button
                    type="button"
                    aria-expanded={!collapsed}
                    aria-controls="admin-sidebar"
                    onClick={() => setCollapsed((value) => !value)}
                >
                    {collapsed ? 'Afficher le menu' : 'Réduire le menu'}
                </button>
                <p className="admin-brand">ShopLoc · Administration</p>
                <p className="admin-user">Compte : {ROLE_LABELS[role] ?? role}</p>
                <button type="button" onClick={logout}>Se déconnecter</button>
            </header>
            <div className="admin-body">
                <nav id="admin-sidebar" className="admin-sidebar" aria-label="Menu d’administration" hidden={collapsed}>
                    <ul>
                        {visibleEntries(menu, permissions).map((entry) => (
                            <li key={entry.id}>
                                <NavLink to={entry.to} end={entry.end}>{entry.label}</NavLink>
                            </li>
                        ))}
                    </ul>
                </nav>
                <main id="admin-content" tabIndex={-1} className="admin-content"><RouteNotice /><Outlet /></main>
            </div>
        </div>
    );
}