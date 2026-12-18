import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { applyAsBusOperator, getMyOperatorProfile } from '../../services/operatorService';
import { ROLES } from '../../utils/constants';

const LICENSE_REGEX = /^[A-Z0-9-]+$/;
const PHONE_REGEX = /^\+?[0-9]{10,15}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateOperatorForm(form) {
  const errors = {};
  const companyName = form.companyName.trim();
  const licenseNumber = form.licenseNumber.trim().toUpperCase();
  const contactPhone = form.contactPhone.trim();
  const contactEmail = form.contactEmail.trim().toLowerCase();

  if (companyName.length < 2 || companyName.length > 120) {
    errors.companyName = 'Company name must be between 2 and 120 characters.';
  }

  if (licenseNumber.length < 5 || licenseNumber.length > 50 || !LICENSE_REGEX.test(licenseNumber)) {
    errors.licenseNumber =
      'Business licence number must be 5–50 characters (letters, numbers, hyphens only).';
  }

  if (!PHONE_REGEX.test(contactPhone)) {
    errors.contactPhone = 'Contact phone must be 10 to 15 digits (optional leading +).';
  }

  if (!EMAIL_REGEX.test(contactEmail)) {
    errors.contactEmail = 'Please enter a valid contact email address.';
  }

  return {
    errors,
    sanitized: { companyName, licenseNumber, contactPhone, contactEmail },
  };
}

export function OperatorApplicationPage() {
  const { user, refreshUser } = useAuth();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [operator, setOperator] = useState(null);
  const [reapplying, setReapplying] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const syncedVerifiedRoleRef = useRef(false);

  const [form, setForm] = useState({
    companyName: '',
    licenseNumber: '',
    contactPhone: '',
    contactEmail: '',
  });

  const loadApplication = useCallback(async (signal) => {
    try {
      const response = await getMyOperatorProfile(signal);
      if (signal?.aborted) return null;
      const fetchedOperator = response?.data?.operator || null;
      setOperator(fetchedOperator);
      setError('');
      return fetchedOperator;
    } catch (err) {
      if (err.name === 'AbortError') return null;
      setError(err.message || 'Failed to load bus operator application status.');
      return null;
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getMyOperatorProfile(controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        setOperator(response?.data?.operator || null);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setError(err.message || 'Failed to load bus operator application status.');
        setLoading(false);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (
      operator?.verificationStatus === 'verified' &&
      user?.role !== ROLES.BUS_OPERATOR &&
      !syncedVerifiedRoleRef.current
    ) {
      syncedVerifiedRoleRef.current = true;
      refreshUser();
    }
  }, [operator?.verificationStatus, user?.role, refreshUser]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting || (operator && operator.verificationStatus !== 'rejected')) return;

    setError('');
    setSuccess('');

    const { errors, sanitized } = validateOperatorForm(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setError('Please fix the highlighted fields before submitting.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const response = await applyAsBusOperator(sanitized);
      setOperator(response?.data?.operator || null);
      setReapplying(false);
      setSuccess(
        response?.message ||
          'Bus operator application submitted and awaiting administrator verification.'
      );
    } catch (err) {
      if (Array.isArray(err.details) && err.details.length > 0) {
        const apiFieldErrors = {};
        for (const issue of err.details) {
          if (issue.path && issue.message && !apiFieldErrors[issue.path]) {
            apiFieldErrors[issue.path] = issue.message;
          }
        }
        setFieldErrors(apiFieldErrors);
        setError(err.details[0]?.message || err.message || 'Validation failed.');
      } else {
        setError(err.message || 'Unable to submit bus operator application.');
      }
      // Re-sync backend status in case of duplicate/conflict
      if (err.status === 409) {
        await loadApplication();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRefreshStatus = async () => {
    if (submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const [latestOperator] = await Promise.all([loadApplication(), refreshUser()]);
      if (latestOperator?.verificationStatus === 'verified') {
        setSuccess('Your Bus Operator application is verified and your role has been updated.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isPromotedOperator = user?.role === ROLES.BUS_OPERATOR;

  return (
    <main className="page-center">
      <section className="panel wide-panel">
        <span className="eyebrow">Bus Operator Onboarding</span>
        <h1>Bus Operator Application</h1>

        {loading && (
          <div className="status-box status-loading">
            <strong>Loading bus operator application status...</strong>
          </div>
        )}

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

        {!loading && operator && (
          <div className="profile-card">
            <div className="ride-item-top">
              <h2>Application Status</h2>
              <span className={`status-pill status-${operator.verificationStatus}`}>
                {operator.verificationStatus}
              </span>
            </div>

            {operator.verificationStatus === 'pending' && (
              <p className="muted-text">
                Under admin review. Your account will be promoted to Bus Operator once verified.
              </p>
            )}

            {operator.verificationStatus === 'rejected' && (
              <div className="alert alert-error">
                <strong>Application Rejected:</strong>{' '}
                {operator.rejectionReason || 'No reason provided.'}
                <p className="muted-text rf-mt-xs">
                  Update your details below and resubmit for review.
                </p>
              </div>
            )}

            {operator.verificationStatus === 'verified' && (
              <div className="alert alert-success">
                Verified Bus Operator. Manage your buses, routes, and schedules from the Operator
                Dashboard.
              </div>
            )}

            <dl className="status-details">
              <div>
                <dt>Company Name</dt>
                <dd>{operator.companyName}</dd>
              </div>
              <div>
                <dt>Business Licence</dt>
                <dd>{operator.licenseNumberMasked}</dd>
              </div>
              <div>
                <dt>Contact Phone</dt>
                <dd>{operator.contactPhone}</dd>
              </div>
              <div>
                <dt>Contact Email</dt>
                <dd>{operator.contactEmail}</dd>
              </div>
            </dl>

            <div className="action-row">
              {isPromotedOperator ? (
                <Link to="/operator" className="primary-button">
                  Go to Bus Operator Dashboard
                </Link>
              ) : operator.verificationStatus === 'rejected' && user?.role === ROLES.RIDER ? (
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => {
                    setForm({
                      companyName: operator.companyName || '',
                      licenseNumber: '',
                      contactPhone: operator.contactPhone || '',
                      contactEmail: operator.contactEmail || '',
                    });
                    setReapplying(true);
                    setError('');
                    setSuccess('');
                  }}
                  disabled={submitting}
                >
                  {reapplying ? 'Editing Reapplication Below' : 'Edit & Reapply'}
                </button>
              ) : (
                <button
                  type="button"
                  className="primary-button"
                  onClick={handleRefreshStatus}
                  disabled={submitting}
                >
                  {submitting ? 'Checking...' : 'Check Approval Status'}
                </button>
              )}

              {user?.role === ROLES.RIDER && (
                <Link to="/rider" className="secondary-button">
                  Back to Rider Dashboard
                </Link>
              )}
            </div>
          </div>
        )}

        {!loading && !operator && user?.role !== ROLES.RIDER && (
          <div className="status-box">
            <strong>Bus Operator application unavailable</strong>
            <p className="muted-text">
              Only active Rider accounts can submit a new Bus Operator application.
            </p>
          </div>
        )}

        {!loading && (!operator || (operator.verificationStatus === 'rejected' && reapplying)) && user?.role === ROLES.RIDER && (
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <p className="muted-text">
              Submit your company and transport permit details. An administrator must verify your
              application before your account is promoted to Bus Operator.
            </p>

            <div className="coord-row">
              <div className="field">
                <label htmlFor="op-company">Company Name</label>
                <input
                  id="op-company"
                  name="companyName"
                  type="text"
                  placeholder="GreenLine Coaches Pvt Ltd"
                  value={form.companyName}
                  onChange={handleChange}
                  disabled={submitting}
                  required
                />
                {fieldErrors.companyName && (
                  <span className="field-error" role="alert">
                    {fieldErrors.companyName}
                  </span>
                )}
              </div>

              <div className="field">
                <label htmlFor="op-license">Business Licence Number</label>
                <input
                  id="op-license"
                  name="licenseNumber"
                  type="text"
                  placeholder="OP-KA-2026-001"
                  value={form.licenseNumber}
                  onChange={handleChange}
                  disabled={submitting}
                  required
                />
                {fieldErrors.licenseNumber && (
                  <span className="field-error" role="alert">
                    {fieldErrors.licenseNumber}
                  </span>
                )}
              </div>
            </div>

            <div className="coord-row">
              <div className="field">
                <label htmlFor="op-phone">Contact Phone</label>
                <input
                  id="op-phone"
                  name="contactPhone"
                  type="tel"
                  placeholder="+919876543210"
                  value={form.contactPhone}
                  onChange={handleChange}
                  disabled={submitting}
                  required
                />
                {fieldErrors.contactPhone && (
                  <span className="field-error" role="alert">
                    {fieldErrors.contactPhone}
                  </span>
                )}
              </div>

              <div className="field">
                <label htmlFor="op-email">Contact Email</label>
                <input
                  id="op-email"
                  name="contactEmail"
                  type="email"
                  placeholder="operations@greenline.in"
                  value={form.contactEmail}
                  onChange={handleChange}
                  disabled={submitting}
                  required
                />
                {fieldErrors.contactEmail && (
                  <span className="field-error" role="alert">
                    {fieldErrors.contactEmail}
                  </span>
                )}
              </div>
            </div>

            <div className="action-row">
              <button type="submit" className="primary-button" disabled={submitting}>
                {submitting ? 'Submitting...' : 'Submit Application'}
              </button>
              <Link to="/rider" className="secondary-button">
                Cancel
              </Link>
            </div>
          </form>
        )}
      </section>
    </main>
  );
}
