import { useCallback, useEffect, useState } from 'react';
import AdminLayout from '../shared/AdminLayout.jsx';
import { assignDelivery, createAdminDeliveryBoy, fetchAdminDeliveries, fetchAdminDeliveryBoys, fetchAdminDeliveryQueue, fetchAdminOrders, setAdminDeliveryBoyActive, updateAdminDeliveryBoy } from '../../services/api.js';

const emptyForm = { name: '', email: '', phone: '', password: '', profilePhotoUrl: '', vehicleType: '', vehicleNumber: '' };

function contentOf(result) {
  return Array.isArray(result) ? result : result?.content || result?.deliveries || [];
}

function deliveryOrderId(delivery) {
  return delivery.orderId ?? delivery.order?.orderId ?? delivery.order?.id;
}

export default function DeliveryManagement() {
  const [boys, setBoys] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [orders, setOrders] = useState([]);
  const [queueOrders, setQueueOrders] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [assignments, setAssignments] = useState({});

  const load = useCallback(async () => {
    const [nextBoys, nextDeliveries, nextQueue, firstPage] = await Promise.all([
      fetchAdminDeliveryBoys(),
      fetchAdminDeliveries(),
      fetchAdminDeliveryQueue(),
      fetchAdminOrders('', 0, 100),
    ]);
    const remainingPages = Array.from(
      { length: Math.max(0, firstPage.totalPages - 1) },
      (_, index) => fetchAdminOrders('', index + 1, 100)
    );
    const nextOrders = [firstPage, ...await Promise.all(remainingPages)]
      .flatMap((result) => result.content);
    setBoys(contentOf(nextBoys));
    setDeliveries(contentOf(nextDeliveries));
    setQueueOrders(contentOf(nextQueue));
    setOrders(nextOrders);
  }, []);

  useEffect(() => {
    let active = true;
    let timer;
    const refresh = async () => {
      try {
        await load();
        if (active) setError('');
      } catch (requestError) {
        if (active) setError(requestError.message || 'Could not load delivery management data.');
      } finally {
        if (active) {
          setLoading(false);
          timer = window.setTimeout(() => { void refresh(); }, 5000);
        }
      }
    };
    void refresh();
    return () => { active = false; window.clearTimeout(timer); };
  }, [load]);

  async function saveBoy(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      const payload = { ...form };
      if (editingId && !payload.password) delete payload.password;
      const saved = editingId
        ? await updateAdminDeliveryBoy(editingId, payload)
        : await createAdminDeliveryBoy(payload);
      setBoys((current) => editingId
        ? current.map((boy) => boy.id === saved.id ? saved : boy)
        : [saved, ...current]);
      setForm(emptyForm);
      setEditingId(null);
      setNotice(editingId ? 'Delivery partner updated.' : 'Delivery partner account created.');
    } catch (requestError) {
      setError(requestError.message || 'Could not save delivery partner.');
    }
  }

  function editBoy(boy) {
    setEditingId(boy.id);
    setForm({
      name: boy.name || boy.fullName || '',
      email: boy.email || '',
      phone: boy.phone || '',
      password: '',
      profilePhotoUrl: boy.profilePhotoUrl || '',
      vehicleType: boy.vehicleType || '',
      vehicleNumber: boy.vehicleNumber || '',
    });
  }

  async function toggleActive(boy) {
    setBusyId(boy.id);
    setError('');
    try {
      const updated = await setAdminDeliveryBoyActive(boy.id, !(boy.active ?? boy.isActive));
      setBoys((current) => current.map((entry) => entry.id === boy.id ? updated : entry));
    } catch (requestError) {
      setError(requestError.message || 'Could not update delivery partner.');
    } finally {
      setBusyId(null);
    }
  }

  async function submitAssignment(orderId) {
    const deliveryBoyId = assignments[orderId];
    if (!deliveryBoyId) return;
    setBusyId(orderId);
    setError('');
    setNotice('');
    try {
      await assignDelivery(orderId, Number(deliveryBoyId));
      await load();
      setNotice(`Order #${orderId} assigned.`);
    } catch (requestError) {
      setError(requestError.message || 'Could not assign this delivery.');
    } finally {
      setBusyId(null);
    }
  }

  const deliveryByOrder = new Map(deliveries.map((delivery) => [String(deliveryOrderId(delivery)), delivery]));
  const queueOrderIds = new Set(queueOrders.map((order) => String(order.id ?? order.orderId)));
  const assignableOrders = orders.filter((order) => ['PENDING', 'CONFIRMED', 'PREPARING', 'COMPLETED'].includes(String(order.orderStatus || order.status).toUpperCase())
    && (order.paymentMethod === 'CASH_ON_DELIVERY'
      || (order.paymentMethod === 'RAZORPAY_UPI' && String(order.paymentStatus).toUpperCase() === 'PAID'))
    && Boolean(order.deliveryAddress?.trim())
    && (queueOrderIds.has(String(order.id ?? order.orderId))
      || Boolean(deliveryByOrder.get(String(order.id ?? order.orderId))))
    && !['DELIVERED', 'CANCELLED'].includes(deliveryByOrder.get(String(order.id ?? order.orderId))?.status));
  const blockedOrders = orders.filter((order) => {
    const paymentMethod = String(order.paymentMethod || '').toUpperCase();
    const paymentStatus = String(order.paymentStatus || '').toUpperCase();
    const delivery = deliveryByOrder.get(String(order.id ?? order.orderId));
    return !order.deliveryAddress?.trim()
      || String(order.orderStatus || order.status).toUpperCase() === 'CANCELLED'
      || (paymentMethod !== 'CASH_ON_DELIVERY' && !(paymentMethod === 'RAZORPAY_UPI' && paymentStatus === 'PAID'))
      || ['DELIVERED', 'CANCELLED'].includes(delivery?.status);
  });

  function assignmentBlockReason(order) {
    const delivery = deliveryByOrder.get(String(order.id ?? order.orderId));
    if (String(order.orderStatus || order.status).toUpperCase() === 'CANCELLED') return 'The restaurant order is cancelled.';
    if (delivery?.status === 'DELIVERED') return 'This parcel has already been delivered.';
    if (delivery?.status === 'CANCELLED') return 'The assignment was cancelled with the order.';
    if (!order.deliveryAddress?.trim()) return 'A delivery address is missing.';
    if (order.paymentMethod === 'RAZORPAY_UPI' && String(order.paymentStatus).toUpperCase() !== 'PAID') return 'Online payment must be confirmed first.';
    if (order.paymentMethod !== 'CASH_ON_DELIVERY' && order.paymentMethod !== 'RAZORPAY_UPI') return 'This order is not a delivery payment type.';
    return 'This order is not currently eligible for delivery.';
  }

  return (
    <AdminLayout>
      <div className="admin-page delivery-admin">
        <h1 className="admin-greeting admin-greeting-small">Delivery Management</h1>
        <p className="admin-sub">Manage delivery partners and assign eligible, paid or cash-on-delivery orders.</p>
        {error && <p className="sh-error" role="alert">{error}</p>}
        {notice && <p role="status" className="delivery-admin-notice">{notice}</p>}

        <section className="admin-section">
          <h2 className="admin-section-title">{editingId ? 'Edit delivery partner' : 'Add delivery partner'}</h2>
          <form className="menu-admin-form delivery-admin-form" onSubmit={saveBoy}>
            <label>Name<input required maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
            <label>Email<input required type="email" maxLength={150} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} /></label>
            <label>Phone<input required type="tel" maxLength={20} value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></label>
            <label>{editingId ? 'New password (optional)' : 'Temporary password'}<input type="password" minLength={8} autoComplete="new-password" required={!editingId} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} /></label>
            <label>Vehicle type<input maxLength={50} value={form.vehicleType} onChange={(event) => setForm({ ...form, vehicleType: event.target.value })} /></label>
            <label>Vehicle number<input maxLength={30} value={form.vehicleNumber} onChange={(event) => setForm({ ...form, vehicleNumber: event.target.value })} /></label>
            <label>Profile photo URL<input type="url" value={form.profilePhotoUrl} onChange={(event) => setForm({ ...form, profilePhotoUrl: event.target.value })} /></label>
            <div><button className="admin-view-btn" type="submit">{editingId ? 'Save changes' : 'Create account'}</button>{editingId && <button className="admin-view-btn" type="button" onClick={() => { setEditingId(null); setForm(emptyForm); }}>Cancel</button>}</div>
          </form>
        </section>

        <section className="admin-section">
          <h2 className="admin-section-title">Delivery partners</h2>
          {loading ? <p>Loading delivery partners...</p> : (
            <div className="admin-table-wrap">
              <table className="admin-table delivery-admin-table">
                <thead><tr><th>Name</th><th>Contact</th><th>Vehicle</th><th>Availability</th><th>Account</th><th>Actions</th></tr></thead>
                <tbody>{boys.length === 0 ? <tr><td colSpan={6} className="admin-empty-cell">No delivery partners yet.</td></tr> : boys.map((boy) => (
                  <tr key={boy.id}>
                    <td>{boy.name || boy.fullName}</td><td>{boy.email}<br />{boy.phone}</td><td>{boy.vehicleType || '—'} · {boy.vehicleNumber || '—'}</td>
                    <td>{(boy.available ?? boy.isAvailable) ? 'Available' : 'Busy / Offline'}</td><td>{(boy.active ?? boy.isActive) ? 'Active' : 'Inactive'}</td>
                    <td><button className="admin-view-btn" type="button" onClick={() => editBoy(boy)}>Edit</button> <button className="admin-view-btn" type="button" disabled={busyId === boy.id} onClick={() => void toggleActive(boy)}>{(boy.active ?? boy.isActive) ? 'Deactivate' : 'Activate'}</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>

        <section className="admin-section">
          <h2 className="admin-section-title">Assign deliveries</h2>
          <p className="admin-sub">Choose an available delivery partner. New assignments appear in that partner&apos;s dashboard within a few seconds.</p>
          <p className="delivery-assignment-count">{queueOrders.length} unassigned in the server queue · {assignableOrders.length} eligible to assign or reassign · {blockedOrders.length} waiting or not eligible</p>
          {loading ? <p>Loading orders...</p> : assignableOrders.length === 0 ? <p className="admin-empty-cell">No eligible orders to assign.</p> : (
            <div className="delivery-assignment-list">
              {assignableOrders.map((order) => {
                const existing = deliveryByOrder.get(String(order.id ?? order.orderId));
                const orderId = order.id ?? order.orderId;
                return (
                  <article className="delivery-assignment-card" key={orderId}>
                    <div><strong>Order #{orderId} · {order.customerName}</strong><p>{order.deliveryAddress || 'Address not provided'} · {order.paymentMethod} / {order.paymentStatus}</p><small>Delivery: {existing?.status || 'Not assigned'}{existing?.courier?.fullName ? ` · ${existing.courier.fullName}` : ''}</small></div>
                    <div className="delivery-assignment-actions">
                      <select aria-label={`Delivery partner for order ${orderId}`} value={assignments[orderId] || ''} onChange={(event) => setAssignments({ ...assignments, [orderId]: event.target.value })}>
                        <option value="">Select available partner</option>
                        {boys.filter((boy) => (boy.active ?? boy.isActive) !== false && (boy.available ?? boy.isAvailable)).map((boy) => <option key={boy.id} value={boy.id}>{boy.name || boy.fullName} · {boy.vehicleNumber || 'vehicle not set'}</option>)}
                      </select>
                      <button type="button" className="admin-view-btn" disabled={busyId === orderId || !assignments[orderId]} onClick={() => void submitAssignment(orderId)}>{existing ? 'Reassign' : 'Assign'}</button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {blockedOrders.length > 0 && (
          <section className="admin-section">
            <h2 className="admin-section-title">Orders waiting for delivery eligibility</h2>
            <div className="delivery-blocked-orders">
              {blockedOrders.map((order) => {
                const orderId = order.id ?? order.orderId;
                return <article key={orderId}><strong>Order #{orderId} · {order.customerName || 'Customer'}</strong><span>{assignmentBlockReason(order)}</span></article>;
              })}
            </div>
          </section>
        )}

        <section className="admin-section">
          <h2 className="admin-section-title">Live delivery status</h2>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>Order</th><th>Delivery partner</th><th>Status</th><th>Last location update</th></tr></thead>
              <tbody>{deliveries.length === 0 ? <tr><td colSpan={4} className="admin-empty-cell">No deliveries created yet.</td></tr> : deliveries.map((delivery) => (
                <tr key={delivery.assignmentId}><td>#{deliveryOrderId(delivery)}</td><td>{delivery.courier?.fullName || 'Unassigned'}</td><td>{String(delivery.status || '').replaceAll('_', ' ')}</td><td>{delivery.locationUpdatedAt ? new Date(delivery.locationUpdatedAt).toLocaleString() : 'Not shared'}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      </div>
    </AdminLayout>
  );
}
