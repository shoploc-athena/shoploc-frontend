import { describe, expect, it } from 'vitest';
import { validateArticleImage } from './articleImageValidation';

describe('validation des images d’article', () => {
    it.each(['image/png', 'image/jpeg'])('accepte %s à la limite de 2 Mo', (type) => {
        expect(validateArticleImage({ type, size: 2 * 1024 * 1024 })).toBeNull();
    });

    it('refuse une image dépassant 2 Mo', () => {
        expect(validateArticleImage({ type: 'image/png', size: 2 * 1024 * 1024 + 1 }))
            .toBe('Image trop lourde (2 Mo maximum).');
    });

    it.each(['image/gif', ''])('refuse le type %s', (type) => {
        expect(validateArticleImage({ type, size: 1 })).toBe('Format non accepté (JPEG ou PNG).');
    });
});
