import { formatPriceCents } from '../articles/prices';
import './ProductCatalog.css';

// Taille réservée pour l'image, pour que la liste ne bouge pas pendant le chargement
const IMAGE_SIZE = 96;

// Only images served by our API: an external address could be used to track visitors.
// "//host/..." is excluded too, since it starts with "/" but points to another site.
function firstApiImage(images) {
    return images?.find((image) => typeof image?.url === 'string' && image.url.startsWith('/api/'));
}

function displayPrice(priceCents) {
    return Number.isSafeInteger(priceCents) && priceCents >= 0
        ? formatPriceCents(priceCents)
        : 'Prix non disponible';
}

export default function ProductCatalog({ items, status, error }) {
    if (status === 'idle' || status === 'loading') {
        return <p role="status" aria-live="polite">Chargement du catalogue…</p>;
    }

    if (status === 'failed') {
        return <p role="alert">Erreur : {error}</p>;
    }

    if (items.length === 0) {
        return <p role="status">Aucun produit disponible pour le moment.</p>;
    }

    // role="list" : avec list-style: none, Safari / VoiceOver n'annonce plus la liste
    return (
        <ul role="list" aria-label="Produits du catalogue" className="product-catalog">
            {items.map((product) => {
                const image = firstApiImage(product.images);
                return (
                    <li key={product.id} className="product-card">
                        {/* Image décorative : le nom du produit est affiché à côté */}
                        {image ? (
                            <img
                                className="product-image"
                                src={image.url}
                                alt=""
                                loading="lazy"
                                width={IMAGE_SIZE}
                                height={IMAGE_SIZE}
                            />
                        ) : (
                            <div className="product-image product-image-placeholder" aria-hidden="true" />
                        )}
                        <div>
                            <p className="product-title">{product.name} : {displayPrice(product.priceCents)}</p>
                            {product.inStock === false && (
                                <p className="product-out-of-stock">En rupture de stock</p>
                            )}
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}
