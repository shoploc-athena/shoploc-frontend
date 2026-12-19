import { useEffect, useState } from 'react';
import OpeningHoursEditor from './OpeningHoursEditor';
import { validateOpeningSlots } from './openingHoursValidation';

function isWeek(value) {
    return Array.isArray(value) && value.length === 7 && value.every((day) => (
        Array.isArray(day) && day.every((slot) => (
            slot && typeof slot.openTime === 'string' && typeof slot.closeTime === 'string'
        )) && !validateOpeningSlots(day).some(Boolean)
    ));
}

export default function StoreOpeningHours({ storeId, service }) {
    const [attempt, setAttempt] = useState(0);
    const [state, setState] = useState(null);

    useEffect(() => {
        if (!storeId || !service) return undefined;
        let current = true;

        async function load() {
            try {
                const week = await service.load(storeId);
                if (!isWeek(week)) throw new Error('Invalid opening hours');
                if (current) setState({ status: 'ready', week, storeId, service, attempt });
            } catch {
                if (current) setState({ status: 'error', storeId, service, attempt });
            }
        }

        load();
        return () => { current = false; };
    }, [storeId, service, attempt]);

    const currentState = state?.storeId === storeId && state?.service === service
        && state?.attempt === attempt ? state : null;

    return (
        <section aria-labelledby="store-hours-title">
            <h2 id="store-hours-title">Horaires d’ouverture</h2>
            {!service ? (
                <p>La gestion des horaires sera bientôt disponible.</p>
            ) : !storeId ? (
                <p>Créez d’abord votre commerce pour gérer ses horaires.</p>
            ) : !currentState ? (
                <p role="status">Chargement des horaires…</p>
            ) : currentState.status === 'error' ? (
                <div role="alert">
                    <p>Impossible de charger les horaires. Réessayez.</p>
                    <button type="button" onClick={() => setAttempt((value) => value + 1)}>
                        Réessayer
                    </button>
                </div>
            ) : (
                <OpeningHoursEditor
                    initialWeek={currentState.week}
                    onSave={(week) => service.save(storeId, week)}
                />
            )}
        </section>
    );
}
