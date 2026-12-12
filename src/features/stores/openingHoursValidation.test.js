import { describe, expect, it } from 'vitest';
import { validateOpeningSlots } from './openingHoursValidation';

describe('validation des horaires d’une journée', () => {
    it('accepte une journée fermée ou deux plages distinctes', () => {
        expect(validateOpeningSlots([])).toEqual([]);
        expect(validateOpeningSlots([
            { openTime: '09:00', closeTime: '12:00' },
            { openTime: '13:00', closeTime: '18:00' },
        ])).toEqual(['', '']);
    });

    it('accepte des plages consécutives, même saisies dans le désordre', () => {
        expect(validateOpeningSlots([
            { openTime: '12:00', closeTime: '18:00' },
            { openTime: '09:00', closeTime: '12:00' },
        ])).toEqual(['', '']);
    });

    it.each([
        ['', '12:00'],
        ['09:00', ''],
        ['24:00', '25:00'],
        ['9:00', '12:00'],
    ])('refuse les heures incomplètes ou invalides (%s, %s)', (openTime, closeTime) => {
        expect(validateOpeningSlots([{ openTime, closeTime }])[0]).toMatch(/valides/);
    });

    it.each([['12:00', '12:00'], ['17:00', '09:00']])(
        'refuse une fermeture non postérieure à l’ouverture (%s, %s)',
        (openTime, closeTime) => {
            expect(validateOpeningSlots([{ openTime, closeTime }])[0]).toMatch(/fermeture.*après/);
        },
    );

    it('signale les deux plages en chevauchement, même si l’une englobe l’autre', () => {
        const errors = validateOpeningSlots([
            { openTime: '10:00', closeTime: '11:00' },
            { openTime: '09:00', closeTime: '12:00' },
            { openTime: '13:00', closeTime: '18:00' },
        ]);
        expect(errors[0]).toMatch(/chevaucher/);
        expect(errors[1]).toMatch(/chevaucher/);
        expect(errors[2]).toBe('');
    });

    it('refuse une cinquième plage', () => {
        const slots = Array.from({ length: 5 }, (_, hour) => ({
            openTime: `0${hour}:00`,
            closeTime: `0${hour}:30`,
        }));
        expect(validateOpeningSlots(slots)[4]).toMatch(/Quatre plages maximum/);
    });
});
