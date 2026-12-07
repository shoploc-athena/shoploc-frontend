export const UNAVAILABLE = 'Le service est indisponible. Veuillez réessayer.';

export function apiRequest(path, options) {
    return (_dispatch, _getState, { api }) => api(path, options);
}

export function articlePath(storeId, articleId) {
    const base = `/api/stores/${encodeURIComponent(storeId)}/articles`;
    return articleId ? `${base}/${encodeURIComponent(articleId)}` : base;
}

export async function problemCode(response) {
    const problem = await response.json();
    return problem?.code;
}

export function jsonOptions(method, body) {
    return {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    };
}

export function readArticlePage(body) {
    const totalPages = body?.page?.totalPages ?? body?.totalPages;
    if (!Array.isArray(body?.content) || !Number.isInteger(totalPages) || totalPages < 0
        || !body.content.every((article) => (
            typeof article.id === 'string' && typeof article.name === 'string'
            && (article.type === 'PRODUCT' || article.type === 'SERVICE')
            && Number.isSafeInteger(article.priceCents) && article.priceCents >= 0
            && typeof article.published === 'boolean'
            && Number.isInteger(article.version) && article.version >= 0
            && (article.type === 'SERVICE'
                || (Number.isInteger(article.availableQuantity) && article.availableQuantity >= 0
                    && Number.isInteger(article.reservedQuantity) && article.reservedQuantity >= 0))
        ))) {
        throw new Error('Réponse de la liste des articles invalide.');
    }
    return { items: body.content, totalPages };
}
