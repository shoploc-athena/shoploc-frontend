export async function searchAddresses(query, signal) {
    const url = new URL('https://data.geopf.fr/geocodage/search');
    url.searchParams.set('q', query.trim());
    url.searchParams.set('limit', '5');

    const response = await fetch(url.toString(), {
        signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
    });
    if (!response.ok) {
        throw new Error('La recherche d’adresse est indisponible. Vous pouvez saisir l’adresse manuellement.');
    }

    const body = await response.json();
    if (!Array.isArray(body?.features)) {
        throw new Error('Le service d’adresses a renvoyé une réponse invalide.');
    }

    return body.features.slice(0, 5).map((feature) => {
        const address = feature?.properties?.label;
        const coordinates = feature?.geometry?.coordinates;
        if (typeof address !== 'string' || !address.trim() || address.length > 255
            || feature?.geometry?.type !== 'Point' || !Array.isArray(coordinates)) {
            throw new Error('Le service d’adresses a renvoyé une suggestion invalide.');
        }

        const [longitude, latitude] = coordinates;
        if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
            || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
            throw new Error('Le service d’adresses a renvoyé des coordonnées invalides.');
        }

        return { address: address.trim(), latitude, longitude };
    });
}
