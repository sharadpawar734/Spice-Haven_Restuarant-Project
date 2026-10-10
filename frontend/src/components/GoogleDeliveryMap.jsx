import { useEffect, useRef, useState } from 'react';
import './GoogleDeliveryMap.css';

const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim();
const DEFAULT_CENTER = { lat: 20.5937, lng: 78.9629 };
let mapsPromise;

function coordinatesOf(value) {
  if (!value) return null;
  const lat = Number(value.latitude ?? value.lat);
  const lng = Number(value.longitude ?? value.lng);
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { lat, lng }
    : null;
}

function loadGoogleMaps() {
  if (!GOOGLE_MAPS_API_KEY) {
    return Promise.reject(new Error('Google Maps is not configured. Add VITE_GOOGLE_MAPS_API_KEY to the frontend environment.'));
  }
  if (window.google?.maps) return Promise.resolve(window.google.maps);

  if (!mapsPromise) {
    mapsPromise = new Promise((resolve, reject) => {
      const callbackName = `spiceHavenMapsReady${Date.now()}`;
      const script = document.createElement('script');
      const cleanup = () => {
        delete window[callbackName];
        script.onerror = null;
      };
      window[callbackName] = () => {
        const maps = window.google?.maps;
        cleanup();
        if (maps) resolve(maps);
        else reject(new Error('Google Maps loaded without its map services.'));
      };
      script.onerror = () => {
        cleanup();
        reject(new Error('Google Maps could not be loaded. Check the browser API key and enabled APIs.'));
      };
      script.async = true;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(GOOGLE_MAPS_API_KEY)}&callback=${callbackName}&libraries=routes&v=weekly`;
      document.head.appendChild(script);
    }).catch((error) => {
      mapsPromise = null;
      throw error;
    });
  }
  return mapsPromise;
}

function mapsDistance(first, second) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const dLat = radians(second.lat - first.lat);
  const dLng = radians(second.lng - first.lng);
  const arc = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(first.lat)) * Math.cos(radians(second.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc));
}

function googleDirectionsUrl(origin, destination) {
  const target = coordinatesOf(destination) || destination?.address;
  if (!target) return '';
  const params = new URLSearchParams({ api: '1', destination: typeof target === 'string' ? target : `${target.lat},${target.lng}` });
  params.set('travelmode', 'driving');
  if (origin) params.set('origin', `${origin.lat},${origin.lng}`);
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function fallbackMapUrl(origin, destination) {
  const center = origin || coordinatesOf(destination);
  const query = center ? `${center.lat},${center.lng}` : destination?.address || '';
  return query ? `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=15&output=embed` : '';
}

export default function GoogleDeliveryMap({
  origin: originValue,
  destination,
  originLabel = 'Delivery partner',
  destinationLabel = 'Customer',
  updatedAt,
  className = '',
}) {
  const mapElement = useRef(null);
  const mapState = useRef(null);
  const routeRequest = useRef(0);
  const geocodeRequest = useRef(0);
  const lastGeocodedAddress = useRef('');
  const lastRoute = useRef(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState('');
  const [routeError, setRouteError] = useState('');

  const origin = coordinatesOf(originValue);
  const destinationCoordinates = coordinatesOf(destination);
  const destinationAddress = destination?.address?.trim();
  const destinationValue = destinationCoordinates || destinationAddress;
  const routeUrl = googleDirectionsUrl(origin, destinationCoordinates || { address: destinationAddress });
  const fallbackUrl = fallbackMapUrl(origin, destinationCoordinates || { address: destinationAddress });

  useEffect(() => {
    let mounted = true;
    loadGoogleMaps().then((maps) => {
      if (!mounted || !mapElement.current) return;
      const center = origin || destinationCoordinates || DEFAULT_CENTER;
      const map = new maps.Map(mapElement.current, {
        center,
        zoom: origin || destinationCoordinates ? 14 : 5,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
        gestureHandling: 'cooperative',
      });
      const renderer = new maps.DirectionsRenderer({ map, suppressMarkers: true, preserveViewport: true });
      const service = new maps.DirectionsService();
      const markerOptions = (label, color) => ({
        map,
        title: label,
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: color,
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 3,
        },
      });
      mapState.current = {
        maps,
        map,
        renderer,
        service,
        originMarker: new maps.Marker(markerOptions(originLabel, '#1f6feb')),
        destinationMarker: new maps.Marker(markerOptions(destinationLabel, '#c33b32')),
        geocoder: new maps.Geocoder(),
      };
      setMapReady(true);
    }).catch((error) => {
      if (mounted) setMapError(error.message || 'Google Maps could not be loaded.');
    });

    return () => {
      mounted = false;
      routeRequest.current += 1;
      geocodeRequest.current += 1;
      if (mapState.current) {
        mapState.current.originMarker.setMap(null);
        mapState.current.destinationMarker.setMap(null);
        mapState.current.renderer.setMap(null);
        mapState.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!mapReady || !mapState.current) return undefined;
    const state = mapState.current;
    let timer;

    const setDestinationMarker = (position) => {
      state.destinationMarker.setPosition(position);
      state.map.setCenter(origin || position);
    };

    if (origin) {
      state.originMarker.setPosition(origin);
    } else {
      state.originMarker.setPosition(null);
    }

    if (destinationCoordinates) {
      geocodeRequest.current += 1;
      lastGeocodedAddress.current = '';
      setDestinationMarker(destinationCoordinates);
    } else if (destinationAddress) {
      if (lastGeocodedAddress.current !== destinationAddress) {
        lastGeocodedAddress.current = destinationAddress;
        const geocodeId = ++geocodeRequest.current;
        state.geocoder.geocode({ address: destinationAddress }).then(({ results }) => {
          if (geocodeId === geocodeRequest.current && results[0]) {
            setDestinationMarker(results[0].geometry.location);
          }
        }).catch(() => {
          if (geocodeId === geocodeRequest.current) setRouteError('Could not locate the delivery address on the map.');
        });
      } else if (origin) {
        state.map.setCenter(origin);
      }
    } else {
      geocodeRequest.current += 1;
      lastGeocodedAddress.current = '';
      state.destinationMarker.setPosition(null);
    }

    if (!origin || !destinationValue) {
      routeRequest.current += 1;
      state.renderer.set('directions', null);
      lastRoute.current = null;
      return undefined;
    }

    const target = destinationCoordinates || destinationAddress;
    const previous = lastRoute.current;
    const movedMeters = previous ? mapsDistance(previous.origin, origin) : Infinity;
    const sameDestination = previous?.destination === String(target);
    if (sameDestination && movedMeters < 35 && Date.now() - previous.updatedAt < 12000) {
      return undefined;
    }

    timer = window.setTimeout(() => {
      const requestId = ++routeRequest.current;
      lastRoute.current = { origin, destination: String(target), updatedAt: Date.now() };
      setRouteError('');
      state.service.route({
        origin,
        destination: target,
        travelMode: state.maps.TravelMode.DRIVING,
        drivingOptions: { departureTime: new Date(), trafficModel: state.maps.TrafficModel.BEST_GUESS },
      }).then((result) => {
        if (requestId === routeRequest.current) state.renderer.setDirections(result);
      }).catch(() => {
        if (requestId === routeRequest.current) setRouteError('A driving route is temporarily unavailable. Use Google Maps for navigation.');
      });
    }, 400);

    return () => window.clearTimeout(timer);
  }, [mapReady, origin?.lat, origin?.lng, destinationCoordinates?.lat, destinationCoordinates?.lng, destinationAddress]);

  const hasRouteEndpoints = Boolean(origin && destinationValue);
  const mapStatus = !GOOGLE_MAPS_API_KEY
      ? 'Add a restricted Google Maps browser key to show the live route on this page.'
      : mapError
        ? 'Google Maps could not be loaded; showing a Google Maps preview instead.'
        : !mapReady
          ? 'Loading Google Maps...'
          : routeError || (!hasRouteEndpoints ? `${originLabel} location is not available yet. The route will appear when it is shared.` : '');

  return (
    <section className={`google-delivery-map ${className}`} aria-label="Delivery route map">
      {mapError || !GOOGLE_MAPS_API_KEY ? (
        fallbackUrl ? (
          <iframe title="Google Maps delivery location" src={fallbackUrl} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
        ) : (
          <div className="google-delivery-map-empty">The delivery location will appear here when it is available.</div>
        )
      ) : (
        <div className="google-delivery-map-canvas" ref={mapElement} role="application" aria-label="Google Maps live delivery route" />
      )}
      <div className="google-delivery-map-footer">
        <p role={mapStatus ? 'status' : undefined}>{mapStatus || (updatedAt ? `Live location updated ${new Date(updatedAt).toLocaleTimeString()}` : 'Live delivery route')}</p>
        {routeUrl && <a href={routeUrl} target="_blank" rel="noreferrer">Open route in Google Maps ↗</a>}
      </div>
    </section>
  );
}
