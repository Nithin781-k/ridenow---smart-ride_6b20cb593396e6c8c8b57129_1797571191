import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { applyAsDriver, getMyDriverProfile } from '../../services/driverService';
import { ROLES } from '../../utils/constants';

const LICENSE_REGEX = /^[A-Z0-9-]+$/;

export function DriverApplicationPage() {
  const { user, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [profile, setProfile] = useState(null);
  const [vehicles, setVehicles] = useState([]);
  const [reapplying, setReapplying] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [form, setForm] = useState({
    licenseNumber: '',
    licenseExpiry: '',
    vehicleType: 'auto',
    make: '',
    model: '',
    color: '',
    plateNumber: '',
    seatCapacity: '3',
  });

  const loadApplication = useCallback(async (signal) => {
    try {
      const response = await getMyDriverProfile(signal);
      if (signal?.aborted) return;
      setProfile(response?.data?.profile || null);
      setVehicles(response?.data?.vehicles || []);
      setError('');
    } catch (err) {
      if (err.name === 'AbortError') return;
      setError(err.message || 'Failed to load driver application status.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getMyDriverProfile(controller.signal)
      .then((response) => {
        setProfile(response?.data?.profile || null);
        setVehicles(response?.data?.vehicles || []);
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setError(err.message || 'Failed to load driver application status.');
        setLoading(false);
      });
    return () => controller.abort();
  }, []);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    const licenseNumber = form.licenseNumber.trim().toUpperCase();
    const plateNumber = form.plateNumber.trim().toUpperCase();
    const seatCapacity = Number(form.seatCapacity);

    if (licenseNumber.length < 5 || !LICENSE_REGEX.test(licenseNumber)) {
      setError('License number must be at least 5 characters (letters, numbers, hyphens).');
      return;
    }
    if (!form.licenseExpiry || new Date(form.licenseExpiry) <= new Date()) {
      setError('License expiry date must be in the future.');
      return;
    }
    if (form.make.trim().length < 2 || !form.model.trim() || form.color.trim().length < 2) {
      setError('Please enter valid vehicle make, model, and color.');
      return;
    }
    if (plateNumber.length < 4 || !LICENSE_REGEX.test(plateNumber)) {
      setError('Plate number must be at least 4 characters (letters, numbers, hyphens).');
      return;
    }
    if (!Number.isInteger(seatCapacity) || seatCapacity < 1 || seatCapacity > 6) {
      setError('Seat capacity must be a whole number between 1 and 6.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await applyAsDriver({
        licenseNumber,
        licenseExpiry: form.licenseExpiry,
        vehicle: {
          vehicleType: form.vehicleType,
          make: form.make.trim(),
          model: form.model.trim(),
          color: form.color.trim(),
          plateNumber,
          seatCapacity,
        },
      });
      setProfile(response?.data?.profile || null);
      setVehicles(response?.data?.vehicle ? [response.data.vehicle] : []);
      setReapplying(false);
      setSuccess('Driver application submitted. Waiting for administrator verification.');
    } catch (err) {
      const detail = err.details?.[0]?.message;
      setError(detail || err.message || 'Unable to submit driver application.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckRolePromotion = async () => {
    setSubmitting(true);
    try {
      const updatedUser = await refreshUser();
      await loadApplication();
      if (updatedUser?.role === ROLES.DRIVER) {
        navigate('/driver', { replace: true });
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="page-center">
      <section className="panel wide-panel">
        <span className="eyebrow">Driver Onboarding</span>
        <h1>Driver Application</h1>

        {loading && (
          <div className="status-box status-loading">
            <strong>Loading driver application status...</strong>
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

        {!loading && profile && (
          <div className="profile-card">
            <div className="ride-item-top">
              <h2>Application Status</h2>
              <span className={`status-pill status-${profile.verificationStatus}`}>
                {profile.verificationStatus}
              </span>
            </div>

            {profile.verificationStatus === 'pending' && (
              <p className="muted-text">
                Under admin review. You can accept rides once verified.
              </p>
            )}

            {profile.verificationStatus === 'rejected' && (
              <div className="alert alert-error">
                <strong>Application Rejected:</strong>{' '}
                {profile.rejectionReason || 'Please contact support for details.'}
              </div>
            )}

            {profile.verificationStatus === 'verified' && (
              <div className="alert alert-success">
                Your driver profile is verified!
              </div>
            )}

            <dl className="status-details">
              <div>
                <dt>Licence</dt>
                <dd>{profile.licenseNumberMasked}</dd>
              </div>
              <div>
                <dt>Expiry</dt>
                <dd>{new Date(profile.licenseExpiry).toLocaleDateString()}</dd>
              </div>
            </dl>

            {vehicles.length > 0 && (
              <div className="status-box">
                <strong>Registered Vehicle</strong>
                {vehicles.map((v) => (
                  <p key={v.id} className="muted-text">
                    {v.vehicleType.toUpperCase()} • {v.make} {v.model} ({v.color}) •{' '}
                    <code>{v.plateNumber}</code> • {v.seatCapacity} seats
                  </p>
                ))}
              </div>
            )}

            <div className="action-row">
              {user?.role === ROLES.DRIVER ? (
                <Link to="/driver" className="primary-button">
                  Go to Driver Dashboard
                </Link>
              ) : profile.verificationStatus === 'rejected' && user?.role === ROLES.RIDER ? (
                <button
                  type="button"
                  className="primary-button"
                  onClick={() => {
                    const primaryVeh = vehicles[0];
                    setForm((prev) => ({
                      ...prev,
                      licenseNumber: '',
                      licenseExpiry: '',
                      vehicleType: primaryVeh?.vehicleType || prev.vehicleType,
                      make: primaryVeh?.make || prev.make,
                      model: primaryVeh?.model || prev.model,
                      color: primaryVeh?.color || prev.color,
                      plateNumber: primaryVeh?.plateNumber || prev.plateNumber,
                      seatCapacity: primaryVeh?.seatCapacity ? String(primaryVeh.seatCapacity) : prev.seatCapacity,
                    }));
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
                  onClick={handleCheckRolePromotion}
                  disabled={submitting}
                >
                  {submitting ? 'Checking...' : 'Check Approval Status'}
                </button>
              )}
              <Link to="/rider" className="secondary-button">
                Back to Rider Dashboard
              </Link>
            </div>
          </div>
        )}

        {!loading && (!profile || (profile.verificationStatus === 'rejected' && reapplying)) && user?.role === ROLES.RIDER && (
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <p className="muted-text">
              Submit your driving licence and vehicle details. An administrator will review and
              verify your account before you can accept local rides.
            </p>

            <div className="coord-row">
              <div className="field">
                <label htmlFor="drv-license">Driving Licence Number</label>
                <input
                  id="drv-license"
                  name="licenseNumber"
                  type="text"
                  placeholder="KA01-202600123"
                  value={form.licenseNumber}
                  onChange={handleChange}
                  disabled={submitting}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="drv-expiry">Licence Expiry Date</label>
                <input
                  id="drv-expiry"
                  name="licenseExpiry"
                  type="date"
                  value={form.licenseExpiry}
                  onChange={handleChange}
                  disabled={submitting}
                  required
                />
              </div>
            </div>

            <div className="coord-row">
              <div className="field">
                <label htmlFor="drv-vtype">Vehicle Type</label>
                <select
                  id="drv-vtype"
                  name="vehicleType"
                  value={form.vehicleType}
                  onChange={handleChange}
                  disabled={submitting}
                >
                  <option value="bike">Bike</option>
                  <option value="auto">Auto</option>
                  <option value="cab">Cab</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="drv-plate">Plate Number</label>
                <input
                  id="drv-plate"
                  name="plateNumber"
                  type="text"
                  placeholder="KA01AB1234"
                  value={form.plateNumber}
                  onChange={handleChange}
                  disabled={submitting}
                  required
                />
              </div>
            </div>

            <div className="coord-row">
              <div className="field">
                <label htmlFor="drv-make">Vehicle Make</label>
                <input
                  id="drv-make"
                  name="make"
                  type="text"
                  placeholder="Bajaj / Maruti / Honda"
                  value={form.make}
                  onChange={handleChange}
                  disabled={submitting}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="drv-model">Vehicle Model</label>
                <input
                  id="drv-model"
                  name="model"
                  type="text"
                  placeholder="RE Compact / Swift"
                  value={form.model}
                  onChange={handleChange}
                  disabled={submitting}
                  required
                />
              </div>
            </div>

            <div className="coord-row">
              <div className="field">
                <label htmlFor="drv-color">Vehicle Color</label>
                <input
                  id="drv-color"
                  name="color"
                  type="text"
                  placeholder="Yellow / White"
                  value={form.color}
                  onChange={handleChange}
                  disabled={submitting}
                  required
                />
              </div>
              <div className="field">
                <label htmlFor="drv-seats">Seat Capacity (1–6)</label>
                <input
                  id="drv-seats"
                  name="seatCapacity"
                  type="number"
                  min="1"
                  max="6"
                  value={form.seatCapacity}
                  onChange={handleChange}
                  disabled={submitting}
                  required
                />
              </div>
            </div>

            <div className="action-row">
              <button type="submit" className="primary-button" disabled={submitting}>
                {submitting ? 'Submitting...' : 'Submit Driver Application'}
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
