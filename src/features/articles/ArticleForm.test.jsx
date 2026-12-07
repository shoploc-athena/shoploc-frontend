import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { auditAccessibility } from '../../test/auditAccessibility';
import ArticleForm from './ArticleForm';

function renderForm(props = {}) {
    const onSubmit = vi.fn();
    return {
        onSubmit,
        ...render(<main><h1>Mes articles</h1><ArticleForm onSubmit={onSubmit} {...props} /></main>),
    };
}

function fillPriceAndName(price = '4,20') {
    fireEvent.change(screen.getByLabelText('Nom'), { target: { value: 'Pain' } });
    fireEvent.change(screen.getByLabelText('Prix en euros'), { target: { value: price } });
}

it('prépare la création d’un produit avec son stock et sa publication sans violation axe', async () => {
    const { onSubmit, container } = renderForm();
    fillPriceAndName();
    fireEvent.change(screen.getByLabelText('Stock initial'), { target: { value: '7' } });
    fireEvent.click(screen.getByLabelText('Visible dans le catalogue'));
    fireEvent.click(screen.getByRole('button', { name: 'Créer l’article' }));
    expect(onSubmit).toHaveBeenCalledWith({
        name: 'Pain', description: null, priceCents: 420,
        type: 'PRODUCT', initialStock: 7, published: true,
    });
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

it('prépare un service sans stock, même après avoir saisi un stock de produit', () => {
    const { onSubmit } = renderForm();
    fillPriceAndName('0,10');
    fireEvent.change(screen.getByLabelText('Stock initial'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'SERVICE' } });
    expect(screen.queryByLabelText('Stock initial')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Créer l’article' }));
    expect(onSubmit).toHaveBeenCalledWith({
        name: 'Pain', description: null, priceCents: 10, type: 'SERVICE', published: false,
    });
});

it('refuse trois décimales, annonce l’erreur et la relie au prix', async () => {
    const { onSubmit, container } = renderForm();
    fillPriceAndName('4,201');
    fireEvent.click(screen.getByRole('button', { name: 'Créer l’article' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('au maximum deux décimales');
    await waitFor(() => expect(document.activeElement).toBe(alert));
    const price = screen.getByLabelText('Prix en euros');
    expect(price.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(price.getAttribute('aria-describedby')).textContent)
        .toContain('au maximum deux décimales');
    expect(onSubmit).not.toHaveBeenCalled();
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

it.each(['-1', '1.5', '2147483648'])('refuse un stock initial invalide : %s', (value) => {
    const { onSubmit } = renderForm();
    fillPriceAndName();
    fireEvent.change(screen.getByLabelText('Stock initial'), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'Créer l’article' }));
    expect(screen.getByRole('alert').textContent).toContain('Le stock initial doit être un entier');
    expect(onSubmit).not.toHaveBeenCalled();
});

it('permet de corriger les champs obligatoires après un premier envoi vide', () => {
    const { onSubmit } = renderForm();
    fireEvent.click(screen.getByRole('button', { name: 'Créer l’article' }));
    expect(screen.getByRole('alert').textContent).toContain('Le nom doit contenir');
    expect(onSubmit).not.toHaveBeenCalled();
    fillPriceAndName();
    fireEvent.click(screen.getByRole('button', { name: 'Créer l’article' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
});

it('prépare une modification avec sa version, sans changer le type ni envoyer de stock initial', () => {
    const article = {
        id: 'article-id', name: 'Pain', description: 'Au levain',
        priceCents: 420, type: 'PRODUCT', published: true, version: 3,
    };
    const { onSubmit } = renderForm({ article });
    expect(screen.getByLabelText('Prix en euros').value).toBe('4,20');
    expect(screen.getByLabelText('Type').disabled).toBe(true);
    expect(screen.queryByLabelText('Stock initial')).toBeNull();
    fireEvent.click(screen.getByLabelText('Visible dans le catalogue'));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer les modifications' }));
    expect(onSubmit).toHaveBeenCalledWith({
        name: 'Pain', description: 'Au levain', priceCents: 420, published: false, version: 3,
    });
});

it('signale un nom déjà utilisé sur le champ et sans interpréter de HTML', async () => {
    const nameError = 'Ce nom est déjà utilisé : <strong>Pain</strong>';
    const { container } = renderForm({ nameError });
    expect(screen.getByRole('alert').textContent).toContain(nameError);
    const name = screen.getByLabelText('Nom');
    expect(name.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(name.getAttribute('aria-describedby')).textContent).toBe(nameError);
    expect(container.querySelector('strong')).toBeNull();
    expect((await auditAccessibility(container)).violations).toEqual([]);
});

it('annonce un enregistrement en cours et empêche un nouvel envoi', () => {
    const { onSubmit } = renderForm({ pending: true });
    expect(screen.getByRole('status').textContent).toBe('Enregistrement en cours…');
    expect(screen.getByRole('group').disabled).toBe(true);
    fireEvent.submit(screen.getByRole('form', { name: 'Créer un article' }));
    expect(onSubmit).not.toHaveBeenCalled();
});

it('annonce une erreur de sauvegarde fournie par le parent', () => {
    renderForm({ error: 'Le service est indisponible. Réessayez.' });
    expect(screen.getByRole('alert').textContent).toContain('Le service est indisponible');
});
