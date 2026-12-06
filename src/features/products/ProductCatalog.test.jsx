import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { auditAccessibility } from '../../test/auditAccessibility';
import ProductCatalog from './ProductCatalog';

const catalogStates = [
    {
        label: 'loading',
        status: 'loading',
        items: [],
        error: null,
        role: 'status',
        message: 'Chargement du catalogue…',
    },
    {
        label: 'empty',
        status: 'succeeded',
        items: [],
        error: null,
        role: 'status',
        message: 'Aucun produit disponible pour le moment.',
    },
    {
        label: 'error',
        status: 'failed',
        items: [],
        error: 'Service indisponible',
        role: 'alert',
        message: 'Erreur : Service indisponible',
    },
];

// Format des articles renvoyés par GET /api/products (store-service)
const products = [
    {
        id: 'a1', storeId: 's1', storeName: 'Maison Levain', name: 'Pain au levain', description: null,
        priceCents: 420, type: 'PRODUCT', inStock: true,
        images: [{ id: 'i1', url: '/api/articles/a1/images/i1' }, { id: 'i2', url: '/api/articles/a1/images/i2' }],
    },
    {
        id: 'a2', storeId: 's1', storeName: 'Maison Levain', name: 'Confiture de fraises', description: null,
        priceCents: 5, type: 'PRODUCT', inStock: false, images: [],
    },
    {
        id: 'a3', storeId: 's2', storeName: 'Atelier Sucré', name: 'Atelier pâtisserie', description: null,
        priceCents: 125000, type: 'SERVICE', inStock: true, images: [],
    },
];

describe('ProductCatalog', () => {
    it.each(catalogStates)('affiche l’état $label et ne présente aucune violation axe', async (state) => {
        const { container } = render(
            <main>
                <h1>Catalogue</h1>
                <ProductCatalog {...state} />
            </main>,
        );

        expect(screen.getByRole(state.role).textContent).toContain(state.message);
        const results = await auditAccessibility(container);
        expect(results.violations).toEqual([]);
    });

    it('affiche les produits sans violation axe quand le catalogue est chargé', async () => {
        const { container } = render(
            <main>
                <h1>Catalogue</h1>
                <ProductCatalog status="succeeded" items={products} error={null} />
            </main>,
        );

        // Explicite : list-style: none retire la sémantique de liste dans Safari / VoiceOver
        expect(screen.getByRole('list', { name: 'Produits du catalogue' }).getAttribute('role')).toBe('list');
        const [bread, jam, workshop] = screen.getAllByRole('listitem');
        expect(bread.textContent).toContain('Pain au levain : 4,20 €');
        expect(jam.textContent).toContain('Confiture de fraises : 0,05 €');
        expect(workshop.textContent).toContain('Atelier pâtisserie : 1 250,00 €');
        const results = await auditAccessibility(container);
        expect(results.violations).toEqual([]);
    });

    it('affiche la première image en chargement différé, avec une taille réservée et un texte alternatif vide', () => {
        const { container } = render(<ProductCatalog status="succeeded" items={products} error={null} />);

        const images = container.querySelectorAll('img');
        expect(images).toHaveLength(1);
        expect(images[0].getAttribute('src')).toBe('/api/articles/a1/images/i1');
        expect(images[0].getAttribute('alt')).toBe('');
        expect(images[0].getAttribute('loading')).toBe('lazy');
        expect(images[0].getAttribute('width')).toBe('96');
        expect(images[0].getAttribute('height')).toBe('96');
    });

    it('affiche un espace réservé neutre et masqué aux lecteurs d’écran quand le produit n’a pas d’image', () => {
        const { container } = render(<ProductCatalog status="succeeded" items={products} error={null} />);

        const placeholders = container.querySelectorAll('.product-image-placeholder');
        expect(placeholders).toHaveLength(2);
        placeholders.forEach((placeholder) => {
            expect(placeholder.getAttribute('aria-hidden')).toBe('true');
            expect(placeholder.textContent).toBe('');
        });
    });

    it('n’affiche que les images servies par l’API, jamais une adresse externe', () => {
        const { container } = render(
            <ProductCatalog
                status="succeeded"
                items={[
                    {
                        id: 'x', name: 'Image externe', priceCents: 100, inStock: true,
                        images: [
                            { id: 'e1', url: 'https://tracker.example/pixel.png' },
                            { id: 'e2', url: '//tracker.example/pixel.png' },
                        ],
                    },
                    {
                        id: 'y', name: 'Image locale en second', priceCents: 100, inStock: true,
                        images: [{ id: 'e3', url: 'http://tracker.example/a.png' }, { id: 'l1', url: '/api/articles/y/images/l1' }],
                    },
                ]}
                error={null}
            />,
        );

        const [external, local] = screen.getAllByRole('listitem');
        expect(external.querySelector('img')).toBeNull();
        expect(external.querySelector('.product-image-placeholder')).not.toBeNull();
        expect(local.querySelector('img').getAttribute('src')).toBe('/api/articles/y/images/l1');
        expect(container.innerHTML).not.toContain('tracker.example');
    });

    it('signale en texte uniquement les produits en rupture de stock', () => {
        render(<ProductCatalog status="succeeded" items={products} error={null} />);

        const [bread, jam, workshop] = screen.getAllByRole('listitem');
        expect(jam.textContent).toContain('En rupture de stock');
        expect(bread.textContent).not.toContain('rupture');
        expect(workshop.textContent).not.toContain('rupture');
    });

    it('n’interrompt pas l’affichage si un prix manque ou est invalide', () => {
        render(
            <ProductCatalog
                status="succeeded"
                items={[{ id: 'x', name: 'Produit sans prix' }, { id: 'y', name: 'Prix décimal', priceCents: 4.2 }]}
                error={null}
            />,
        );

        const [missing, decimal] = screen.getAllByRole('listitem');
        expect(missing.textContent).toContain('Produit sans prix : Prix non disponible');
        expect(decimal.textContent).toContain('Prix décimal : Prix non disponible');
    });
});
