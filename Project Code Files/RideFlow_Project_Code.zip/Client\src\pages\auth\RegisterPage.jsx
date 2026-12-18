import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { getDashboardPathForRole } from '../../utils/constants';
import { RideFlowLogo } from '../../components/common/RideFlowLogo';
import { IndiaMobilityMap } from '../../components/common/IndiaMobilityMap';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9]{10,15}$/;

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [success, setSuccess] = useState('');

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    if (fieldErrors[name]) {
      setFieldErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const validateForm = () => {
    const nextErrors = {};
    if (form.name.trim().length < 2) {
      nextErrors.name = 'Full name must be at least 2 characters.';
    }
    if (!EMAIL_PATTERN.test(form.email.trim())) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (!PHONE_PATTERN.test(form.phone.trim())) {
      nextErrors.phone = 'Enter 10 to 15 digits (optional leading +91).';
    }
    if (form.password.length < 8) {
      nextErrors.password = 'Password must be at least 8 characters long.';
    }
    if (!form.confirmPassword || form.password !== form.confirmPassword) {
      nextErrors.confirmPassword = 'Passwords do not match.';
    }
    return nextErrors;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    const nextErrors = validateForm();
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError('Please fix the highlighted fields before creating your account.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const user = await register({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
      });
      setSuccess('Rider account created successfully. Redirecting...');
      navigate(getDashboardPathForRole(user?.role || 'rider'), { replace: true });
    } catch (err) {
      const detailMsg = err.details?.[0]?.message;
      setError(detailMsg || err.message || 'Registration failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="rf-auth-page">
      <div className="rf-auth-shell">
        <aside className="rf-auth-showcase" aria-label="RideFlow rider onboarding highlights">
          <div className="rf-stack-sm">
            <RideFlowLogo variant="full" size="md" />
            <h2>Every ride. One account.</h2>
            <p className="muted-text">
              Book bikes, city cabs, and intercity bus seats from one dashboard.
            </p>
          </div>

          <IndiaMobilityMap compact />

          <ul className="rf-auth-highlights">
            <li>
              <span className="rf-check-badge" aria-hidden="true">
                &#10003;
              </span>
              <span>Start with a Rider account</span>
            </li>
            <li>
              <span className="rf-check-badge" aria-hidden="true">
                &#10003;
              </span>
              <span>Want to drive or operate buses? Apply after signing up</span>
            </li>
          </ul>
        </aside>

        <section className="rf-auth-card" aria-labelledby="register-heading">
          <div>
            <span className="eyebrow">Sign Up</span>
            <h1 id="register-heading">Create Account</h1>
            <p className="muted-text">Start with a Rider account.</p>
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          )}

          {success && (
            <div className="alert alert-success" role="status">
              {success}
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label htmlFor="reg-name">Full Name</label>
              <input
                id="reg-name"
                name="name"
                type="text"
                autoComplete="name"
                placeholder="Aarav Sharma"
                value={form.name}
                onChange={handleChange}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.name)}
                required
              />
              {fieldErrors.name && <span className="field-error">{fieldErrors.name}</span>}
            </div>

            <div className="coord-row">
              <div className="field">
                <label htmlFor="reg-email">Email Address</label>
                <input
                  id="reg-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={form.email}
                  onChange={handleChange}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.email)}
                  required
                />
                {fieldErrors.email && <span className="field-error">{fieldErrors.email}</span>}
              </div>

              <div className="field">
                <label htmlFor="reg-phone">Mobile Number</label>
                <input
                  id="reg-phone"
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  placeholder="+919876543210"
                  value={form.phone}
                  onChange={handleChange}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.phone)}
                  required
                />
                {fieldErrors.phone && <span className="field-error">{fieldErrors.phone}</span>}
              </div>
            </div>

            <div className="field">
              <label htmlFor="reg-password">Password</label>
              <div className="rf-input-wrap">
                <input
                  id="reg-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Minimum 8 characters"
                  value={form.password}
                  onChange={handleChange}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.password)}
                  required
                />
                <button
                  type="button"
                  className="rf-password-toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  disabled={submitting}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              {fieldErrors.password && <span className="field-error">{fieldErrors.password}</span>}
            </div>

            <div className="field">
              <label htmlFor="reg-confirm">Confirm Password</label>
              <div className="rf-input-wrap">
                <input
                  id="reg-confirm"
                  name="confirmPassword"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Re-enter your password"
                  value={form.confirmPassword}
                  onChange={handleChange}
                  disabled={submitting}
                  aria-invalid={Boolean(fieldErrors.confirmPassword)}
                  required
                />
                <button
                  type="button"
                  className="rf-password-toggle"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-pressed={showConfirmPassword}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  disabled={submitting}
                >
                  {showConfirmPassword ? 'Hide' : 'Show'}
                </button>
              </div>
              {fieldErrors.confirmPassword && (
                <span className="field-error">{fieldErrors.confirmPassword}</span>
              )}
            </div>

            <button type="submit" className="primary-button full-width" disabled={submitting}>
              {submitting ? 'Creating account...' : 'Create Account'}
            </button>
          </form>

          <div className="rf-role-note">
            Want to drive or operate buses? Apply after signing up. Admin access is restricted to
            authorized accounts only.
          </div>

          <div className="rf-auth-links">
            <p className="auth-footer">
              Already have an account? <Link to="/login">Sign in</Link>
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
