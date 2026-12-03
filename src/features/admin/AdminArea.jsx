import { Link, Route, Routes } from 'react-router-dom';
import ProtectedRoute from '../auth/ProtectedRoute';
import MerchantRequestDetail from '../merchantRequests/MerchantRequestDetail';
import MerchantRequestList from '../merchantRequests/MerchantRequestList';
import '../merchantRequests/MerchantRequests.css';
import './admin.css';
import AdminHome from './AdminHome';
import AdminLayout from './AdminLayout';

// Everything under /admin: this module is only loaded (React.lazy in App.jsx) after the
// route guard accepted the user, so customers and merchants never download it.
export default function AdminArea() {
    return (
        <Routes>
            <Route element={<AdminLayout />}>
                <Route index element={<AdminHome />} />
                <Route element={<ProtectedRoute role="ASSOCIATION" permission="VALIDATE_MERCHANTS" />}>
                    <Route path="merchant-requests" element={<MerchantRequestList />} />
                    <Route path="merchant-requests/:id" element={<MerchantRequestDetail />} />
                </Route>
                <Route path="*" element={<AdminNotFound />} />
            </Route>
        </Routes>
    );
}

function AdminNotFound() {
    return <><h1>Page introuvable</h1><p><Link to="/admin">Retour à l’accueil de l’administration</Link></p></>;
}