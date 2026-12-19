export function readSession(token, now = Date.now()) {
    try {
        if (typeof token !== 'string' || token.split('.').length !== 3) {
            throw new Error('Invalid JWT');
        }
        const encoded = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
        const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
        const claims = JSON.parse(new TextDecoder().decode(bytes));
        if (!Number.isSafeInteger(claims.exp) || claims.exp * 1000 <= now
            || typeof claims.role !== 'string'
            || !Array.isArray(claims.permissions)
            || !claims.permissions.every((permission) => typeof permission === 'string')
            || (claims.pwd_change_required !== undefined
                && typeof claims.pwd_change_required !== 'boolean')) {
            throw new Error('Invalid claims');
        }
        return {
            token,
            role: claims.role,
            permissions: claims.permissions,
            expiresAt: claims.exp * 1000,
            // Restricted token (user-service writes the claim only when true):
            // only the password change is allowed until it is done
            passwordChangeRequired: claims.pwd_change_required === true,
            message: null,
        };
    } catch {
        // Decoding is for display only; services validate the signature and permissions.
        throw new Error('La connexion a renvoyé un jeton invalide ou expiré.');
    }
}
