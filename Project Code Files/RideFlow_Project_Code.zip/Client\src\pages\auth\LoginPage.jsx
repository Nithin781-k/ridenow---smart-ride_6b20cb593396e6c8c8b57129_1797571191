import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { getDashboardPathForRole, ROLES } from '../../utils/constants';
import { RideFlowLogo } from '../../components/common/RideFlowLogo';
import { IndiaMobilityMap } from '../../components/common/IndiaMobilityMap';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage({ mode = 'user' }) {
  const isAdminMode = mode === 'admin';
  const { login } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({ email: '', password: '' });
  const [showPassword, setShowPassword] = useState(false);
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
    const trimmedEmail = form.email.trim();
    if (!EMAIL_PATTERN.test(trimmedEmail)) {
      nextErrors.email = 'Please enter a valid email address.';
    }
    if (!form.password) {
      nextErrors.password = 'Please enter your password.';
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
      setError('Please review the highlighted fields below.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const user = await login({
        email: form.email.trim(),
        password: form.password,
        loginType: isAdminMode ? 'admin' : 'user',
      });

      if (isAdminMode && user?.role !== ROLES.ADMIN) {
        setError(
          'This login portal is restricted to existing Admin accounts. Please use User Login.'
        );
        return;
      }

      setSuccess('Welcome back! Redirecting to your dashboard...');
      navigate(getDashboardPathForRole(user?.role), { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to sign in. Please verify your email and password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="rf-auth-page">
      <div className="rf-auth-shell">
        <aside className="rf-auth-showcase" aria-label="RideFlow network overview">
          <div className="rf-auth-showcase-head">
            <RideFlowLogo variant="full" size="md" />
            <h2>
              {isAdminMode
                ? 'Administrator Portal'
                : 'Every ride. One account.'}
            </h2>
            <p className="muted-text">
              {isAdminMode
                ? 'Verify partners, monitor operations, and review support.'
                : 'Book local rides or reserved bus seats from one account.'}
            </p>
          </div>

          <IndiaMobilityMap compact />

          <ul className="rf-auth-highlights">
            <li>
              <span className="rf-check-badge" aria-hidden="true">
                &#10003;
              </span>
              <span>
                {isAdminMode
                  ? 'Server-verified administrator access'
                  : 'Upfront fares across Bike, Auto & Cab'}
              </span>
            </li>
            <li>
              <span className="rf-check-badge" aria-hidden="true">
                &#10003;
              </span>
              <span>
                {isAdminMode
                  ? 'Admin access is restricted to existing accounts'
                  : '5-minute bus seat holds and secure checkout'}
              </span>
            </li>
          </ul>
        </aside>

        <section className="rf-auth-card" aria-labelledby="login-heading">
          <div className="rf-back-row">
            <Link to="/login" className="secondary-button small">
              &larr; Back to Login Selection
            </Link>
            <Link to="/" className="nav-link">
              Home
            </Link>
          </div>

          <div>
            <span
              className={`rf-mode-pill ${isAdminMode ? 'rf-mode-pill--cab' : 'rf-mode-pill--bike'}`}
            >
              {isAdminMode ? 'Admin Accounts Only' : 'Rider • Driver • Bus Operator'}
            </span>
            <h1 id="login-heading" className="rf-mt-sm">
              {isAdminMode ? 'Admin Login' : 'User Login'}
            </h1>
            <p className="muted-text">
              {isAdminMode
                ? 'Enter your Administrator email and password.'
                : 'Enter your email and password.'}
            </p>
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
              <label htmlFor="login-email">Email Address</label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                placeholder={isAdminMode ? 'admin@rideflow.example.com' : 'you@example.com'}
                value={form.email}
                onChange={handleChange}
                disabled={submitting}
                aria-invalid={Boolean(fieldErrors.email)}
                required
              />
              {fieldErrors.email && <span className="field-error">{fieldErrors.email}</span>}
            </div>

            <div className="field">
              <label htmlFor="login-password">Password</label>
              <div className="rf-input-wrap">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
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

            <button type="submit" className="primary-button full-width" disabled={submitting}>
              {submitting
                ? 'Signing in...'
                : isAdminMode
                  ? 'Sign In to Admin Portal'
                  : 'Sign In'}
            </button>
          </form>

          <div className="rf-role-note">
            {isAdminMode
              ? 'Not an Admin? Go back and choose User Login.'
              : 'Want to drive or operate buses? Apply after signing up.'}
          </div>

          <div className="rf-auth-links">
            <p className="auth-footer">
              New to RideFlow? <Link to="/register">Create a rider account</Link>
            </p>
            <p className="auth-footer">
              {isAdminMode ? (
                <>
                  Signing in as a Rider, Driver, or Operator?{' '}
                  <Link to="/login/user">Switch to User Login</Link>
                </>
              ) : (
                <>
                  Looking for bus routes? <Link to="/buses">Browse public schedules</Link>
                </>
              )}
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
