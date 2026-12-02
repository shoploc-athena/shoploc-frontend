// Builds an unsigned test JWT. No secret: the front end never verifies the signature.
function base64Url(value) {
    return btoa(JSON.stringify(value)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export function makeToken({ sub = 'user-1', role = 'MERCHANT', permissions = [], expiresInSeconds = 900 } = {}) {
    const exp = Math.floor(Date.now() / 1000) + expiresInSeconds;
    return `${base64Url({ alg: 'HS256', typ: 'JWT' })}.${base64Url({ sub, role, permissions, exp })}.fake-signature`;
}
