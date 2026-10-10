import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import GoogleDeliveryMap from '../components/GoogleDeliveryMap.jsx';
import { clearAuthToken, fetchDeliveryAssignments, fetchDeliveryProfile, hasAuthToken, updateDeliveryAvailability, updateDeliveryLocation, updateDeliveryProfile, updateDeliveryStatus, acceptDelivery, rejectDelivery } from '../services/api.js';
import '../admin/shared/admin.css';
import './delivery.css';

const NAV_ITEMS = ['Dashboard', 'Assigned Orders', 'Active Delivery', 'Delivery History', 'Profile'];
const FAILURE_REASONS = {
  CUSTOMER_UNAVAILABLE: 'Customer was unavailable at the delivery location.',
  ADDRESS_UNREACHABLE: 'The delivery address could not be reached.',
  PARCEL_ISSUE: 'The parcel could not be delivered due to an issue with the parcel.',
};

function rowsFrom(result) {
  if (Array.isArray(result)) return result;
  return result?.content || result?.deliveries || [];
}

function orderFor(delivery) {
  return delivery.order || delivery;
}

function assignmentId(delivery) {
  return delivery.assignmentId ?? delivery.id ?? delivery.deliveryId;
}

function hasCoordinates(latitude, longitude) {
  return latitude !== null && latitude !== undefined && longitude !== null && longitude !== undefined
    && Number.isFinite(Number(latitude)) && Number.isFinite(Number(longitude));
}

function statusLabel(status) {
  const labels = {
    ASSIGNED: 'New Order Assigned',
    ACCEPTED: 'Order Accepted',
    REJECTED: 'Order Declined',
    PICKED_UP: 'Parcel Picked Up',
    OUT_FOR_DELIVERY: 'Out for Delivery',
    ARRIVED_AT_CUSTOMER_LOCATION: 'Arrived at Customer Location',
    DELIVERED: 'Parcel Delivered',
    DELIVERY_FAILED: 'Delivery Failed',
    CANCELLED: 'Cancelled',
  };
  return labels[status] || String(status || 'ASSIGNED').replaceAll('_', ' ');
}

export default function DeliveryBoyDashboard() {
  const navigate = useNavigate();
  const [view, setView] = useState('Dashboard');
  const [profile, setProfile] = useState(null);
  const [assigned, setAssigned] = useState([]);
  const [active, setActive] = useState([]);
  const [history, setHistory] = useState([]);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [newAssignmentIds, setNewAssignmentIds] = useState([]);
  const [failureReasons, setFailureReasons] = useState({});
  const [myLocation, setMyLocation] = useState(null);
  const locationWatch = useRef(null);
  const locationTimer = useRef(null);
  const latestPosition = useRef(null);
  const postingPosition = useRef(false);
  const pendingPosition = useRef(false);
  const activeLocationDelivery = useRef(null);
  const lastLocationPostAt = useRef(0);
  const knownAssignedIds = useRef(null);
  const loadInProgress = useRef(null);

  const load = useCallback(async () => {
    if (loadInProgress.current) return loadInProgress.current;
    const request = Promise.all([
      fetchDeliveryProfile(),
      fetchDeliveryAssignments('assigned'),
      fetchDeliveryAssignments('active'),
      fetchDeliveryAssignments('history'),
    ]).then(([nextProfile, nextAssigned, nextActive, nextHistory]) => {
      const assignedRows = rowsFrom(nextAssigned);
      const currentIds = assignedRows.map(assignmentId);
      const previousIds = knownAssignedIds.current;
      const incomingIds = previousIds === null
        ? currentIds
        : currentIds.filter((id) => !previousIds.has(id));
      knownAssignedIds.current = new Set(currentIds);
      setNewAssignmentIds((existing) => [...new Set([
        ...existing.filter((id) => currentIds.includes(id)),
        ...incomingIds,
      ])]);
      if (incomingIds.length > 0) {
        setNotice(incomingIds.length === 1
          ? 'New order assigned. Review the order details and accept or decline it.'
          : `${incomingIds.length} new orders assigned. Review the order details.`);
      }
      setProfile(nextProfile);
      setEditing((current) => current || {
        name: nextProfile.name || nextProfile.fullName || '',
        phone: nextProfile.phone || '',
        email: nextProfile.email || '',
        profilePhotoUrl: nextProfile.profilePhotoUrl || '',
        vehicleType: nextProfile.vehicleType || '',
        vehicleNumber: nextProfile.vehicleNumber || '',
        password: '',
      });
      setAssigned(assignedRows);
      setActive(rowsFrom(nextActive));
      setHistory(rowsFrom(nextHistory));
    }).finally(() => {
      loadInProgress.current = null;
    });
    loadInProgress.current = request;
    return request;
  }, []);

  useEffect(() => {
    if (!hasAuthToken('DELIVERY_BOY')) return;
    let alive = true;
    let poll;
    const refresh = async () => {
      try {
        await load();
        if (alive) setError('');
      } catch (requestError) {
        if (alive) setError(requestError.message || 'Could not refresh deliveries.');
      } finally {
        if (alive) poll = window.setTimeout(() => { void refresh(); }, 3000);
      }
    };
    void refresh();
    return () => {
      alive = false;
      window.clearTimeout(poll);
    };
  }, [load]);

  useEffect(() => {
    function onSessionExpired() { navigate('/delivery/login', { replace: true }); }
    window.addEventListener('spicehaven:delivery-session-expired', onSessionExpired);
    return () => window.removeEventListener('spicehaven:delivery-session-expired', onSessionExpired);
  }, [navigate]);

  useEffect(() => () => {
    if (locationWatch.current !== null) navigator.geolocation?.clearWatch(locationWatch.current);
    if (locationTimer.current !== null) window.clearTimeout(locationTimer.current);
  }, []);

  useEffect(() => {
    const inProgress = active.find((delivery) => ['OUT_FOR_DELIVERY', 'ARRIVED_AT_CUSTOMER_LOCATION'].includes(String(delivery.status || '').toUpperCase()));
    const deliveryId = inProgress ? assignmentId(inProgress) : null;
    if (deliveryId && activeLocationDelivery.current !== deliveryId) beginLocationSharing(deliveryId);
    else if (!deliveryId && activeLocationDelivery.current !== null) stopLocationSharing();
  }, [active]);

  async function refresh() {
    setError('');
    try {
      await load();
    } catch (requestError) {
      setError(requestError.message || 'Could not refresh deliveries.');
    }
  }

  async function act(action, id) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action(id);
      await load();
      setNotice('Delivery updated.');
    } catch (requestError) {
      setError(requestError.message || 'Could not update delivery.');
    } finally {
      setBusy(false);
    }
  }

  async function postCurrentLocation(deliveryId) {
    if (!latestPosition.current || activeLocationDelivery.current !== deliveryId) return;
    if (postingPosition.current) {
      pendingPosition.current = true;
      return;
    }
    const elapsed = Date.now() - lastLocationPostAt.current;
    if (elapsed < 3000) {
      if (locationTimer.current === null) {
        locationTimer.current = window.setTimeout(() => {
          locationTimer.current = null;
          void postCurrentLocation(deliveryId);
        }, 3000 - elapsed);
      }
      return;
    }

    const position = latestPosition.current;
    pendingPosition.current = false;
    postingPosition.current = true;
    lastLocationPostAt.current = Date.now();
    try {
      await updateDeliveryLocation(deliveryId, position);
      setError('');
    } catch (requestError) {
      setError(requestError.message || 'Could not send your current location.');
    } finally {
      postingPosition.current = false;
      if (pendingPosition.current && activeLocationDelivery.current === deliveryId) {
        pendingPosition.current = false;
        if (locationTimer.current === null) {
          locationTimer.current = window.setTimeout(() => {
            locationTimer.current = null;
            void postCurrentLocation(deliveryId);
          }, Math.max(0, 3000 - (Date.now() - lastLocationPostAt.current)));
        }
      }
    }
  }

  function beginLocationSharing(deliveryId) {
    if (!navigator.geolocation) {
      setError('Location services are not available in this browser.');
      return;
    }
    if (window.isSecureContext === false) {
      setError('Location sharing requires HTTPS or localhost. Open this dashboard over a secure connection.');
      return;
    }
    if (locationWatch.current !== null) navigator.geolocation.clearWatch(locationWatch.current);
    if (locationTimer.current !== null) window.clearTimeout(locationTimer.current);
    activeLocationDelivery.current = deliveryId;
    pendingPosition.current = false;
    locationWatch.current = navigator.geolocation.watchPosition(
      (position) => {
        latestPosition.current = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyMeters: position.coords.accuracy,
        };
        setMyLocation(latestPosition.current);
        void postCurrentLocation(deliveryId);
      },
      (locationError) => {
        if (locationError.code === locationError.PERMISSION_DENIED) {
          stopLocationSharing();
          setError('Location permission is required to share your delivery progress.');
        } else {
          setError(locationError.code === locationError.TIMEOUT
            ? 'Getting your location is taking too long. Check GPS and try again.'
            : 'Could not read your location. Check device location settings.');
        }
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
  }

  function stopLocationSharing() {
    if (locationWatch.current !== null) navigator.geolocation?.clearWatch(locationWatch.current);
    if (locationTimer.current !== null) window.clearTimeout(locationTimer.current);
    locationWatch.current = null;
    locationTimer.current = null;
    activeLocationDelivery.current = null;
    pendingPosition.current = false;
  }

  async function updateStatus(delivery, status) {
    await act(async (id) => {
      let initialLocation = null;
      if (status === 'OUT_FOR_DELIVERY') {
        if (!navigator.geolocation) throw new Error('Location services are not available in this browser.');
        if (window.isSecureContext === false) throw new Error('Location sharing requires HTTPS or localhost. Open this dashboard over a secure connection.');
        initialLocation = await new Promise((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(
            ({ coords }) => resolve({
              latitude: coords.latitude,
              longitude: coords.longitude,
              accuracyMeters: coords.accuracy,
            }),
            (locationError) => reject(new Error(locationError.code === locationError.PERMISSION_DENIED
              ? 'Allow location access before starting the delivery.'
              : locationError.code === locationError.TIMEOUT
                ? 'Getting your location is taking too long. Check GPS and try again.'
                : 'Could not get your location. Check device location settings.')),
            { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
          );
        });
        latestPosition.current = initialLocation;
        setMyLocation(initialLocation);
      }
      const reason = status === 'DELIVERY_FAILED' ? FAILURE_REASONS[failureReasons[id]] : undefined;
      const updated = await updateDeliveryStatus(id, status, reason ? { reason } : undefined);
      if (status === 'OUT_FOR_DELIVERY') beginLocationSharing(id);
      if (status === 'DELIVERED' || status === 'DELIVERY_FAILED') stopLocationSharing();
      return updated;
    }, assignmentId(delivery));
  }

  async function saveProfile(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = { ...editing };
      if (!payload.password) delete payload.password;
      const updated = await updateDeliveryProfile(payload);
      setProfile(updated);
      setEditing({ ...payload, password: '' });
      setNotice('Profile saved.');
    } catch (requestError) {
      setError(requestError.message || 'Could not save profile.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleAvailability() {
    setBusy(true);
    setError('');
    try {
      const available = !(profile?.available ?? profile?.isAvailable);
      const updated = await updateDeliveryAvailability(available);
      setProfile((current) => ({ ...current, ...updated, available }));
    } catch (requestError) {
      setError(requestError.message || 'Could not update availability.');
    } finally {
      setBusy(false);
    }
  }

  function logout() {
    stopLocationSharing();
    clearAuthToken('DELIVERY_BOY');
    localStorage.removeItem('spicehaven_delivery_profile');
    navigate('/delivery/login', { replace: true });
  }

  if (!hasAuthToken('DELIVERY_BOY')) return <Navigate to="/delivery/login" replace />;

  const deliveryList = view === 'Assigned Orders' ? assigned : view === 'Active Delivery' ? active : history;
  const available = profile?.available ?? profile?.isAvailable ?? false;
  const completedToday = history.filter((item) => item.deliveredAt && new Date(item.deliveredAt).toDateString() === new Date().toDateString()).length;

  return (
    <div className="admin-layout delivery-layout">
      <aside className="delivery-sidebar">
        <div>
          <div className="delivery-brand-row">
            {profile?.profilePhotoUrl && <img className="delivery-profile-image" src={profile.profilePhotoUrl} alt={`${profile.name || 'Delivery partner'} profile`} />}
            <div><h1>Spice Haven</h1><p>Delivery Partner</p></div>
          </div>
          <nav aria-label="Delivery dashboard">
            {NAV_ITEMS.map((item) => <button key={item} type="button" className={view === item ? 'active' : ''} onClick={() => { setView(item); if (item === 'Assigned Orders') setNewAssignmentIds([]); }}>{item}{item === 'Assigned Orders' && newAssignmentIds.length > 0 ? ` · ${newAssignmentIds.length}` : ''}</button>)}
          </nav>
        </div>
        <div className="delivery-sidebar-footer"><span>{profile?.name || profile?.fullName || profile?.email || 'Delivery partner'}</span><button type="button" onClick={logout}>Log out</button></div>
      </aside>
      <main className="delivery-main">
        <header className="delivery-heading">
          <div><p>DELIVERY PARTNER</p><h2>{view}</h2></div>
          <button type="button" className={`delivery-availability ${available ? 'online' : 'offline'}`} onClick={() => void toggleAvailability()} disabled={busy}>{available ? 'Available' : 'Offline'} · Change</button>
        </header>
        {error && <p className="sh-error" role="alert">{error}</p>}
        {notice && <p className="delivery-notice" role="status">{notice}</p>}
        {view === 'Dashboard' ? (
          <>
            {newAssignmentIds.length > 0 && (
              <section className="delivery-assignment-alert" role="status">
                <div><strong>{newAssignmentIds.length === 1 ? 'New Order Assigned' : `${newAssignmentIds.length} New Orders Assigned`}</strong><span>Review the order details and accept or decline each assignment.</span></div>
                <button type="button" onClick={() => { setView('Assigned Orders'); setNewAssignmentIds([]); }}>View assigned orders</button>
              </section>
            )}
            <section className="delivery-stats">
              <article><span>New order assigned</span><strong>{assigned.length}</strong></article>
              <article><span>Active delivery</span><strong>{active.length}</strong></article>
              <article><span>Completed today</span><strong>{completedToday}</strong></article>
              <article><span>Availability</span><strong>{available ? 'Available' : 'Offline'}</strong></article>
            </section>
          </>
        ) : view === 'Profile' ? (
          <form className="delivery-profile" onSubmit={saveProfile}>
            <label>Name<input value={editing?.name || ''} onChange={(event) => setEditing({ ...editing, name: event.target.value })} required maxLength={100} /></label>
            <label>Email<input type="email" value={editing?.email || ''} onChange={(event) => setEditing({ ...editing, email: event.target.value })} required maxLength={150} /></label>
            <label>Phone<input type="tel" value={editing?.phone || ''} onChange={(event) => setEditing({ ...editing, phone: event.target.value })} required maxLength={20} /></label>
            <label>Profile photo URL<input type="url" value={editing?.profilePhotoUrl || ''} onChange={(event) => setEditing({ ...editing, profilePhotoUrl: event.target.value })} /></label>
            <label>Vehicle type<input value={editing?.vehicleType || ''} onChange={(event) => setEditing({ ...editing, vehicleType: event.target.value })} maxLength={50} /></label>
            <label>Vehicle number<input value={editing?.vehicleNumber || ''} onChange={(event) => setEditing({ ...editing, vehicleNumber: event.target.value })} maxLength={30} /></label>
            <label>Change password<input type="password" minLength={8} autoComplete="new-password" value={editing?.password || ''} onChange={(event) => setEditing({ ...editing, password: event.target.value })} placeholder="Leave blank to keep current password" /></label>
            <button className="admin-view-btn" type="submit" disabled={busy}>Save profile</button>
          </form>
        ) : (
          <div className="delivery-list">
            <button className="admin-view-btn" type="button" onClick={() => void refresh()}>Refresh</button>
            {deliveryList.length === 0 ? <p className="delivery-empty">No {view.toLowerCase()} at this time.</p> : deliveryList.map((delivery) => {
              const order = orderFor(delivery);
              const id = assignmentId(delivery);
              const orderId = order.orderId || order.id || delivery.orderId;
              const status = String(delivery.status || '').toUpperCase();
              const destinationLatitude = order.deliveryLatitude ?? delivery.deliveryLatitude ?? order.customerLatitude ?? delivery.customerLatitude;
              const destinationLongitude = order.deliveryLongitude ?? delivery.deliveryLongitude ?? order.customerLongitude ?? delivery.customerLongitude;
              const destinationAddress = order.deliveryAddress || delivery.deliveryAddress;
              const destinationValue = hasCoordinates(destinationLatitude, destinationLongitude)
                ? `${destinationLatitude},${destinationLongitude}`
                : destinationAddress;
              const navigationParams = destinationValue
                ? new URLSearchParams({ api: '1', destination: destinationValue, travelmode: 'driving' })
                : null;
              if (navigationParams && myLocation) navigationParams.set('origin', `${myLocation.latitude},${myLocation.longitude}`);
              const navigationHref = navigationParams ? `https://www.google.com/maps/dir/?${navigationParams.toString()}` : '';
              const currentLocation = myLocation || (
                hasCoordinates(delivery.latitude, delivery.longitude)
                  ? { latitude: delivery.latitude, longitude: delivery.longitude }
                  : null
              );
              const canFail = ['ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'ARRIVED_AT_CUSTOMER_LOCATION'].includes(status);
              const inTransit = ['OUT_FOR_DELIVERY', 'ARRIVED_AT_CUSTOMER_LOCATION'].includes(status);
              return (
                <article className="delivery-card" key={id}>
                  <div className="delivery-card-top"><div><small>ORDER #{orderId ?? '—'}</small><h3>{order.customerName || delivery.customerName || 'Customer'}</h3></div><strong>{statusLabel(status)}</strong></div>
                  <ol className="delivery-status-flow" aria-label="Delivery progress">
                    {['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'ARRIVED_AT_CUSTOMER_LOCATION', 'DELIVERED'].map((stage) => {
                      const stages = ['ASSIGNED', 'ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'ARRIVED_AT_CUSTOMER_LOCATION', 'DELIVERED'];
                      const currentIndex = stages.indexOf(status);
                      const stageIndex = stages.indexOf(stage);
                      return <li key={stage} className={status === stage ? 'current' : currentIndex > stageIndex ? 'complete' : ''}>{statusLabel(stage)}</li>;
                    })}
                  </ol>
                  <p>{destinationAddress || 'Delivery address not provided'}</p>
                  <p>Phone: {order.customerPhone || delivery.customerPhone || '—'} · Payment: {order.paymentStatus || delivery.paymentStatus || '—'}</p>
                  <ul>{(order.items || delivery.items || []).map((item) => <li key={item.menuId || item.id}>{item.quantity} × {item.name || item.itemName}</li>)}</ul>
                  {navigationHref && (
                    <a className="delivery-action-link" href={navigationHref} target="_blank" rel="noreferrer">Open navigation</a>
                  )}
                  {['ACCEPTED', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'ARRIVED_AT_CUSTOMER_LOCATION'].includes(status) && (
                    <div className="courier-live-map">
                      <GoogleDeliveryMap
                        origin={currentLocation}
                        destination={{ latitude: destinationLatitude, longitude: destinationLongitude, address: destinationAddress }}
                        originLabel="Your location"
                        destinationLabel="Customer delivery address"
                        updatedAt={currentLocation?.locationUpdatedAt || currentLocation?.updatedAt}
                      />
                      {inTransit && myLocation && (
                        <span>Live GPS: {myLocation.latitude.toFixed(5)}, {myLocation.longitude.toFixed(5)}</span>
                      )}
                    </div>
                  )}
                  <div className="delivery-actions">
                    {status === 'ASSIGNED' && <><button type="button" disabled={busy} onClick={() => void act(acceptDelivery, id)}>Accept order</button><button type="button" className="secondary" disabled={busy} onClick={() => void act(rejectDelivery, id)}>Reject</button></>}
                    {status === 'ACCEPTED' && <button type="button" disabled={busy} onClick={() => void updateStatus(delivery, 'PICKED_UP')}>Picked up</button>}
                    {status === 'PICKED_UP' && <button type="button" disabled={busy} onClick={() => void updateStatus(delivery, 'OUT_FOR_DELIVERY')}>Start delivery & share location</button>}
                    {status === 'OUT_FOR_DELIVERY' && <button type="button" disabled={busy} onClick={() => void updateStatus(delivery, 'ARRIVED_AT_CUSTOMER_LOCATION')}>Arrived at customer</button>}
                    {status === 'ARRIVED_AT_CUSTOMER_LOCATION' && <button type="button" disabled={busy} onClick={() => void updateStatus(delivery, 'DELIVERED')}>Parcel delivered</button>}
                    {canFail && (
                      <>
                        <select aria-label={`Reason delivery ${orderId} failed`} value={failureReasons[id] || 'CUSTOMER_UNAVAILABLE'} onChange={(event) => setFailureReasons((current) => ({ ...current, [id]: event.target.value }))}>
                          {Object.entries(FAILURE_REASONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                        <button type="button" className="secondary" disabled={busy} onClick={() => void updateStatus(delivery, 'DELIVERY_FAILED')}>Delivery failed</button>
                      </>
                    )}
                  </div>
                  {delivery.failureReason && <p className="delivery-failure-note">{delivery.failureReason}</p>}
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
