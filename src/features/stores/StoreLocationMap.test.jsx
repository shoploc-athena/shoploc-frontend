import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import StoreLocationMap from './StoreLocationMap';

const map = vi.hoisted(() => ({
    getZoom: vi.fn(() => 16),
    setView: vi.fn(),
}));

vi.mock('react-leaflet', () => ({
    MapContainer: ({ children }) => <div>{children}</div>,
    Marker: ({ position, draggable, eventHandlers }) => (
        <button
            type="button"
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
}));

beforeEach(() => {
    vi.clearAllMocks();
});

describe('StoreLocationMap', () => {
    it('affiche la position reçue et recentre la carte lorsque les coordonnées changent', () => {
        const { rerender } = render(
            <StoreLocationMap latitude={50} longitude={3} onChange={vi.fn()} />,
        );

        expect(screen.getByRole('region', { name: 'Carte de la position du commerce' })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Repère simulé' }).dataset.position).toBe('50,3');
        expect(map.setView).toHaveBeenLastCalledWith([50, 3], 16);

        map.getZoom.mockReturnValueOnce(12);
        rerender(<StoreLocationMap latitude={48.85} longitude={2.35} onChange={vi.fn()} />);

        expect(screen.getByRole('button', { name: 'Repère simulé' }).dataset.position).toBe('48.85,2.35');
        expect(map.setView).toHaveBeenLastCalledWith([48.85, 2.35], 12);
    });

    it('transmet les coordonnées du repère à six décimales après son déplacement', () => {
        const onChange = vi.fn();
        render(<StoreLocationMap latitude={50} longitude={3} onChange={onChange} />);

        fireEvent.click(screen.getByRole('button', { name: 'Repère simulé' }));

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
        const marker = screen.getByRole('button', { name: 'Repère simulé' });

        expect(marker.disabled).toBe(true);
        fireEvent.click(marker);
        expect(onChange).not.toHaveBeenCalled();

        rerender(<StoreLocationMap latitude={50} longitude={3} onChange={onChange} />);
        expect(marker.disabled).toBe(false);
        fireEvent.click(marker);
        expect(onChange).toHaveBeenCalledOnce();
    });
});
