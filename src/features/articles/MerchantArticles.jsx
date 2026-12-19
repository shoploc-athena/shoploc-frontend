import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import ArticleForm from './ArticleForm';
import ArticleImageUpload from './ArticleImageUpload';
import StockEditor from './StockEditor';
import { apiRequest, articlePath, jsonOptions, problemCode, readArticlePage, UNAVAILABLE } from './articleApi';
import { formatPriceCents } from './prices';
import './MerchantArticles.css';

export default function MerchantArticles() {
    const token = useSelector((state) => state.auth.token);
    return <ArticlesPage key={token} />;
}

function ArticlesPage() {
    const dispatch = useDispatch();
    const busy = useRef(false);
    const [store, setStore] = useState({ status: 'loading', id: null, error: null });
    const [storeAttempt, setStoreAttempt] = useState(0);
    const [page, setPage] = useState(0);
    const [reload, setReload] = useState(0);
    const [list, setList] = useState({ status: 'loading', items: [], totalPages: 0, error: null });
    const [editor, setEditor] = useState(null);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState(null);
    const [nameError, setNameError] = useState(null);
    const [notice, setNotice] = useState(null);

    useEffect(() => {
        let current = true;
        async function loadStore() {
            try {
                const response = await dispatch(apiRequest('/api/stores/mine'));
                if (!response.ok) {
                    if (response.status === 404) throw new Error('Commerce introuvable ou service de profil indisponible.');
                    throw new Error(UNAVAILABLE);
                }
                const body = await response.json();
                if (typeof body?.id !== 'string' || !body.id) throw new Error(UNAVAILABLE);
                if (current) setStore({ status: 'ready', id: body.id, error: null });
            } catch (error) {
                if (current) setStore({
                    status: 'error', id: null,
                    error: error?.message === 'Commerce introuvable ou service de profil indisponible.'
                        ? error.message : UNAVAILABLE,
                });
            }
        }
        loadStore();
        return () => { current = false; };
    }, [dispatch, storeAttempt]);

    useEffect(() => {
        if (!store.id) return undefined;
        let current = true;
        async function loadList() {
            try {
                const query = new URLSearchParams({ page: String(page), size: '20' });
                const response = await dispatch(apiRequest(`${articlePath(store.id)}?${query}`));
                if (!response.ok) throw new Error(UNAVAILABLE);
                const data = readArticlePage(await response.json());
                if (current) setList({ status: 'ready', ...data, error: null });
            } catch {
                if (current) setList({ status: 'error', items: [], totalPages: 0, error: UNAVAILABLE });
            }
        }
        loadList();
        return () => { current = false; };
    }, [dispatch, store.id, page, reload]);

    function refresh(nextPage = page) {
        setEditor(null);
        setFormError(null);
        setNameError(null);
        setList({ status: 'loading', items: [], totalPages: 0, error: null });
        if (nextPage !== page) setPage(nextPage);
        else setReload((value) => value + 1);
    }

    function begin() {
        if (busy.current) return false;
        busy.current = true;
        setSaving(true);
        return true;
    }

    function end() {
        busy.current = false;
        setSaving(false);
    }

    async function saveArticle(payload, article = null) {
        if (!begin()) return;
        setFormError(null);
        setNameError(null);
        setNotice(null);
        try {
            const response = await dispatch(apiRequest(
                articlePath(store.id, article?.id), jsonOptions(article ? 'PUT' : 'POST', payload),
            ));
            if (response.status === 409) {
                const code = await problemCode(response);
                if (code === 'ARTICLE_NAME_ALREADY_USED') {
                    if (editor) setNameError('Ce nom est déjà utilisé dans votre commerce.');
                    else setNotice({ error: true, text: 'Ce nom est déjà utilisé dans votre commerce.' });
                    return;
                }
                if (code === 'STALE_ARTICLE_VERSION') {
                    const message = 'Cet article a changé. Rechargez la liste avant de réessayer.';
                    if (editor) setFormError(message);
                    else setNotice({ error: true, text: message });
                    return;
                }
            }
            if (!response.ok) throw new Error(UNAVAILABLE);
            setNotice({ error: false, text: 'L’article a été enregistré.' });
            refresh(article ? page : 0);
        } catch {
            if (editor) setFormError(UNAVAILABLE);
            else setNotice({ error: true, text: UNAVAILABLE });
        } finally {
            end();
        }
    }

    function retryStore() {
        setStore({ status: 'loading', id: null, error: null });
        setStoreAttempt((value) => value + 1);
    }

    return (
        <section className="merchant-articles" aria-labelledby="merchant-articles-title">
            <h1 id="merchant-articles-title">Mes articles</h1>
            <p className="merchant-articles-intro">Gérez vos produits, services et stocks en un seul endroit.</p>
            {(store.status === 'loading' || (store.status === 'ready' && list.status === 'loading'))
                && <p role="status">Chargement des articles…</p>}
            {store.status === 'error' && (
                <div role="alert"><p>{store.error}</p><button type="button" onClick={retryStore}>Réessayer</button></div>
            )}
            {store.status === 'ready' && list.status === 'error' && (
                <div role="alert"><p>{list.error}</p><button type="button" onClick={() => refresh()}>Réessayer</button></div>
            )}
            {store.status === 'ready' && list.status === 'ready' && (
                <>
                    {notice && <p role={notice.error ? 'alert' : 'status'}>{notice.text}</p>}
                    <div className="merchant-articles-toolbar">
                        <button className="article-button-primary" type="button" disabled={saving || Boolean(editor)} onClick={() => {
                            setEditor({ article: null }); setFormError(null); setNameError(null); setNotice(null);
                        }}>Ajouter un article</button>
                        <button type="button" disabled={saving} onClick={() => refresh()}>Recharger la liste</button>
                    </div>
                    {editor && (
                        <ArticleForm key={editor.article?.id ?? 'new'} article={editor.article}
                            onSubmit={(payload) => saveArticle(payload, editor.article)}
                            onCancel={() => { setEditor(null); setFormError(null); setNameError(null); }}
                            pending={saving} error={formError} nameError={nameError} />
                    )}
                    {list.items.length === 0 ? (
                        <p role="status">Vous n’avez pas encore d’article. Ajoutez votre premier produit.</p>
                    ) : (
                        <div className="merchant-articles-table-wrap" role="region"
                            aria-label="Liste des articles, défilement horizontal" tabIndex={0}>
                        <table>
                            <caption>Articles du commerce</caption>
                            <thead><tr><th scope="col">Nom</th><th scope="col">Type</th><th scope="col">Prix</th>
                                <th scope="col">État</th><th scope="col">Disponible</th><th scope="col">Réservé</th>
                                <th scope="col">Actions</th></tr></thead>
                            <tbody>{list.items.map((article) => (
                                <tr key={article.id}>
                                    <th scope="row">{article.name}</th>
                                    <td>{article.type === 'PRODUCT' ? 'Produit' : 'Service'}</td>
                                    <td>{formatPriceCents(article.priceCents)}</td>
                                    <td><span className={`article-state ${article.published ? 'article-state-published' : ''}`}>
                                        {article.published ? 'Publié' : 'Non publié'}
                                    </span></td>
                                    <td>{article.type === 'PRODUCT' ? article.availableQuantity : '—'}</td>
                                    <td>{article.type === 'PRODUCT' ? article.reservedQuantity : '—'}</td>
                                    <td><div className="article-actions">
                                        <button type="button" disabled={saving || Boolean(editor)} aria-label={`Modifier ${article.name}`}
                                            onClick={() => { setEditor({ article }); setFormError(null); setNameError(null); setNotice(null); }}>Modifier</button>
                                        <ArticleImageUpload storeId={store.id} article={article}
                                            disabled={saving || Boolean(editor)} begin={begin} end={end} />
                                        {article.published && (
                                            <button type="button" disabled={saving || Boolean(editor)} aria-label={`Retirer ${article.name} du catalogue`}
                                                onClick={() => saveArticle({
                                                    name: article.name, description: article.description,
                                                    priceCents: article.priceCents, published: false, version: article.version,
                                                }, article)}>Retirer du catalogue</button>
                                        )}
                                        {article.type === 'PRODUCT' && <StockEditor storeId={store.id} article={article}
                                            disabled={saving || Boolean(editor)} begin={begin} end={end} onUpdated={() => {
                                            setNotice({ error: false, text: 'Le stock a été mis à jour.' }); refresh();
                                        }} />}
                                    </div></td>
                                </tr>
                            ))}</tbody>
                        </table>
                        </div>
                    )}
                    {list.totalPages > 1 && (
                        <nav className="merchant-articles-pagination" aria-label="Pagination">
                            <button type="button" disabled={page === 0 || saving || Boolean(editor)} onClick={() => refresh(page - 1)}>Précédent</button>
                            <span>Page {page + 1} sur {list.totalPages}</span>
                            <button type="button" disabled={page + 1 >= list.totalPages || saving || Boolean(editor)} onClick={() => refresh(page + 1)}>Suivant</button>
                        </nav>
                    )}
                </>
            )}
        </section>
    );
}
