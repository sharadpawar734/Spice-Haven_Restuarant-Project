import { useState } from 'react';
import { Link } from 'react-router-dom';
import { registerDeliveryBoy } from '../services/api.js';
import '../admin/shared/admin.css';
import './delivery.css';

export default function DeliveryBoyRegistration() {
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [error, setError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  function update(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      await registerDeliveryBoy({
        ...form,
        fullName: form.fullName.trim(),
        email: form.email.trim(),
        phone: form.phone.trim().replace(/[^\d+]/g, ''),
      });
      setSubmitted(true);
    } catch (requestError) {
      setError(requestError.message || 'Unable to submit your registration.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="delivery-auth-page">
      <section className="delivery-auth-card">
        <Link className="delivery-auth-home" to="/delivery">← Delivery partner options</Link>
        {submitted ? (
          <div className="delivery-registration-success" role="status">
            <span className="delivery-success-mark" aria-hidden="true">✓</span>
            <p className="delivery-auth-eyebrow">APPLICATION RECEIVED</p>
            <h1>Thanks for applying, {form.fullName.trim().split(/\s+/)[0]}.</h1>
            <p>Your delivery account is ready. Sign in with the email and password you just created to access your dashboard.</p>
            <Link className="delivery-auth-primary" to="/delivery/login">Continue to Delivery Boy Login</Link>
          </div>
        ) : (
          <>
            <p className="delivery-auth-eyebrow">JOIN OUR TEAM</p>
            <h1>Delivery Boy Registration</h1>
            <p className="delivery-auth-intro">Create your delivery account to start managing assigned orders.</p>
            {error && <p className="sh-error" role="alert">{error}</p>}
            <form className="delivery-auth-form" onSubmit={submit}>
              <label>Full name<input autoComplete="name" maxLength={100} value={form.fullName} onChange={(event) => update('fullName', event.target.value)} required /></label>
              <label>Email address<input type="email" autoComplete="email" maxLength={150} value={form.email} onChange={(event) => update('email', event.target.value)} required /></label>
              <label>Phone number<input type="tel" autoComplete="tel" inputMode="tel" pattern="\+?[0-9]{10,13}" title="Enter 10 to 13 digits, optionally starting with +" maxLength={14} value={form.phone} onChange={(event) => update('phone', event.target.value)} required /></label>
              <label>Password<input type="password" autoComplete="new-password" minLength={8} maxLength={72} value={form.password} onChange={(event) => update('password', event.target.value)} required /></label>
              <button className="delivery-auth-primary" type="submit" disabled={loading}>{loading ? 'Submitting application…' : 'Submit registration'}</button>
            </form>
            <p className="delivery-auth-admin-link">Already registered? <Link to="/delivery/login">Delivery Boy Login</Link></p>
          </>
        )}
      </section>
    </main>
  );
}
