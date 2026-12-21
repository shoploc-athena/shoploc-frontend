import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import {
    BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation, useParams,
} from 'react-router-dom';
import Navigation from './app/Navigation';
import RouteNotice from './app/RouteNotice';
import MerchantArticles from './features/articles/MerchantArticles';
import ChangePasswordPage from './features/auth/ChangePasswordPage';
import LoginPage from './features/auth/LoginPage';
import PasswordChangeGuard from './features/auth/PasswordChangeGuard';
import MerchantRegistrationPage from './features/auth/MerchantRegistrationPage';
import ProtectedRoute from './features/auth/ProtectedRoute';
import SessionManager from './features/auth/SessionManager';
import OrderFlow from './features/orders/OrderFlow';
import ProductList from './features/products/ProductList';
import StoreProfilePage from './features/stores/StoreProfilePage';
import StoreHoursPage from './features/stores/StoreHoursPage';
import StoreDetail from './features/stores/StoreDetail';
import StoreDirectory from './features/stores/StoreDirectory';
import { createOpeningHoursService } from './features/stores/openingHoursService';

// Loaded on demand, only once the route guard accepted the user: customers never download it
const AdminArea = lazy(() => import('./features/admin/AdminArea'));

const DEMO_STORES = [
    {
        id: 'maison-levain',
        name: 'Maison Levain',
        category: 'Boulangerie',
        address: '12 rue Nationale',
    },
];

export default function App() {
    const dispatch = useDispatch();
    const openingHoursService = useMemo(() => createOpeningHoursService(dispatch), [dispatch]);
    return (
        <BrowserRouter>
            <SessionManager />
            <PasswordChangeGuard />
            <RouteFocus />
            <Routes>
                <Route element={<Layout />}>
                    <Route index element={<Catalogue />} />
                    <Route path="login" element={<LoginPage />} />
                    <Route path="change-password" element={<ChangePasswordPage />} />
                    <Route path="register/merchant" element={<MerchantRegistrationPage />} />
                    <Route element={<ProtectedRoute role="MERCHANT" />}>
                        <Route path="merchant/articles" element={<MerchantArticles />} />
                        <Route path="merchant/store" element={<StoreProfilePage openingHoursService={openingHoursService} />} />
                        <Route path="merchant/store/hours" element={<StoreHoursPage openingHoursService={openingHoursService} />} />
                        <Route path="merchant/*" element={<MerchantHome />} />
                    </Route>
                    <Route path="*" element={<NotFound />} />
                </Route>
                <Route element={<ProtectedRoute role="ASSOCIATION" frame={Frame} />}>
                    <Route
                        path="admin/*"
                        element={(
                            <Suspense fallback={<p role="status">Chargement de l’espace d’administration…</p>}>
                                <AdminArea />
                            </Suspense>
                        )}
                    />
                </Route>
                <Route path="association/*" element={<AssociationRedirect />} />
                <Route path="prototype/commande" element={<OrderFlow />} />
            </Routes>
        </BrowserRouter>
    );
}

function RouteFocus() {
    const { pathname } = useLocation();
    const previousPath = useRef(pathname);
    useEffect(() => {
        if (previousPath.current === pathname) return;
        previousPath.current = pathname;
        const title = document.querySelector('main h1');
        if (title) {
            title.tabIndex = -1;
            title.focus();
        }
    }, [pathname]);
    return null;
}

function Frame({ children }) {
    return (
        <>
            <a className="skip-link" href="#main-content">Aller au contenu</a>
            <header><Navigation /></header>
            <main id="main-content" tabIndex={-1} className="app-content"><RouteNotice />{children}</main>
        </>
    );
}

function Layout() {
    return <Frame><Outlet /></Frame>;
}

// The association pages now live under /admin: keep the old addresses working
function AssociationRedirect() {
    const { '*': rest } = useParams();
    const { search } = useLocation();
    const suffix = rest ? `/${rest}` : '';
    return <Navigate to={`/admin${suffix}${search}`} replace />;
}

function MerchantHome() {
    return (
        <section className="merchant-home" aria-labelledby="merchant-home-title">
            <h1 id="merchant-home-title">Espace commerçant</h1>
            <p>Bienvenue dans votre espace commerçant.</p>
            <div className="merchant-home-links">
                <Link to="/merchant/store" aria-labelledby="merchant-home-store" aria-describedby="merchant-home-store-help">
                    <strong id="merchant-home-store">Gérer le profil du commerce</strong>
                    <span id="merchant-home-store-help">Modifiez les informations de votre commerce.</span>
                </Link>
                <Link to="/merchant/store/hours" aria-labelledby="merchant-home-hours" aria-describedby="merchant-home-hours-help">
                    <strong id="merchant-home-hours">Gérer les horaires</strong>
                    <span id="merchant-home-hours-help">Modifiez les horaires d’ouverture de votre commerce.</span>
                </Link>
                <Link to="/merchant/articles" aria-labelledby="merchant-home-articles" aria-describedby="merchant-home-articles-help">
                    <strong id="merchant-home-articles">Gérer mes articles</strong>
                    <span id="merchant-home-articles-help">Retrouvez vos produits, services et stocks.</span>
                </Link>
            </div>
        </section>
    );
}

function NotFound() {
    return <><h1>Page introuvable</h1><Link to="/">Retour à l’accueil</Link></>;
}

function Catalogue() {
    const [section, setSection] = useState('catalogue');
    const [selectedStore, setSelectedStore] = useState(null);

    return (
        <>
            <h1>ShopLoc</h1>
            <nav aria-label="Sections principales">
                <button
                    type="button"
                    aria-current={section === 'catalogue' ? 'page' : undefined}
                    onClick={() => {
                        setSection('catalogue');
                        setSelectedStore(null);
                    }}
                >
                    Catalogue
                </button>
                <button
                    type="button"
                    aria-current={section === 'stores' ? 'page' : undefined}
                    onClick={() => {
                        setSection('stores');
                        setSelectedStore(null);
                    }}
                >
                    Commerces
                </button>
                <Link to="/prototype/commande">Prototype de commande</Link>
            </nav>
            {section === 'catalogue' && (
                <section aria-labelledby="catalogue-title">
                    <h2 id="catalogue-title">Catalogue</h2>
                    <ProductList />
                </section>
            )}
            {section === 'stores' && (
                <section aria-labelledby="stores-title">
                    <h2 id="stores-title">Commerces de démonstration</h2>
                    {selectedStore
                        ? (
                            <StoreDetail
                                store={selectedStore}
                                status="success"
                                error={null}
                                onRetry={() => {}}
                                onBack={() => setSelectedStore(null)}
                            />
                        )
                        : (
                            <StoreDirectory
                                stores={DEMO_STORES}
                                status="success"
                                error={null}
                                onRetry={() => {}}
                                onSelect={setSelectedStore}
                            />
                        )}
                </section>
            )}
        </>
    );
}