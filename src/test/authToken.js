// Builds an unsigned test JWT. No secret: the front end never verifies the signature.
function base64Url(value) {
    return btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

// passwordChangeRequired: added as the pwd_change_required claim only when given (restricted token)
export function makeToken({
    sub = 'user-1', role = 'MERCHANT', permissions = [], expiresInSeconds = 900, passwordChangeRequired,
} = {}) {
    const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const claims = { sub, role, permissions, exp };
    if (passwordChangeRequired !== undefined) claims.pwd_change_required = passwordChangeRequired;
    return `${base64Url({ alg: 'HS256', typ: 'JWT' })}.${base64Url(claims)}.fake-signature`;
}
