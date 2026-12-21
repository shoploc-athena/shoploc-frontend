const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png']);

export function validateArticleImage(file) {
    if (file.size > MAX_IMAGE_BYTES) return 'Image trop lourde (2 Mo maximum).';
    if (!ACCEPTED_IMAGE_TYPES.has(file.type)) return 'Format non accepté (JPEG ou PNG).';
    return null;
}
