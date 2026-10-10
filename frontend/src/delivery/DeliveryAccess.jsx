import { Link, Navigate } from 'react-router-dom';
import { hasAuthToken } from '../services/api.js';
import '../admin/shared/admin.css';
import './delivery.css';

export default function DeliveryAccess() {
  if (hasAuthToken('DELIVERY_BOY')) return <Navigate to="/delivery/dashboard" replace />;

  return (
    <main className="delivery-auth-page">
      <section className="delivery-auth-card delivery-access-card">
        <Link className="delivery-auth-home" to="/">← Back to Spice Haven</Link>
        <p className="delivery-auth-eyebrow">SPICE HAVEN · DELIVERY PORTAL</p>
        <h1>Welcome, delivery partner</h1>
        <p className="delivery-auth-intro">Choose an option to join the team or manage your deliveries.</p>
        <div className="delivery-access-options">
          <Link className="delivery-access-option" to="/delivery/login">
            <span className="delivery-access-icon" aria-hidden="true">→</span>
            <span><strong>Delivery Boy Login</strong><small>Sign in to view your assigned orders.</small></span>
          </Link>
          <Link className="delivery-access-option" to="/delivery/register">
            <span className="delivery-access-icon" aria-hidden="true">+</span>
            <span><strong>Delivery Boy Registration</strong><small>Apply to become a Spice Haven delivery partner.</small></span>
          </Link>
        </div>
        <p className="delivery-auth-admin-link">Restaurant administrator? <Link to="/admin/login">Admin Login</Link></p>
      </section>
    </main>
  );
}
