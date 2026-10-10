import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Navbar from '../../components/Navbar/Navbar.jsx';
import Footer from '../../components/Footer/Footer.jsx';
import GoogleDeliveryMap from '../../components/GoogleDeliveryMap.jsx';
import { useCustomerAuth } from '../../context/CustomerAuthContext.jsx';
import { fetchCustomerDelivery } from '../../services/api.js';
import { formatINR } from '../../context/CartContext.jsx';
import './delivery-tracking.css';

function locationFrom(delivery) {
  if (hasCoordinates(delivery?.latitude, delivery?.longitude)) {
    return {
      latitude: delivery.latitude,
      longitude: delivery.longitude,
      updatedAt: delivery.locationUpdatedAt,
    };
  }
  return delivery?.latestLocation || delivery?.currentLocation || delivery?.location || null;
}

function distanceKm(fromLatitude, fromLongitude, toLatitude, toLongitude) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const dLat = radians(toLatitude - fromLatitude);
  const dLng = radians(toLongitude - fromLongitude);
  const arc = Math.sin(dLat / 2) ** 2
    + Math.cos(radians(fromLatitude)) * Math.cos(radians(toLatitude)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(arc), Math.sqrt(1 - arc));
}

function hasCoordinates(latitude, longitude) {
  return latitude !== null && latitude !== undefined && longitude !== null && longitude !== undefined
    && Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude));
}

const DELIVERY_STAGES = [
  ['ASSIGNED', 'New Order Assigned', 'assignedAt'],
  ['ACCEPTED', 'Order Accepted', 'acceptedAt'],
  ['PICKED_UP', 'Parcel Picked Up', 'pickedUpAt'],
  ['OUT_FOR_DELIVERY', 'Out for Delivery', 'outForDeliveryAt'],
  ['ARRIVED_AT_CUSTOMER_LOCATION', 'Arrived at Customer Location', 'arrivedAt'],
  ['DELIVERED', 'Parcel Delivered', 'deliveredAt'],
];

function statusLabel(status) {
  const stage = DELIVERY_STAGES.find(([key]) => key === status);
  if (stage) return stage[1];
  if (status === 'DELIVERY_FAILED') return 'Delivery Failed';
  if (status === 'CANCELLED') return 'Cancelled';
  if (status === 'REJECTED') return 'Delivery partner declined';
  return status.replaceAll('_', ' ');
}

export default function CustomerDeliveryTracking() {
  const { orderId } = useParams();
  const { isCustomerLoggedIn, authReady } = useCustomerAuth();
  const [delivery, setDelivery] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const result = await fetchCustomerDelivery(orderId);
      setDelivery(result);
      setError('');
    } catch (requestError) {
      setError(requestError.message || 'Could not load delivery tracking.');
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    if (!authReady || !isCustomerLoggedIn) return undefined;
    let active = true;
    let timer;
    let delivered = false;
    const run = async () => {
      try {
        const result = await fetchCustomerDelivery(orderId);
        const current = result?.delivery || result;
        delivered = ['DELIVERED', 'DELIVERY_FAILED', 'CANCELLED'].includes(
          String(current?.status || current?.deliveryStatus || '').toUpperCase()
        );
        if (active) { setDelivery(result); setError(''); }
      } catch (requestError) {
        if (active) setError(requestError.message || 'Could not load delivery tracking.');
      } finally {
        if (active) {
          setLoading(false);
          if (!delivered) timer = window.setTimeout(() => { void run(); }, 3000);
        }
      }
    };
    void run();
    return () => { active = false; window.clearTimeout(timer); };
  }, [authReady, isCustomerLoggedIn, orderId]);

  if (!authReady) return <><Navbar /><main className="delivery-tracking-page"><p>Loading account...</p></main><Footer /></>;
  if (!isCustomerLoggedIn) return <><Navbar /><main className="delivery-tracking-page"><h1>Sign in to track your order</h1><Link to="/cart">Go to sign in</Link></main><Footer /></>;

  const tracking = delivery?.delivery || delivery;
  const location = locationFrom(tracking);
  const order = tracking?.order || {};
  const address = tracking?.deliveryAddress || order.deliveryAddress;
  const destinationLatitude = tracking?.deliveryLatitude ?? tracking?.customerLatitude ?? order.deliveryLatitude;
  const destinationLongitude = tracking?.deliveryLongitude ?? tracking?.customerLongitude ?? order.deliveryLongitude;
  const latitude = location?.latitude;
  const longitude = location?.longitude;
  const hasLocation = hasCoordinates(latitude, longitude);
  const hasDestination = hasCoordinates(destinationLatitude, destinationLongitude);
  const remainingDistance = hasLocation && hasDestination
    ? distanceKm(Number(latitude), Number(longitude), Number(destinationLatitude), Number(destinationLongitude))
    : null;
  const etaMinutes = remainingDistance === null ? null : Math.max(1, Math.ceil(remainingDistance / 25 * 60));
  const destinationAddress = address || (hasDestination ? `${destinationLatitude},${destinationLongitude}` : '');
  const deliveryStatus = String(tracking?.status || tracking?.deliveryStatus || 'NOT_ASSIGNED').toUpperCase();
  const status = statusLabel(deliveryStatus);
  const delivered = deliveryStatus === 'DELIVERED';
  const terminal = ['DELIVERED', 'DELIVERY_FAILED', 'CANCELLED'].includes(deliveryStatus);
  const currentStageIndex = DELIVERY_STAGES.findIndex(([key]) => key === deliveryStatus);

  return (
    <>
      <Navbar />
      <main className="delivery-tracking-page">
        <div className="delivery-tracking-shell">
          <Link className="delivery-back-link" to="/my-orders">← Back to my orders</Link>
          <header className="delivery-tracking-heading"><div><span>ORDER #{orderId}</span><h1>{delivered ? 'Your order has arrived' : terminal ? 'Delivery update' : 'Your delivery, live'}</h1><p>Delivery updates refresh automatically about every three seconds.</p></div><strong className={`tracking-state ${delivered ? 'done' : ''}`}>{status}</strong></header>
          {error && <p className="sh-error" role="alert">{error}</p>}
          {loading ? <p>Loading delivery updates...</p> : (
            <div className="delivery-tracking-grid">
              <section className="tracking-map-card">
                <ol className="customer-delivery-progress" aria-label="Delivery progress">
                  {DELIVERY_STAGES.map(([key, label, timestampField], index) => {
                    const timestamp = tracking?.[timestampField];
                    const complete = currentStageIndex >= 0 && currentStageIndex > index;
                    const current = deliveryStatus === key;
                    return (
                      <li key={key} className={`${complete ? 'complete' : ''} ${current ? 'current' : ''}`}>
                        <span>{label}</span>
                        {timestamp && <time dateTime={timestamp}>{new Date(timestamp).toLocaleString()}</time>}
                      </li>
                    );
                  })}
                  {terminal && deliveryStatus !== 'DELIVERED' && (
                    <li className="terminal">
                      <span>{status}</span>
                      {(tracking?.failedAt || tracking?.cancelledAt) && <time>{new Date(tracking.failedAt || tracking.cancelledAt).toLocaleString()}</time>}
                    </li>
                  )}
                </ol>
                {terminal && deliveryStatus !== 'DELIVERED' && (
                  <p className="tracking-delivery-alert" role="status">
                    {tracking?.failureReason || (deliveryStatus === 'CANCELLED' ? 'This order was cancelled.' : 'The delivery partner could not complete this delivery.')}
                  </p>
                )}
                <GoogleDeliveryMap
                  origin={hasLocation ? location : null}
                  destination={{
                    latitude: destinationLatitude,
                    longitude: destinationLongitude,
                    address: destinationAddress,
                  }}
                  originLabel="Delivery partner"
                  destinationLabel="Your delivery address"
                  updatedAt={location?.updatedAt}
                />
              </section>
              <aside className="tracking-details-card">
                <h2>Delivery details</h2>
                <dl>
                  <div><dt>Status</dt><dd>{status}</dd></div>
                  <div><dt>Payment</dt><dd>{tracking?.paymentStatus || order.paymentStatus || '—'}</dd></div>
                  <div><dt>Amount</dt><dd>{formatINR(tracking?.totalAmount || order.totalAmount)}</dd></div>
                  <div><dt>Drop-off</dt><dd>{address || 'No delivery address on order'}</dd></div>
                  <div><dt>Delivery partner</dt><dd>{tracking?.courier?.fullName || tracking?.deliveryBoyName || tracking?.deliveryBoy?.name || 'Not assigned yet'}</dd></div>
                  <div><dt>Approx. distance</dt><dd>{remainingDistance === null ? 'Available when trip starts' : `${remainingDistance.toFixed(1)} km`}</dd></div>
                  <div><dt>Approx. arrival</dt><dd>{etaMinutes === null ? 'Calculating after departure' : etaMinutes < 60 ? `About ${etaMinutes} min` : `About ${Math.floor(etaMinutes / 60)} hr ${etaMinutes % 60} min`}</dd></div>
                  <div><dt>Vehicle</dt><dd>{tracking?.courier?.vehicleType || tracking?.vehicleType || tracking?.deliveryBoy?.vehicleType || '—'} {tracking?.courier?.vehicleNumber || tracking?.vehicleNumber || tracking?.deliveryBoy?.vehicleNumber || ''}</dd></div>
                  <div><dt>Last location update</dt><dd>{location?.updatedAt ? new Date(location.updatedAt).toLocaleTimeString() : 'Waiting for trip to start'}</dd></div>
                </dl>
                {delivered && <div className="tracking-delivered-note"><strong>Your order has been delivered.</strong><p>Thank you for ordering from Spice Haven. Visit again!</p></div>}
                <button type="button" onClick={() => void refresh()}>Refresh status</button>
              </aside>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
