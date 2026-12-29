import { useLayoutEffect, useRef, useState } from 'react';
import { validateOpeningSlots } from './openingHoursValidation';
import './OpeningHoursEditor.css';

const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
const emptySlot = () => ({ openTime: '', closeTime: '' });
const emptyWeek = () => DAYS.map(() => []);

export default function OpeningHoursEditor({ initialWeek = emptyWeek(), onSave }) {
    const [week, setWeek] = useState(() => initialWeek.map((day) => day.map((slot) => ({ ...slot }))));
    const [errors, setErrors] = useState([]);
    const [validationMessage, setValidationMessage] = useState('');
    const [saveMessage, setSaveMessage] = useState('');
    const [saveError, setSaveError] = useState('');
    const [saving, setSaving] = useState(false);
    const savingRef = useRef(false);
    const formRef = useRef(null);
    const focusTarget = useRef(null);

    useLayoutEffect(() => {
        if (focusTarget.current) {
            formRef.current?.querySelector(`#${focusTarget.current}`)?.focus();
            focusTarget.current = null;
        }
    }, [week, errors]);

    function updateWeek(nextWeek) {
        setWeek(nextWeek);
        if (validationMessage) {
            const nextErrors = nextWeek.map(validateOpeningSlots);
            setErrors(nextErrors);
            if (!nextErrors.some((day) => day.some(Boolean))) setValidationMessage('');
        }
        setSaveMessage('');
        setSaveError('');
    }

    function updateDay(dayIndex, slots) {
        updateWeek(week.map((day, index) => index === dayIndex ? slots : day));
    }

    function updateSlot(dayIndex, slotIndex, field, value) {
        updateDay(dayIndex, week[dayIndex].map((slot, index) => (
            index === slotIndex ? { ...slot, [field]: value } : slot
        )));
    }

    function copyDay(dayIndex) {
        const sourceSlots = week[dayIndex];
        const overwritesExistingSlots = week.some((slots, index) => (
            index !== dayIndex
            && slots.length > 0
            && (slots.length !== sourceSlots.length || slots.some((slot, slotIndex) => (
                slot.openTime !== sourceSlots[slotIndex]?.openTime
                || slot.closeTime !== sourceSlots[slotIndex]?.closeTime
            )))
        ));
        if (overwritesExistingSlots
            && !window.confirm('Des plages déjà saisies seront remplacées. Voulez-vous continuer ?')) {
            return;
        }
        updateWeek(week.map(() => week[dayIndex].map((slot) => ({ ...slot }))));
    }

    function removeSlot(dayIndex, slotIndex) {
        const remaining = week[dayIndex].filter((_, index) => index !== slotIndex);
        focusTarget.current = remaining.length
            ? `hours-${dayIndex}-${Math.min(slotIndex, remaining.length - 1)}-open`
            : `hours-closed-${dayIndex}`;
        updateDay(dayIndex, remaining);
    }

    async function submit(event) {
        event.preventDefault();
        if (savingRef.current) return;
        const nextErrors = week.map(validateOpeningSlots);
        const invalidDay = nextErrors.findIndex((day) => day.some(Boolean));
        if (invalidDay !== -1) {
            focusTarget.current = `hours-${invalidDay}-${nextErrors[invalidDay].findIndex(Boolean)}-open`;
        }
        setErrors(nextErrors);
        if (invalidDay !== -1) {
            setValidationMessage('Vérifiez les plages horaires indiquées.');
            return;
        }
        setValidationMessage('');
        setSaveMessage('');
        setSaveError('');
        savingRef.current = true;
        setSaving(true);
        try {
            await onSave(week.map((slots, index) => ({
                dayOfWeek: index + 1,
                slots: slots.map((slot) => ({ ...slot })),
            })));
            setSaveMessage('Horaires enregistrés.');
        } catch {
            setSaveError('Impossible d’enregistrer les horaires. Réessayez.');
        } finally {
            savingRef.current = false;
            setSaving(false);
        }
    }

    return (
        <form ref={formRef} className="opening-hours-editor" aria-label="Horaires d’ouverture"
              aria-busy={saving} onSubmit={submit} noValidate>
            <p role="status">{saving ? 'Enregistrement des horaires…' : saveMessage}</p>
            {validationMessage && <p role="alert">{validationMessage}</p>}
            {saveError && <p role="alert">{saveError}</p>}
            {DAYS.map((day, dayIndex) => (
                <fieldset key={day} disabled={saving}>
                    <legend>{day}</legend>
                    <label className="opening-hours-closed" htmlFor={`hours-closed-${dayIndex}`}>
                        <input
                            id={`hours-closed-${dayIndex}`}
                            type="checkbox"
                            checked={week[dayIndex].length === 0}
                            onChange={(event) => updateDay(dayIndex, event.target.checked ? [] : [emptySlot()])}
                        />
                        Fermé
                    </label>
                    {week[dayIndex].map((slot, slotIndex) => {
                        const prefix = `hours-${dayIndex}-${slotIndex}`;
                        const error = errors[dayIndex]?.[slotIndex];
                        return (
                            <div className="opening-hours-slot" key={slotIndex}>
                                <label htmlFor={`${prefix}-open`}>Ouverture plage {slotIndex + 1}</label>
                                <input
                                    id={`${prefix}-open`}
                                    type="time"
                                    value={slot.openTime}
                                    onChange={(event) => updateSlot(dayIndex, slotIndex, 'openTime', event.target.value)}
                                    aria-invalid={error ? true : undefined}
                                    aria-describedby={error ? `${prefix}-error` : undefined}
                                />
                                <label htmlFor={`${prefix}-close`}>Fermeture plage {slotIndex + 1}</label>
                                <input
                                    id={`${prefix}-close`}
                                    type="time"
                                    value={slot.closeTime}
                                    onChange={(event) => updateSlot(dayIndex, slotIndex, 'closeTime', event.target.value)}
                                    aria-invalid={error ? true : undefined}
                                    aria-describedby={error ? `${prefix}-error` : undefined}
                                />
                                {error && <p className="opening-hours-error" id={`${prefix}-error`}>{error}</p>}
                                <button
                                    type="button"
                                    aria-label={`Supprimer la plage ${slotIndex + 1} de ${day}`}
                                    onClick={() => removeSlot(dayIndex, slotIndex)}
                                >
                                    Supprimer
                                </button>
                            </div>
                        );
                    })}
                    {week[dayIndex].length > 0 && (
                        <button
                            type="button"
                            disabled={week[dayIndex].length >= 4}
                            onClick={() => {
                                focusTarget.current = `hours-${dayIndex}-${week[dayIndex].length}-open`;
                                updateDay(dayIndex, [...week[dayIndex], emptySlot()]);
                            }}
                        >
                            Ajouter une plage
                        </button>
                    )}
                    <button type="button" onClick={() => copyDay(dayIndex)}>Copier sur les autres jours</button>
                </fieldset>
            ))}
            <button type="submit" disabled={saving}>Enregistrer les horaires</button>
        </form>
    );
}
