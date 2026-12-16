import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import StoreLocationMap from './StoreLocationMap';

const map = vi.hoisted(() => ({
    getZoom: vi.fn(() => 16),
    setView: vi.fn(),
}));

vi.mock('react-leaflet', () => ({
    MapContainer: ({ children }) => <div>{children}</div>,
    Marker: ({ position, draggable, eventHandlers, alt }) => (
        <button
            type="button"
            aria-label={alt}
            disabled={!draggable}
            data-position={position.join(',')}
            onClick={() => eventHandlers.dragend({
                target: { getLatLng: () => ({ lat: 50.6402248, lng: -3.0624514 }) },
            })}
        >
            Repère simulé
        </button>
    ),
    TileLayer: () => null,
    useMap: () => map,
    ZoomControl: ({ zoomInTitle, zoomOutTitle }) => (
        <><button type="button" aria-label={zoomInTitle}>+</button>
            <button type="button" aria-label={zoomOutTitle}>−</button></>
    ),
}));

beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
});

afterEach(() => vi.useRealTimers());

describe('StoreLocationMap', () => {
    it('recentre seulement après la dernière modification des coordonnées', () => {
        const { rerender } = render(
            <StoreLocationMap latitude={50} longitude={3} onChange={vi.fn()} />,
        );

        expect(screen.getByRole('region', { name: 'Carte de la position du commerce' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Position du commerce' }).dataset.position).toBe('50,3');
        expect(screen.getByRole('button', { name: 'Zoomer' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Dézoomer' })).toBeTruthy();

        map.getZoom.mockReturnValueOnce(12);
        act(() => vi.advanceTimersByTime(399));
        rerender(<StoreLocationMap latitude={48.85} longitude={2.35} onChange={vi.fn()} />);
        act(() => vi.advanceTimersByTime(399));
        expect(map.setView).not.toHaveBeenCalled();

        expect(screen.getByRole('button', { name: 'Position du commerce' }).dataset.position).toBe('48.85,2.35');
        act(() => vi.advanceTimersByTime(1));
        expect(map.setView).toHaveBeenCalledOnce();
        expect(map.setView).toHaveBeenLastCalledWith([48.85, 2.35], 12);
    });

    it('annule le recentrage en attente si la carte est retirée', () => {
        const { unmount } = render(
            <StoreLocationMap latitude={50} longitude={3} onChange={vi.fn()} />,
        );
        unmount();
        act(() => vi.advanceTimersByTime(400));
        expect(map.setView).not.toHaveBeenCalled();
    });

    it('transmet les coordonnées du repère à six décimales après son déplacement', () => {
        const onChange = vi.fn();
        render(<StoreLocationMap latitude={50} longitude={3} onChange={onChange} />);

        fireEvent.click(screen.getByRole('button', { name: 'Position du commerce' }));

        expect(onChange).toHaveBeenCalledOnce();
        expect(onChange).toHaveBeenCalledWith({
            latitude: '50.640225',
            longitude: '-3.062451',
        });
    });

    it('désactive puis réactive le déplacement selon le mode lecture seule', () => {
        const onChange = vi.fn();
        const { rerender } = render(
            <StoreLocationMap latitude={50} longitude={3} onChange={onChange} readOnly />,
        );
        const marker = screen.getByRole('button', { name: 'Position du commerce' });

        expect(marker.disabled).toBe(true);
        fireEvent.click(marker);
        expect(onChange).not.toHaveBeenCalled();

        rerender(<StoreLocationMap latitude={50} longitude={3} onChange={onChange} />);
        expect(marker.disabled).toBe(false);
        fireEvent.click(marker);
        expect(onChange).toHaveBeenCalledOnce();
    });
});
