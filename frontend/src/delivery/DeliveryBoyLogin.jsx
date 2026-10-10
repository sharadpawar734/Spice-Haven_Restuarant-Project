import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { hasAuthToken, loginDeliveryBoy, saveAuthToken } from '../services/api.js';
import '../admin/shared/admin.css';

export default function DeliveryBoyLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  if (hasAuthToken('DELIVERY_BOY')) return <Navigate to="/delivery/dashboard" replace />;

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const result = await loginDeliveryBoy({ email: email.trim(), password });
      saveAuthToken('DELIVERY_BOY', result.token);
      localStorage.setItem('spicehaven_delivery_profile', JSON.stringify({
        id: result.id,
        fullName: result.name,
        email: result.email,
        phone: result.phone,
        role: result.role,
      }));
      navigate('/delivery/dashboard', { replace: true });
    } catch (requestError) {
      setError(requestError.message || 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="admin-login">
      <form className="admin-login-card" onSubmit={submit}>
        <Link className="delivery-auth-home" to="/delivery">← Delivery partner options</Link>
        <p className="delivery-auth-eyebrow">SPICE HAVEN · DELIVERY PORTAL</p>
        <h1>Delivery Partner Sign In</h1>
        <p>Sign in to view and manage your assigned deliveries.</p>
        {error && <p className="sh-error" role="alert">{error}</p>}
        <label>Email<input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
        <label>Password<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label>
        <button type="submit" className="admin-view-btn" disabled={loading}>{loading ? 'Signing in...' : 'Sign In'}</button>
        <div className="delivery-auth-switches">
          <p>Need an account? <Link to="/delivery/register">Register as a delivery partner</Link></p>
          <p>Restaurant administrator? <Link to="/admin/login">Switch to Admin Login</Link></p>
        </div>
      </form>
    </main>
  );
}
