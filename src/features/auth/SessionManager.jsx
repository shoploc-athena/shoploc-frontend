import { useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';
import { sessionExpired } from './authSlice';

const MAX_TIMEOUT = 2 ** 31 - 1;

export default function SessionManager() {
    const session = useSelector((state) => state.auth);
    const { token, expiresAt, message } = session;
    const handledExpiration = useRef(null);
    const dispatch = useDispatch();
    const navigate = useNavigate();

    useEffect(() => {
        if (message && handledExpiration.current !== session) {
            handledExpiration.current = session;
            navigate('/login', { replace: true });
        }
    }, [message, session, navigate]);

    useEffect(() => {
        if (!token) {
            return undefined;
        }
        let timer;
        function checkExpiration() {
            window.clearTimeout(timer);
            const remaining = expiresAt - Date.now();
            if (remaining <= 0) {
                dispatch(sessionExpired());
            } else {
                timer = window.setTimeout(checkExpiration, Math.min(remaining, MAX_TIMEOUT));
            }
        }
        checkExpiration();
        window.addEventListener('focus', checkExpiration);
        document.addEventListener('visibilitychange', checkExpiration);
        return () => {
            window.clearTimeout(timer);
            window.removeEventListener('focus', checkExpiration);
            document.removeEventListener('visibilitychange', checkExpiration);
        };
    }, [token, expiresAt, dispatch]);

    return null;
}
