import { useLocation } from 'react-router-dom';

// One-time message passed with a navigation (state.notice), e.g. after a password change
export default function RouteNotice() {
    const notice = useLocation().state?.notice;
    return typeof notice === 'string' && notice
        ? <p role="status" className="route-notice">{notice}</p>
        : null;
}
