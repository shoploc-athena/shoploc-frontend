const EURO_FORMAT = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });

export function euroToCents(value) {
    if (typeof value !== 'string' || !/^\d+(?:[,.]\d{1,2})?$/.test(value.trim())) {
        throw new TypeError('Saisissez un prix positif ou nul avec au maximum deux décimales.');
    }
    const [euros, fraction = ''] = value.trim().replace(',', '.').split('.');
    const cents = BigInt(euros) * 100n + BigInt(fraction.padEnd(2, '0'));
    if (cents > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new RangeError('Le prix est trop élevé.');
    }
    return Number(cents);
}

export function centsToEuro(cents) {
    if (!Number.isSafeInteger(cents) || cents < 0) {
        throw new RangeError('Le prix en centimes doit être un entier positif ou nul représentable exactement.');
    }
    const digits = String(cents).padStart(3, '0');
    return `${digits.slice(0, -2)},${digits.slice(-2)}`;
}

export function formatPriceCents(cents) {
    return EURO_FORMAT.format(centsToEuro(cents).replace(',', '.'));
}
