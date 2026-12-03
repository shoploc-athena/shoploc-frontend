import { describe, expect, it } from 'vitest';
import { centsToEuro, euroToCents, formatPriceCents } from './prices';

describe('conversion exacte des prix', () => {
    it.each([
        ['4,20', 420], ['0,10', 10], ['4.20', 420], ['0', 0],
        ['12', 1200], ['1,5', 150], [' 4,20 ', 420],
        ['90071992547409,91', Number.MAX_SAFE_INTEGER],
    ])('convertit %s en %i centimes sans arrondi', (euros, cents) => {
        expect(euroToCents(euros)).toBe(cents);
    });

    it.each(['4,201', '0.001', '-1', '', '1,', '1e2', '4,2.0', 'NaN', 'Infinity', '1 000,00', 4.2, null])(
        'refuse un prix invalide (%#)',
        (value) => expect(() => euroToCents(value)).toThrow(),
    );

    it('refuse de perdre de la précision au-delà des entiers sûrs de JavaScript', () => {
        expect(() => euroToCents('90071992547409,92')).toThrow('trop élevé');
    });

    it.each([[420, '4,20'], [10, '0,10'], [0, '0,00'], [Number.MAX_SAFE_INTEGER, '90071992547409,91']])(
        'reconvertit %i centimes en saisie française %s',
        (cents, euros) => {
            expect(centsToEuro(cents)).toBe(euros);
            expect(euroToCents(centsToEuro(cents))).toBe(cents);
        },
    );

    it.each([-1, 1.5, '420', NaN, Number.MAX_SAFE_INTEGER + 1])(
        'refuse une valeur en centimes invalide (%#)',
        (value) => expect(() => centsToEuro(value)).toThrow(),
    );

    it('affiche la devise en français avec Intl sans perdre les derniers centimes', () => {
        expect(formatPriceCents(420)).toBe('4,20\u00a0€');
        expect(formatPriceCents(10)).toBe('0,10\u00a0€');
        expect(formatPriceCents(Number.MAX_SAFE_INTEGER))
            .toBe('90\u202f071\u202f992\u202f547\u202f409,91\u00a0€');
    });
});
