import { useEffect } from 'react';
import { icon } from 'leaflet';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerIconRetina from 'leaflet/dist/images/marker-icon-2x.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';
import { MapContainer, Marker, TileLayer, useMap, ZoomControl } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

const markerIconOptions = icon({
    iconUrl: markerIcon,
    iconRetinaUrl: markerIconRetina,
    shadowUrl: markerShadow,
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    shadowSize: [41, 41],
});

function MapCenter({ latitude, longitude }) {
    const map = useMap();

    useEffect(() => {
        const timer = setTimeout(() => {
            map.setView([latitude, longitude], map.getZoom());
        }, 400);
        return () => clearTimeout(timer);
    }, [map, latitude, longitude]);

    return null;
}

export default function StoreLocationMap({ latitude, longitude, onChange, readOnly = false }) {
    function updatePosition(event) {
        const position = event.target.getLatLng();
        onChange({
            latitude: position.lat.toFixed(6),
            longitude: position.lng.toFixed(6),
        });
    }

    return (
        <div role="region" aria-label="Carte de la position du commerce">
            <MapContainer
                center={[latitude, longitude]}
                zoom={16}
                zoomControl={false}
                style={{ height: '20rem', width: '100%' }}
            >
                <ZoomControl zoomInTitle="Zoomer" zoomOutTitle="Dézoomer" />
                <TileLayer
                    url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                    attribution={'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}
                />
                <MapCenter latitude={latitude} longitude={longitude} />
                <Marker
                    position={[latitude, longitude]}
                    icon={markerIconOptions}
                    alt="Position du commerce"
                    title="Position du commerce"
                    draggable={!readOnly}
                    eventHandlers={{ dragend: updatePosition }}
                />
            </MapContainer>
        </div>
    );
}
