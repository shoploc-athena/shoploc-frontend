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

    it.each([
        { claim: undefined, expected: false },
        { claim: false, expected: false },
        { claim: true, expected: true },
    ])('reads the pwd_change_required claim $claim as $expected', ({ claim, expected }) => {
        const token = makeToken({ role: 'ASSOCIATION', passwordChangeRequired: claim });

        expect(readSession(token).passwordChangeRequired).toBe(expected);
    });

    it('ignores a passwordChangeRequired claim: only the login response uses that name', () => {
        const token = makeToken({ role: 'ASSOCIATION' }).split('.');
        const claims = JSON.parse(atob(token[1].replaceAll('-', '+').replaceAll('_', '/')));
        token[1] = btoa(JSON.stringify({ ...claims, passwordChangeRequired: true }))
            .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');

        expect(readSession(token.join('.')).passwordChangeRequired).toBe(false);
    });

    it('rejects a pwd_change_required claim that is not a boolean', () => {
        const token = makeToken({ passwordChangeRequired: 'yes' });

        expect(() => readSession(token))
            .toThrow('La connexion a renvoyé un jeton invalide ou expiré.');
    });

    it('rejects an expired token', () => {
        const token = makeToken({ expiresInSeconds: -1 });

        expect(() => readSession(token))
            .toThrow('La connexion a renvoyé un jeton invalide ou expiré.');
    });
});
