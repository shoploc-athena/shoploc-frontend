import { useEffect, useId, useState } from 'react';
import { searchAddresses } from './addressSearch';

const MIN_QUERY_LENGTH = 3;

export default function AddressPicker({ address, onChange, onSelect, error, readOnly = false }) {
    const id = useId();
    const [query, setQuery] = useState('');
    const [suggestions, setSuggestions] = useState([]);
    const [activeIndex, setActiveIndex] = useState(-1);
    const [status, setStatus] = useState('idle');
    const [searchError, setSearchError] = useState('');
    const expanded = !readOnly && suggestions.length > 0;

    useEffect(() => {
        if (Array.from(query.trim()).length < MIN_QUERY_LENGTH || readOnly) return;

        const controller = new AbortController();
        let current = true;
        const timer = setTimeout(async () => {
            try {
                const results = await searchAddresses(query, controller.signal);
                if (!current) return;
                setSuggestions(results);
                setStatus(results.length ? 'ready' : 'empty');
            } catch {
                if (!current) return;
                setSearchError('La recherche d’adresse a échoué. Vous pouvez saisir l’adresse manuellement.');
                setStatus('error');
            }
        }, 300);

        return () => {
            current = false;
            clearTimeout(timer);
            controller.abort();
        };
    }, [query, readOnly]);

    function dismissSuggestions() {
        setQuery('');
        setSuggestions([]);
        setActiveIndex(-1);
        setStatus('idle');
        setSearchError('');
    }

    function changeAddress(event) {
        const value = event.target.value;
        const length = Array.from(value.trim()).length;
        onChange(value);
        setQuery(value);
        setSuggestions([]);
        setActiveIndex(-1);
        setStatus(length === 0 ? 'idle' : length < MIN_QUERY_LENGTH ? 'short' : 'loading');
        setSearchError('');
    }

    function selectSuggestion(suggestion) {
        onSelect({
            address: suggestion.address,
            latitude: suggestion.latitude.toFixed(6),
            longitude: suggestion.longitude.toFixed(6),
        });
        dismissSuggestions();
        setStatus('selected');
    }

    function navigateSuggestions(event) {
        if (readOnly || event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            dismissSuggestions();
        } else if (expanded && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
            event.preventDefault();
            setActiveIndex((previous) => {
                if (previous < 0) return event.key === 'ArrowDown' ? 0 : suggestions.length - 1;
                const direction = event.key === 'ArrowDown' ? 1 : -1;
                return (previous + direction + suggestions.length) % suggestions.length;
            });
        } else if (expanded && event.key === 'Enter' && activeIndex >= 0) {
            event.preventDefault();
            selectSuggestion(suggestions[activeIndex]);
        }
    }

    let message = '';
    if (!readOnly) {
        if (status === 'short') message = 'Saisissez au moins 3 caractères pour les suggestions.';
        if (status === 'loading') message = 'Recherche d’adresses…';
        if (status === 'ready') message = `${suggestions.length} suggestions. Utilisez les flèches puis Entrée pour choisir.`;
        if (status === 'empty') message = 'Aucune adresse trouvée. Vous pouvez saisir l’adresse manuellement.';
        if (status === 'selected') message = 'Adresse et coordonnées renseignées.';
    }

    return (
        <div className="address-picker">
            <label htmlFor={id}>Adresse</label>
            <input
                id={id}
                name="address"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={expanded}
                aria-controls={expanded ? `${id}-suggestions` : undefined}
                aria-activedescendant={expanded && activeIndex >= 0 ? `${id}-option-${activeIndex}` : undefined}
                aria-invalid={Boolean(error)}
                aria-describedby={[`${id}-help`, error && `${id}-error`].filter(Boolean).join(' ')}
                autoComplete="off"
                value={address}
                onChange={changeAddress}
                onKeyDown={navigateSuggestions}
                onBlur={dismissSuggestions}
                maxLength={255}
                required
                readOnly={readOnly}
            />
            <span id={`${id}-help`}>Choisissez une suggestion ou saisissez l’adresse manuellement.</span>
            {expanded && (
                <ul id={`${id}-suggestions`} role="listbox" aria-label="Adresses proposées">
                    {suggestions.map((suggestion, index) => (
                        <li
                            key={`${suggestion.address}-${index}`}
                            id={`${id}-option-${index}`}
                            role="option"
                            aria-selected={activeIndex === index}
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => selectSuggestion(suggestion)}
                        >
                            {suggestion.address}
                        </li>
                    ))}
                </ul>
            )}
            <span role="status">{message}</span>
            {!readOnly && status === 'error' && <span role="alert">{searchError}</span>}
            {error && <span id={`${id}-error`} role="alert">{error}</span>}
        </div>
    );
}
