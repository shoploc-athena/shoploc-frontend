import { describe, expect, it } from 'vitest';
import { makeToken } from '../../test/authToken';
import { readSession } from './jwt';

describe('readSession', () => {
    it('returns the role, permissions and expiry of a valid token', () => {
        const token = makeToken({
            role: 'ASSOCIATION',
            permissions: ['VALIDATE_MERCHANTS'],
            expiresInSeconds: 900,
        });
        const exp = JSON.parse(atob(token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/'))).exp;

        const session = readSession(token);

        expect(session.token).toBe(token);
        expect(session.role).toBe('ASSOCIATION');
        expect(session.permissions).toEqual(['VALIDATE_MERCHANTS']);
        expect(session.expiresAt).toBe(exp * 1000);
        expect(session.expiresAt).toBeGreaterThan(Date.now());
    });

    it('rejects an expired token', () => {
        const token = makeToken({ expiresInSeconds: -1 });

        expect(() => readSession(token))
            .toThrow('La connexion a renvoyé un jeton invalide ou expiré.');
    });
});
