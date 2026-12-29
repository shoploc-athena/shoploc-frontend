import { useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link } from 'react-router-dom';
import AddressPicker from './AddressPicker';
import StoreLocationMap from './StoreLocationMap';
import './AddressPicker.css';
import './StoreProfilePage.css';

const EMPTY_FORM = {
    name: '',
    description: '',
    address: '',
    latitude: '',
    longitude: '',
    pickupExpiryDelayMin: '60',
};

const FIELD_MESSAGES = {
    name: 'Saisissez un nom de commerce valide (150 caractères maximum).',
    description: 'La description ne peut pas dépasser 2 000 caractères.',
    address: 'Saisissez une adresse valide (255 caractères maximum).',
    latitude: 'Saisissez une latitude comprise entre -90 et 90, avec 6 décimales maximum.',
    longitude: 'Saisissez une longitude comprise entre -180 et 180, avec 6 décimales maximum.',
    location: 'Renseignez la latitude et la longitude ensemble.',
    pickupExpiryDelayMin: 'Saisissez un nombre entier de minutes supérieur à 0.',
};

const API_FIELD_NAMES = {
    name: 'name',
    description: 'description',
    address: 'address',
    latitude: 'latitude',
    longitude: 'longitude',
    pickupExpiryDelayMin: 'pickupExpiryDelayMin',
    coordinatesComplete: 'location',
};

function formFromStore(store) {
    return {
        name: store.name ?? '',
        description: store.description ?? '',
        address: store.address ?? '',
        latitude: store.latitude == null ? '' : String(store.latitude),
        longitude: store.longitude == null ? '' : String(store.longitude),
        pickupExpiryDelayMin: String(store.pickupExpiryDelayMin ?? 60),
    };
}

function describedBy(counterId, error) {
    return error ? `${counterId} ${counterId}-error` : counterId;
}

function validCoordinate(value, min, max) {
    const number = Number(value);
    return /^-?(?:\d+(?:\.\d{1,6})?|\.\d{1,6})$/.test(value.trim())
        && Number.isFinite(number) && number >= min && number <= max;
}

function validateForm(form) {
    const errors = {};
    if (!form.name.trim() || form.name.length > 150) errors.name = FIELD_MESSAGES.name;
    if (form.description.length > 2000) errors.description = FIELD_MESSAGES.description;
    if (!form.address.trim() || form.address.length > 255) errors.address = FIELD_MESSAGES.address;

    const hasLatitude = form.latitude.trim() !== '';
    const hasLongitude = form.longitude.trim() !== '';
    if (hasLatitude !== hasLongitude) {
        errors.location = FIELD_MESSAGES.location;
    } else if (hasLatitude && hasLongitude) {
        if (!validCoordinate(form.latitude, -90, 90)) {
            errors.latitude = FIELD_MESSAGES.latitude;
        }
        if (!validCoordinate(form.longitude, -180, 180)) {
            errors.longitude = FIELD_MESSAGES.longitude;
        }
    }

    const delay = Number(form.pickupExpiryDelayMin);
    if (!Number.isInteger(delay) || delay < 1 || delay > 2147483647) {
        errors.pickupExpiryDelayMin = FIELD_MESSAGES.pickupExpiryDelayMin;
    }
    return errors;
}

function payloadFromForm(form) {
    return {
        name: form.name.trim(),
        description: form.description,
        address: form.address.trim(),
        latitude: form.latitude.trim() === '' ? null : Number(form.latitude),
        longitude: form.longitude.trim() === '' ? null : Number(form.longitude),
        pickupExpiryDelayMin: Number(form.pickupExpiryDelayMin),
    };
}

function fieldErrorsFromResponse(body) {
    const errors = {};
    for (const error of body?.errors ?? []) {
        const field = API_FIELD_NAMES[error.field];
        if (field) errors[field] = FIELD_MESSAGES[field];
    }
    return errors;
}

async function responseJson(response) {
    try {
        return await response.json();
    } catch {
        return null;
    }
}

export default function StoreProfilePage() {
    const dispatch = useDispatch();
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [loadState, setLoadState] = useState('loading');
    const [profile, setProfile] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [savedForm, setSavedForm] = useState(EMPTY_FORM);
    const [fieldErrors, setFieldErrors] = useState({});
    const [errorMessage, setErrorMessage] = useState('');
    const [conflict, setConflict] = useState(false);
    const [statusMessage, setStatusMessage] = useState('');
    const [saving, setSaving] = useState(false);
    const [editing, setEditing] = useState(true);
    const submitLock = useRef(false);
    const editButtonRef = useRef(null);
    const nameInputRef = useRef(null);

    useEffect(() => {
        if (editing) nameInputRef.current?.focus();
        else editButtonRef.current?.focus();
    }, [editing]);

    useEffect(() => {
        let current = true;

        async function loadProfile() {
            try {
                const response = await dispatch(
                    (_dispatch, _getState, { api }) => api('/api/stores/mine'),
                );
                if (!current) return;

                if (response.status === 404) {
                    setProfile(null);
                    setForm(EMPTY_FORM);
                    setSavedForm(EMPTY_FORM);
                    setFieldErrors({});
                    setConflict(false);
                    setLoadState('ready');
                    setStatusMessage('');
                    return;
                }
                if (!response.ok) throw new Error('Store profile request failed');

                const store = await responseJson(response);
                if (!store || !current) throw new Error('Store profile response was invalid');
                const loadedForm = formFromStore(store);
                setProfile({ id: store.id, version: store.version });
                setForm(loadedForm);
                setSavedForm(loadedForm);
                setFieldErrors({});
                setConflict(false);
                setLoadState('ready');
                setStatusMessage(loadAttempt > 0 ? 'Dernière version du profil chargée.' : '');
            } catch {
                if (!current) return;
                setLoadState('error');
                setErrorMessage('Impossible de charger le profil du commerce. Réessayez.');
            }
        }

        loadProfile();
        return () => {
            current = false;
        };
    }, [dispatch, loadAttempt]);

    function updateField(field, value) {
        setForm((previous) => ({
            ...previous,
            [field]: value,
            ...(field === 'address' && value !== previous.address
                ? { latitude: '', longitude: '' }
                : {}),
        }));
        setFieldErrors((previous) => {
            const next = { ...previous };
            delete next[field];
            if (field === 'address') {
                delete next.latitude;
                delete next.longitude;
                delete next.location;
            } else if (field === 'latitude' || field === 'longitude') {
                delete next.location;
            }
            return next;
        });
        setStatusMessage('');
    }

    function selectAddress(selection) {
        setForm((previous) => ({ ...previous, ...selection }));
        setFieldErrors((previous) => {
            const next = { ...previous };
            for (const field of ['address', 'latitude', 'longitude', 'location']) delete next[field];
            return next;
        });
        setStatusMessage('');
    }

    function updateLocation(location) {
        if (submitLock.current || saving) return;
        setForm((previous) => ({ ...previous, ...location }));
        setFieldErrors((previous) => {
            const next = { ...previous };
            for (const field of ['latitude', 'longitude', 'location']) delete next[field];
            return next;
        });
        setStatusMessage('');
    }

    async function saveProfile(event) {
        event.preventDefault();
        if (submitLock.current || saving) return;

        const validationErrors = validateForm(form);
        setFieldErrors(validationErrors);
        setErrorMessage('');
        setStatusMessage('');
        if (Object.keys(validationErrors).length > 0) return;

        submitLock.current = true;
        setSaving(true);
        try {
            const isUpdate = profile !== null;
            const path = isUpdate ? `/api/stores/${encodeURIComponent(profile.id)}` : '/api/stores';
            const body = payloadFromForm(form);
            if (isUpdate) body.version = profile.version;
            const response = await dispatch(
                (_dispatch, _getState, { api }) => api(path, {
                    method: isUpdate ? 'PUT' : 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(body),
                }),
            );

            if (response.status === 409) {
                setConflict(true);
                setErrorMessage('');
                return;
            }

            if (response.status === 400) {
                const result = await responseJson(response);
                const serverErrors = fieldErrorsFromResponse(result);
                if (Object.keys(serverErrors).length > 0) {
                    setFieldErrors(serverErrors);
                } else {
                    setErrorMessage('Vérifiez les informations saisies puis réessayez.');
                }
                return;
            }

            if (!response.ok) {
                setErrorMessage('Impossible d’enregistrer le profil. Vérifiez votre connexion et réessayez.');
                return;
            }

            const savedStore = await responseJson(response);
            if (!savedStore) {
                setErrorMessage('Le profil a été envoyé, mais sa réponse est illisible. Rechargez la page.');
                return;
            }

            setProfile({ id: savedStore.id, version: savedStore.version });
            const saved = formFromStore(savedStore);
            setForm(saved);
            setSavedForm(saved);
            setFieldErrors({});
            setConflict(false);
            setStatusMessage('Profil enregistré.');
            setEditing(false);
        } catch {
            setErrorMessage('Impossible d’enregistrer le profil. Vérifiez votre connexion et réessayez.');
        } finally {
            submitLock.current = false;
            setSaving(false);
        }
    }

    function reloadProfile() {
        setLoadState('loading');
        setErrorMessage('');
        setStatusMessage('');
        setLoadAttempt((attempt) => attempt + 1);
    }

    const isUpdate = profile !== null;
    const hasUnsavedChanges = Object.keys(form).some((field) => form[field] !== savedForm[field]);
    const hasValidLocation = validCoordinate(form.latitude, -90, 90)
        && validCoordinate(form.longitude, -180, 180);
    const missingLocation = !form.latitude.trim() && !form.longitude.trim();

    return (
        <section className="store-profile" aria-labelledby="store-profile-title">
            <h1 id="store-profile-title">Profil du commerce</h1>
            <p className="store-profile-intro">Présentez votre commerce et ses informations de retrait.</p>

            {loadState === 'loading' && <p role="status">Chargement du profil du commerce…</p>}
            {conflict && (
                <div role="alert">
                    <p>Ce profil a été modifié ailleurs. Rechargez la page pour voir la dernière version.</p>
                    <button type="button" onClick={reloadProfile} disabled={loadState === 'loading'}>
                        Recharger le profil
                    </button>
                </div>
            )}
            {loadState === 'error' && (
                <div role="alert">
                    <p>{errorMessage}</p>
                    <button type="button" onClick={reloadProfile}>Réessayer</button>
                </div>
            )}

            {loadState === 'ready' && (
                <>
                    {!isUpdate && (
                        <p role="status">Aucun profil existant. Vous pouvez créer votre commerce ici.</p>
                    )}
                    {statusMessage && <p role="status">{statusMessage}</p>}
                    {errorMessage && <p role="alert">{errorMessage}</p>}
                    {!editing && (
                        <button type="button" ref={editButtonRef} onClick={() => {
                            setStatusMessage('');
                            setEditing(true);
                        }}>Modifier le profil</button>
                    )}
                    {editing && <form aria-label="Profil du commerce" onSubmit={saveProfile} noValidate>
                        <label htmlFor="store-name">Nom du commerce</label>
                        <input
                            id="store-name"
                            name="name"
                            ref={nameInputRef}
                            value={form.name}
                            onChange={(event) => updateField('name', event.target.value)}
                            maxLength={150}
                            required
                            aria-invalid={Boolean(fieldErrors.name)}
                            aria-describedby={describedBy('store-name-count', fieldErrors.name)}
                            readOnly={saving}
                        />
                        <span id="store-name-count" aria-live="polite">
                            {form.name.length} / 150 caractères
                        </span>
                        {fieldErrors.name && <span id="store-name-count-error" role="alert">{fieldErrors.name}</span>}

                        <label htmlFor="store-description">À propos</label>
                        <textarea
                            id="store-description"
                            name="description"
                            value={form.description}
                            onChange={(event) => updateField('description', event.target.value)}
                            maxLength={2000}
                            aria-invalid={Boolean(fieldErrors.description)}
                            aria-describedby={describedBy('store-description-count', fieldErrors.description)}
                            readOnly={saving}
                        />
                        <span id="store-description-count" aria-live="polite">
                            {form.description.length} / 2 000 caractères
                        </span>
                        {fieldErrors.description && (
                            <span id="store-description-count-error" role="alert">{fieldErrors.description}</span>
                        )}

                        <AddressPicker
                            address={form.address}
                            onChange={(value) => updateField('address', value)}
                            onSelect={selectAddress}
                            error={fieldErrors.address}
                            readOnly={saving}
                        />

                        <fieldset>
                            <legend>Position GPS (facultative)</legend>
                            <p id="store-location-help">
                                Indiquez les deux coordonnées avec 6 décimales maximum ou laissez-les vides.
                            </p>
                            <p id="store-location-warning" role="status">
                                {missingLocation && 'Sans coordonnées GPS, la position de votre commerce ne pourra pas être utilisée.'}
                            </p>
                            <label htmlFor="store-latitude">Latitude</label>
                            <input
                                id="store-latitude"
                                name="latitude"
                                type="number"
                                min="-90"
                                max="90"
                                step="0.000001"
                                value={form.latitude}
                                onChange={(event) => updateField('latitude', event.target.value)}
                                aria-invalid={Boolean(fieldErrors.latitude || fieldErrors.location)}
                                aria-describedby={[
                                    'store-location-help',
                                    missingLocation && 'store-location-warning',
                                    fieldErrors.location && 'store-location-error',
                                    fieldErrors.latitude && 'store-latitude-error',
                                ].filter(Boolean).join(' ')}
                                readOnly={saving}
                            />
                            {fieldErrors.latitude && (
                                <span id="store-latitude-error" role="alert">{fieldErrors.latitude}</span>
                            )}
                            <label htmlFor="store-longitude">Longitude</label>
                            <input
                                id="store-longitude"
                                name="longitude"
                                type="number"
                                min="-180"
                                max="180"
                                step="0.000001"
                                value={form.longitude}
                                onChange={(event) => updateField('longitude', event.target.value)}
                                aria-invalid={Boolean(fieldErrors.longitude || fieldErrors.location)}
                                aria-describedby={[
                                    'store-location-help',
                                    missingLocation && 'store-location-warning',
                                    fieldErrors.location && 'store-location-error',
                                    fieldErrors.longitude && 'store-longitude-error',
                                ].filter(Boolean).join(' ')}
                                readOnly={saving}
                            />
                            {fieldErrors.longitude && (
                                <span id="store-longitude-error" role="alert">{fieldErrors.longitude}</span>
                            )}
                            {fieldErrors.location && (
                                <span id="store-location-error" role="alert">{fieldErrors.location}</span>
                            )}
                            {hasValidLocation && (
                                <StoreLocationMap
                                    latitude={Number(form.latitude)}
                                    longitude={Number(form.longitude)}
                                    onChange={updateLocation}
                                    readOnly={saving}
                                />
                            )}
                        </fieldset>

                        <label htmlFor="store-pickup-delay">Délai de retrait en minutes</label>
                        <p id="store-pickup-delay-help">
                            Temps laissé au client pour venir retirer sa commande une fois prête.
                        </p>
                        <input
                            id="store-pickup-delay"
                            name="pickupExpiryDelayMin"
                            type="number"
                            min="1"
                            step="1"
                            value={form.pickupExpiryDelayMin}
                            onChange={(event) => updateField('pickupExpiryDelayMin', event.target.value)}
                            required
                            aria-invalid={Boolean(fieldErrors.pickupExpiryDelayMin)}
                            aria-describedby={[
                                'store-pickup-delay-help',
                                fieldErrors.pickupExpiryDelayMin && 'store-pickup-delay-error',
                            ].filter(Boolean).join(' ')}
                            readOnly={saving}
                        />
                        {fieldErrors.pickupExpiryDelayMin && (
                            <span id="store-pickup-delay-error" role="alert">
                                {fieldErrors.pickupExpiryDelayMin}
                            </span>
                        )}

                        <button type="submit" disabled={saving}>
                            {saving ? 'Enregistrement…' : 'Enregistrer le profil'}
                        </button>
                    </form>}
                    {isUpdate && (
                        <p>
                            <Link
                                to="/merchant/store/hours"
                                onClick={(event) => {
                                    if (hasUnsavedChanges
                                        && !window.confirm('Vos modifications ne sont pas enregistrées. Voulez-vous quitter cette page ?')) {
                                        event.preventDefault();
                                    }
                                }}
                            >
                                Gérer les horaires d’ouverture
                            </Link>
                        </p>
                    )}
                </>
            )}
        </section>
    );
}
