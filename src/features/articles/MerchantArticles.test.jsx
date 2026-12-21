import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../../App';
import { createAppStore } from '../../app/store';
import { auditAccessibility } from '../../test/auditAccessibility';
import { makeToken } from '../../test/authToken';
import { SESSION_EXPIRED, signedIn } from '../auth/authSlice';
import ArticleImageUpload from './ArticleImageUpload';

const BASE = '/api/stores/store-1/articles';
const PAGE = `${BASE}?page=0&size=20`;
const product = {
    id: 'product-1', storeId: 'store-1', name: 'Pain', description: null, priceCents: 420,
    type: 'PRODUCT', published: true, version: 3, availableQuantity: 4, reservedQuantity: 2,
};
const service = {
    id: 'service-1', storeId: 'store-1', name: 'Livraison', description: null, priceCents: 10,
    type: 'SERVICE', published: false, version: 1, availableQuantity: null, reservedQuantity: null,
};

function answer(status, body) {
    return { status, ok: status >= 200 && status < 300, json: async () => body };
}

function page(items, totalPages = 1) {
    return { content: items.map((item) => ({ ...item })), page: { totalPages } };
}

function setup(handler, role = 'MERCHANT', mine = () => answer(200, { id: 'store-1' })) {
    const fetchMock = vi.fn(async (path, options = {}) => {
        if (path === '/api/stores/mine') return mine();
        return handler(path, options);
    });
    vi.stubGlobal('fetch', fetchMock);
    window.history.replaceState(null, '', '/merchant/articles');
    const store = createAppStore();
    store.dispatch(signedIn(makeToken({ role })));
    const rendered = render(<Provider store={store}><App /></Provider>);
    return { ...rendered, fetchMock };
}

function calls(mock, path, method = 'GET') {
    return mock.mock.calls.filter(([url, options]) => url === path && (options.method ?? 'GET') === method);
}

function fillArticle(name, price) {
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: name } });
    fireEvent.change(screen.getByLabelText('Prix en euros'), { target: { value: price } });
}

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
});

it('charge la liste privée et affiche les stocks, les états et les prix sans violation axe', async () => {
    const { fetchMock, container } = setup((path) => {
        if (path === PAGE) return answer(200, page([product, service]));
        throw new Error(`Unexpected request: ${path}`);
    });
    const table = await screen.findByRole('table', { name: 'Articles du commerce' });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(rows[1].textContent).toContain('Publié');
    expect(rows[1].textContent).toContain('4,20');
    expect(rows[1].textContent).toContain('4');
    expect(rows[1].textContent).toContain('2');
    expect(within(rows[1]).getByRole('button', { name: 'Modifier le stock de Pain' }).textContent).toBe('Stock');
    expect(rows[2].textContent).toContain('Non publié');
    expect(within(rows[2]).getAllByText('—')).toHaveLength(2);
    expect(calls(fetchMock, '/api/stores/mine')[0][1].headers.get('Authorization')).toMatch(/^Bearer /);
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

it('envoie une image valide en multipart pour l’article choisi', async () => {
    const imagePath = `${BASE}/service-1/images`;
    const { fetchMock, container } = setup((path, options) => {
        if (path === PAGE) return answer(200, page([product, service]));
        if (path === imagePath && options.method === 'POST') return answer(201, { id: 'image-1' });
        throw new Error(`Unexpected request: ${path}`);
    });
    await screen.findByRole('rowheader', { name: 'Livraison' });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une image à Livraison' }));
    const form = screen.getByRole('form', { name: 'Envoi d’image pour Livraison' });
    expect(within(form).getByRole('status')).toBeTruthy();
    const file = new File(['image'], 'photo.png', { type: 'image/png' });
    fireEvent.change(within(form).getByLabelText('Image pour Livraison'), { target: { files: [file] } });
    fireEvent.submit(form);

    expect(await within(form).findByText('Image ajoutée.')).toBeTruthy();
    const [, options] = calls(fetchMock, imagePath, 'POST')[0];
    expect(options.body.get('file')).toBe(file);
    expect(options.headers.get('Authorization')).toMatch(/^Bearer /);
    expect(options.headers.get('Content-Type')).toBeNull();
    expect(within(form).getByText(/images existantes ne peuvent pas encore/)).toBeTruthy();
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

it('refuse les fichiers invalides sans appeler le serveur', async () => {
    const imagePath = `${BASE}/product-1/images`;
    const { fetchMock } = setup((path) => {
        if (path === PAGE) return answer(200, page([product]));
        throw new Error(`Unexpected request: ${path}`);
    });
    await screen.findByRole('rowheader', { name: 'Pain' });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une image à Pain' }));
    const form = screen.getByRole('form', { name: 'Envoi d’image pour Pain' });
    const input = within(form).getByLabelText('Image pour Pain');
    fireEvent.submit(form);
    expect(within(form).getByRole('alert').textContent).toContain('Sélectionnez une image.');
    fireEvent.change(input, { target: { files: [new File(['gif'], 'photo.gif', { type: 'image/gif' })] } });
    fireEvent.submit(form);
    expect(within(form).getByRole('alert').textContent).toContain('Format non accepté (JPEG ou PNG).');
    fireEvent.change(input, { target: { files: [new File([new Uint8Array(2 * 1024 * 1024 + 1)], 'photo.png', { type: 'image/png' })] } });
    fireEvent.submit(form);
    expect(within(form).getByRole('alert').textContent).toContain('Image trop lourde (2 Mo maximum).');
    expect(calls(fetchMock, imagePath, 'POST')).toHaveLength(0);
});

it('oublie le fichier sélectionné à la fermeture du formulaire', async () => {
    const imagePath = `${BASE}/product-1/images`;
    const { fetchMock } = setup((path) => {
        if (path === PAGE) return answer(200, page([product]));
        throw new Error(`Unexpected request: ${path}`);
    });
    await screen.findByRole('rowheader', { name: 'Pain' });
    const toggle = screen.getByRole('button', { name: 'Ajouter une image à Pain' });
    fireEvent.click(toggle);
    fireEvent.change(screen.getByLabelText('Image pour Pain'), {
        target: { files: [new File(['image'], 'photo.jpg', { type: 'image/jpeg' })] },
    });
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    const form = screen.getByRole('form', { name: 'Envoi d’image pour Pain' });
    expect(within(form).getByLabelText('Image pour Pain').files).toHaveLength(0);
    fireEvent.submit(form);
    expect(within(form).getByRole('alert').textContent).toBe('Sélectionnez une image.');
    expect(calls(fetchMock, imagePath, 'POST')).toHaveLength(0);
});

it('signale une session expirée sans avertissement de doublon', async () => {
    const api = vi.fn().mockRejectedValue(new Error(SESSION_EXPIRED));
    const store = configureStore({
        reducer: (state = {}) => state,
        middleware: (getDefaultMiddleware) => getDefaultMiddleware({ thunk: { extraArgument: { api } } }),
    });
    render(
        <Provider store={store}>
            <ArticleImageUpload storeId="store-1" article={product} disabled={false} begin={() => true} end={() => {}} />
        </Provider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une image à Pain' }));
    fireEvent.change(screen.getByLabelText('Image pour Pain'), {
        target: { files: [new File(['image'], 'photo.jpg', { type: 'image/jpeg' })] },
    });
    fireEvent.submit(screen.getByRole('form', { name: 'Envoi d’image pour Pain' }));
    expect((await screen.findByRole('alert')).textContent).toBe(SESSION_EXPIRED);
});

it('signale la limite du serveur et les envois au résultat incertain', async () => {
    const imagePath = `${BASE}/product-1/images`;
    let attempts = 0;
    const { fetchMock } = setup((path, options) => {
        if (path === PAGE) return answer(200, page([product]));
        if (path === imagePath && options.method === 'POST') {
            attempts += 1;
            if (attempts === 1) return answer(409);
            throw new Error('offline');
        }
        throw new Error(`Unexpected request: ${path}`);
    });
    await screen.findByRole('rowheader', { name: 'Pain' });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une image à Pain' }));
    const form = screen.getByRole('form', { name: 'Envoi d’image pour Pain' });
    fireEvent.change(within(form).getByLabelText('Image pour Pain'), {
        target: { files: [new File(['image'], 'photo.jpg', { type: 'image/jpeg' })] },
    });
    fireEvent.submit(form);
    expect((await within(form).findByRole('alert')).textContent).toContain('limite de trois images');
    await waitFor(() => expect(within(form).getByRole('button', { name: 'Envoyer l’image' }).disabled).toBe(false));
    fireEvent.submit(form);
    await waitFor(() => expect(within(form).getByRole('alert').textContent).toContain('Réessayer risque de créer un doublon.'));
    expect(within(form).getByRole('alert').textContent).toContain('ne peuvent pas encore être consultées ou supprimées ici');
    expect(within(form).queryByText('Image ajoutée.')).toBeNull();
    expect(calls(fetchMock, imagePath, 'POST')).toHaveLength(2);
});

it.each([
    [403, 'Vous n’êtes pas autorisé'],
    [404, 'Article introuvable. Rechargez la page'],
    [413, 'Image trop lourde (2 Mo maximum).'],
    [415, 'Format non accepté (JPEG ou PNG).'],
    [500, 'Envoi non confirmé : l’image a peut-être été ajoutée.'],
])('affiche un message adapté à la réponse HTTP %i lors de l’envoi', async (status, expected) => {
    const imagePath = `${BASE}/product-1/images`;
    setup((path, options) => {
        if (path === PAGE) return answer(200, page([product]));
        if (path === imagePath && options.method === 'POST') return answer(status, {});
        throw new Error(`Unexpected request: ${path}`);
    });
    await screen.findByRole('rowheader', { name: 'Pain' });
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter une image à Pain' }));
    const form = screen.getByRole('form', { name: 'Envoi d’image pour Pain' });
    fireEvent.change(within(form).getByLabelText('Image pour Pain'), {
        target: { files: [new File(['image'], 'photo.jpg', { type: 'image/jpeg' })] },
    });
    fireEvent.submit(form);
    expect((await within(form).findByRole('alert')).textContent).toContain(expected);
});

it('crée un produit puis un service, avec des centimes exacts et sans stock pour le service', async () => {
    const items = [];
    const { fetchMock } = setup((path, options) => {
        if (path === PAGE) return answer(200, page(items));
        if (path === BASE && options.method === 'POST') {
            const body = JSON.parse(options.body);
            items.push({ ...(body.type === 'PRODUCT' ? product : service), ...body });
            return answer(201, body);
        }
        throw new Error(`Unexpected request: ${path}`);
    });
    expect(await screen.findByText('Vous n’avez pas encore d’article. Ajoutez votre premier produit.')).toBeDefined();
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un article' }));
    fillArticle('Pain', '4,20');
    fireEvent.change(screen.getByLabelText('Stock initial'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer l’article' }));
    await screen.findByRole('rowheader', { name: 'Pain' });
    await screen.findByText('L’article a été enregistré.');

    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un article' }));
    fillArticle('Livraison', '0,10');
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'SERVICE' } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer l’article' }));
    await screen.findByRole('rowheader', { name: 'Livraison' });

    const posted = calls(fetchMock, BASE, 'POST').map(([, options]) => JSON.parse(options.body));
    expect(posted).toEqual([
        { name: 'Pain', description: null, priceCents: 420, type: 'PRODUCT', published: false, initialStock: 4 },
        { name: 'Livraison', description: null, priceCents: 10, type: 'SERVICE', published: false },
    ]);
});

it('signale un nom déjà utilisé sur le champ et ne ferme pas le formulaire', async () => {
    setup((path, options) => {
        if (path === PAGE) return answer(200, page([]));
        if (path === BASE && options.method === 'POST') return answer(409, { code: 'ARTICLE_NAME_ALREADY_USED' });
        throw new Error(`Unexpected request: ${path}`);
    });
    await screen.findByText('Vous n’avez pas encore d’article. Ajoutez votre premier produit.');
    fireEvent.click(screen.getByRole('button', { name: 'Ajouter un article' }));
    fillArticle('Pain', '4,20');
    fireEvent.click(screen.getByRole('button', { name: 'Créer l’article' }));
    const field = screen.getByLabelText('Nom');
    await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'));
    expect(document.getElementById(field.getAttribute('aria-describedby')).textContent).toContain('déjà utilisé');
});

it('dépublie avec la version de l’article et recharge la liste', async () => {
    let current = product;
    const { fetchMock } = setup((path, options) => {
        if (path === PAGE) return answer(200, page([current]));
        if (path === `${BASE}/product-1` && options.method === 'PUT') {
            current = { ...product, published: false, version: 4 };
            return answer(200, current);
        }
        throw new Error(`Unexpected request: ${path}`);
    });
    await screen.findByRole('rowheader', { name: 'Pain' });
    fireEvent.click(screen.getByRole('button', { name: 'Retirer Pain du catalogue' }));
    expect(await screen.findByText('Non publié')).toBeDefined();
    expect(JSON.parse(calls(fetchMock, `${BASE}/product-1`, 'PUT')[0][1].body)).toEqual({
        name: 'Pain', description: null, priceCents: 420, published: false, version: 3,
    });
});

it('modifie et publie un service avec sa version', async () => {
    let current = service;
    const { fetchMock } = setup((path, options) => {
        if (path === PAGE) return answer(200, page([current]));
        if (path === `${BASE}/service-1` && options.method === 'PUT') {
            current = { ...service, ...JSON.parse(options.body), version: 2 };
            return answer(200, current);
        }
        throw new Error(`Unexpected request: ${path}`);
    });
    await screen.findByRole('rowheader', { name: 'Livraison' });
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Livraison' }));
    fireEvent.change(screen.getByLabelText('Prix en euros'), { target: { value: '1,20' } });
    fireEvent.click(screen.getByLabelText('Visible dans le catalogue'));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));
    expect(await screen.findByText('Publié')).toBeDefined();
    expect(JSON.parse(calls(fetchMock, `${BASE}/service-1`, 'PUT')[0][1].body)).toEqual({
        name: 'Livraison', description: null, priceCents: 120, published: true, version: 1,
    });
});

it('explique un conflit de version d’article et permet de recharger', async () => {
    setup((path, options) => {
        if (path === PAGE) return answer(200, page([product]));
        if (path === `${BASE}/product-1` && options.method === 'PUT') {
            return answer(409, { code: 'STALE_ARTICLE_VERSION' });
        }
        throw new Error(`Unexpected request: ${path}`);
    });
    await screen.findByRole('rowheader', { name: 'Pain' });
    fireEvent.click(screen.getByRole('button', { name: 'Modifier Pain' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Cet article a changé');
    fireEvent.click(screen.getByRole('button', { name: 'Recharger la liste' }));
    await screen.findByRole('rowheader', { name: 'Pain' });
    expect(screen.queryByRole('form', { name: 'Modifier l’article' })).toBeNull();
});

it('utilise la version du stock, explique un conflit et recharge avant une nouvelle mise à jour', async () => {
    let version = 9;
    let available = 4;
    const stockPath = `${BASE}/product-1/stock`;
    const { fetchMock, container } = setup((path, options) => {
        if (path === PAGE) return answer(200, page([{ ...product, availableQuantity: available }]));
        if (path === stockPath && !options.method) {
            return answer(200, { articleId: 'product-1', version, availableQuantity: available, reservedQuantity: 2 });
        }
        if (path === stockPath && options.method === 'PUT') {
            if (version === 9) {
                version = 10;
                available = 3;
                return answer(409, { code: 'STALE_STOCK_VERSION' });
            }
            available = JSON.parse(options.body).availableQuantity;
            return answer(200, { articleId: 'product-1', version: 11, availableQuantity: available, reservedQuantity: 2 });
        }
        throw new Error(`Unexpected request: ${path}`);
    });
    await screen.findByRole('rowheader', { name: 'Pain' });
    fireEvent.click(screen.getByRole('button', { name: 'Modifier le stock de Pain' }));
    let quantity = await screen.findByLabelText('Stock disponible de Pain');
    fireEvent.change(quantity, { target: { value: '8' } });
    fireEvent.change(quantity, { target: { value: '-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mettre à jour le stock de Pain' }));
    expect(screen.getByRole('alert').textContent).toContain('Le stock doit être un entier');
    expect(calls(fetchMock, stockPath, 'PUT')).toHaveLength(0);
    fireEvent.change(quantity, { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mettre à jour le stock de Pain' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Le stock a changé');
    expect((await auditAccessibility(container)).violations).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Recharger le stock' }));
    quantity = await screen.findByLabelText('Stock disponible de Pain');
    expect(quantity.value).toBe('3');
    fireEvent.change(quantity, { target: { value: '8' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mettre à jour le stock de Pain' }));
    expect(await screen.findByText('Le stock a été mis à jour.')).toBeDefined();
    const updates = calls(fetchMock, stockPath, 'PUT').map(([, options]) => JSON.parse(options.body));
    expect(updates).toEqual([{ availableQuantity: 8, version: 9 }, { availableQuantity: 8, version: 10 }]);
});

it('pagine la liste et signale les erreurs de chargement', async () => {
    let attempts = 0;
    setup((path) => {
        if (path === PAGE) return answer(200, page([product], 2));
        if (path === `${BASE}?page=1&size=20`) {
            attempts += 1;
            return attempts === 1 ? answer(503, {}) : answer(200, page([service], 2));
        }
        throw new Error(`Unexpected request: ${path}`);
    });
    await screen.findByRole('rowheader', { name: 'Pain' });
    fireEvent.click(screen.getByRole('button', { name: 'Suivant' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Le service est indisponible');
    fireEvent.click(within(alert).getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('rowheader', { name: 'Livraison' })).toBeDefined();
    expect(screen.getByRole('navigation', { name: 'Pagination' }).textContent).toContain('Page 2 sur 2');
});

it('signale un commerce introuvable sans appeler la liste', async () => {
    const { fetchMock } = setup(() => { throw new Error('Unexpected request'); }, 'MERCHANT', () => answer(404, {}));
    expect((await screen.findByRole('alert')).textContent).toContain('Commerce introuvable');
    expect(calls(fetchMock, PAGE)).toHaveLength(0);
});

it('ne charge pas les articles pour un compte association', async () => {
    const { fetchMock } = setup(() => { throw new Error('Unexpected request'); }, 'ASSOCIATION');
    expect(await screen.findByRole('heading', { name: 'Accès non autorisé' })).toBeDefined();
    expect(fetchMock).not.toHaveBeenCalled();
});
