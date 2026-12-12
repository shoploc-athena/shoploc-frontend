const TIME_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function validateOpeningSlots(slots) {
    const errors = Array(slots.length).fill('');
    const validSlots = [];

    slots.forEach(({ openTime, closeTime }, index) => {
        if (index >= 4) {
            errors[index] = 'Quatre plages maximum par jour.';
        }

        if (typeof openTime !== 'string' || typeof closeTime !== 'string'
            || !TIME_PATTERN.test(openTime) || !TIME_PATTERN.test(closeTime)) {
            errors[index] ||= 'Renseignez une heure d’ouverture et une heure de fermeture valides.';
        } else if (closeTime <= openTime) {
            errors[index] ||= 'La fermeture doit être après l’ouverture.';
        } else {
            validSlots.push({ openTime, closeTime, index });
        }
    });

    for (let i = 0; i < validSlots.length; i += 1) {
        for (let j = i + 1; j < validSlots.length; j += 1) {
            const first = validSlots[i];
            const second = validSlots[j];
            if (first.openTime < second.closeTime && second.openTime < first.closeTime) {
                errors[first.index] ||= 'Les plages horaires ne doivent pas se chevaucher.';
                errors[second.index] ||= 'Les plages horaires ne doivent pas se chevaucher.';
            }
        }
    }

    return errors;
}
