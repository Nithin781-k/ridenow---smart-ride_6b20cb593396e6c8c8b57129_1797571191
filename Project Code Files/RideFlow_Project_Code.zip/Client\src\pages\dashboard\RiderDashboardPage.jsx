import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useSocket } from '../../hooks/useSocket';
import { ROLE_LABELS } from '../../utils/constants';
import { createRide, estimateRideFare, getMyRides } from '../../services/rideService';
import { BusBookingWorkflow } from '../../components/bus/BusBookingWorkflow';
import { RideReviewCard } from '../../components/reviews/RideReviewCard';
import { ActiveRideLivePanel } from '../../components/rides/ActiveRideLivePanel';
import { MyPaymentsSection } from '../../components/payments/MyPaymentsSection';
import {
  createRazorpayOrder,
  recordRazorpayFailure,
  verifyRazorpayPayment,
} from '../../services/paymentService';
import { openRazorpayCheckout } from '../../utils/razorpayCheckout';

const VEHICLE_OPTIONS = [
  { value: 'bike', label: 'Bike', hint: 'Quick solo ride' },
  { value: 'auto', label: 'Auto', hint: 'Everyday city hop' },
  { value: 'cab', label: 'Cab', hint: 'Comfortable AC ride' },
];

const SAMPLE_PRESETS = [
  {
    label: 'MG Road → Indiranagar',
    pickupAddress: 'MG Road Metro Station, Bengaluru',
    pickupLat: '12.9756',
    pickupLng: '77.6066',
    dropoffAddress: '100 Feet Road, Indiranagar, Bengaluru',
    dropoffLat: '12.9784',
    dropoffLng: '77.6408',
  },
  {
    label: 'Koramangala → Kempegowda Airport',
    pickupAddress: 'Koramangala 4th Block, Bengaluru',
    pickupLat: '12.9352',
    pickupLng: '77.6245',
    dropoffAddress: 'Kempegowda International Airport, Bengaluru',
    dropoffLat: '13.1986',
    dropoffLng: '77.7066',
  },
];

function formatInr(amount) {
  if (typeof amount !== 'number' || Number.isNaN(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function RiderDashboardPage() {
  const { user, logout, refreshUser } = useAuth();
  const { socket, connected } = useSocket();
  const navigate = useNavigate();

  const [activeServiceTab, setActiveServiceTab] = useState('rides');
  const [sessionBusy, setSessionBusy] = useState(false);
  const [sessionNote, setSessionNote] = useState('');

  const [form, setForm] = useState(() => ({
    pickupAddress: '',
    pickupLat: '',
    pickupLng: '',
    dropoffAddress: '',
    dropoffLat: '',
    dropoffLng: '',
    vehicleType: 'auto',
    preferredPaymentMethod:
      user?.preferences?.defaultPaymentMethod === 'razorpay' ? 'razorpay' : 'cash',
  }));

  const [estimating, setEstimating] = useState(false);
  const [booking, setBooking] = useState(false);
  const [payingRideId, setPayingRideId] = useState('');
  const [ridePaymentError, setRidePaymentError] = useState('');
  const [formError, setFormError] = useState('');
  const [estimate, setEstimate] = useState(null);
  const [createdRide, setCreatedRide] = useState(null);
  const [rideActionMessage, setRideActionMessage] = useState('');

  const [page, setPage] = useState(1);
  const [ridesState, setRidesState] = useState({
    loading: true,
    rides: [],
    pagination: { page: 1, limit: 5, total: 0, totalPages: 1 },
    error: '',
  });

  const loadRides = useCallback(async (targetPage, signal) => {
    try {
      const response = await getMyRides({ page: targetPage, limit: 5, signal });
      if (signal?.aborted) return;
      setRidesState({
        loading: false,
        rides: response?.data?.rides || [],
        pagination: response?.data?.pagination || {
          page: targetPage,
          limit: 5,
          total: 0,
          totalPages: 1,
        },
        error: '',
      });
    } catch (error) {
      if (error.name === 'AbortError') return;
      setRidesState((prev) => ({
        ...prev,
        loading: false,
        error: error.message || 'Failed to load your rides.',
      }));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadRides(page, controller.signal);
    return () => controller.abort();
  }, [page, loadRides]);

  const hasActiveRide = ridesState.rides.some((ride) =>
    ['requested', 'accepted', 'arrived', 'in_progress'].includes(ride.status)
  );

  useEffect(() => {
    if (!hasActiveRide) return undefined;
    const intervalMs = connected ? 30000 : 15000;
    const timer = setInterval(() => {
      loadRides(page);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [hasActiveRide, connected, page, loadRides]);

  useEffect(() => {
    if (!socket || !connected) return undefined;
    const handleSync = () => {
      loadRides(page);
    };
    socket.on('ride:status_updated', handleSync);
    socket.on('ride:cancelled', handleSync);
    return () => {
      socket.off('ride:status_updated', handleSync);
      socket.off('ride:cancelled', handleSync);
    };
  }, [socket, connected, page, loadRides]);

  const handleLogout = async () => {
    setSessionBusy(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setSessionBusy(false);
    }
  };

  const handleRefreshSession = async () => {
    setSessionBusy(true);
    setSessionNote('');
    try {
      const updated = await refreshUser();
      setSessionNote(updated ? 'Session verified with backend.' : 'Session expired.');
    } finally {
      setSessionBusy(false);
    }
  };

  const handleFieldChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setFormError('');
    setEstimate(null);
  };

  const applyPreset = (preset) => {
    setForm((prev) => ({
      ...prev,
      pickupAddress: preset.pickupAddress,
      pickupLat: preset.pickupLat,
      pickupLng: preset.pickupLng,
      dropoffAddress: preset.dropoffAddress,
      dropoffLat: preset.dropoffLat,
      dropoffLng: preset.dropoffLng,
    }));
    setFormError('');
    setEstimate(null);
  };

  const useBrowserLocation = () => {
    if (!navigator.geolocation) {
      setFormError('Geolocation is not supported by your browser.');
      return;
    }
    setFormError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((prev) => ({
          ...prev,
          pickupAddress: prev.pickupAddress || 'Current Location',
          pickupLat: pos.coords.latitude.toFixed(6),
          pickupLng: pos.coords.longitude.toFixed(6),
        }));
        setEstimate(null);
      },
      () => {
        setFormError('Could not access browser location. Enter coordinates or pick a sample route.');
      }
    );
  };

  const buildValidatedPayload = () => {
    const pickupAddress = form.pickupAddress.trim();
    const dropoffAddress = form.dropoffAddress.trim();
    const pickupLat = Number(form.pickupLat);
    const pickupLng = Number(form.pickupLng);
    const dropoffLat = Number(form.dropoffLat);
    const dropoffLng = Number(form.dropoffLng);

    if (pickupAddress.length < 3 || dropoffAddress.length < 3) {
      return { error: 'Pickup and destination addresses must each be at least 3 characters.' };
    }
    if (
      form.pickupLat === '' ||
      form.pickupLng === '' ||
      form.dropoffLat === '' ||
      form.dropoffLng === '' ||
      !Number.isFinite(pickupLat) ||
      !Number.isFinite(pickupLng) ||
      !Number.isFinite(dropoffLat) ||
      !Number.isFinite(dropoffLng)
    ) {
      return { error: 'Valid numeric pickup and destination coordinates are required.' };
    }
    if (pickupLat < -90 || pickupLat > 90 || dropoffLat < -90 || dropoffLat > 90) {
      return { error: 'Latitude must be between -90 and 90.' };
    }
    if (pickupLng < -180 || pickupLng > 180 || dropoffLng < -180 || dropoffLng > 180) {
      return { error: 'Longitude must be between -180 and 180.' };
    }

    return {
      payload: {
        pickupLocation: { address: pickupAddress, lat: pickupLat, lng: pickupLng },
        dropoffLocation: { address: dropoffAddress, lat: dropoffLat, lng: dropoffLng },
        vehicleType: form.vehicleType,
        preferredPaymentMethod: form.preferredPaymentMethod,
      },
    };
  };

  const handleEstimate = async () => {
    setFormError('');
    setCreatedRide(null);
    const { payload, error } = buildValidatedPayload();
    if (error) {
      setFormError(error);
      return;
    }

    setEstimating(true);
    try {
      const response = await estimateRideFare({
        pickupLocation: payload.pickupLocation,
        dropoffLocation: payload.dropoffLocation,
        vehicleType: payload.vehicleType,
      });
      setEstimate(response?.data || null);
    } catch (err) {
      setEstimate(null);
      const detail = err.details?.[0]?.message;
      setFormError(detail || err.message || 'Failed to estimate fare.');
    } finally {
      setEstimating(false);
    }
  };

  const handleConfirmBooking = async (event) => {
    event.preventDefault();
    setFormError('');
    const { payload, error } = buildValidatedPayload();
    if (error) {
      setFormError(error);
      return;
    }

    setBooking(true);
    try {
      const response = await createRide(payload);
      const ride = response?.data?.ride || null;
      setCreatedRide(ride);
      setEstimate(null);
      setPage(1);
      await loadRides(1);
    } catch (err) {
      const detail = err.details?.[0]?.message;
      setFormError(detail || err.message || 'Failed to create ride booking.');
    } finally {
      setBooking(false);
    }
  };

  const handlePayRideWithRazorpay = async (ride) => {
    if (payingRideId) return;
    setPayingRideId(ride.id);
    setRidePaymentError('');
    setRideActionMessage('');

    try {
      const orderRes = await createRazorpayOrder({
        bookingType: 'ride',
        bookingId: ride.id,
      });
      const order = orderRes?.data?.order;
      if (!order) {
        throw new Error('Unable to create Razorpay order for this ride.');
      }

      setRideActionMessage('Opening Razorpay checkout for completed ride...');

      await openRazorpayCheckout({
        order,
        prefill: {
          name: user?.name || '',
          email: user?.email || '',
          contact: user?.phone || '',
        },
        onVerifiedPayload: async (payload) => {
          try {
            setRideActionMessage('Verifying Razorpay payment with RideFlow server...');
            const verifyRes = await verifyRazorpayPayment(payload);
            const verifiedPay = verifyRes?.data?.payment;
            setRideActionMessage(
              `Ride payment verified (${verifiedPay?.razorpayPaymentId || ''}).`
            );
          } catch (verifyErr) {
            setRideActionMessage('');
            setRidePaymentError(verifyErr.message || 'Ride payment verification failed.');
          } finally {
            await loadRides(page);
            setPayingRideId('');
          }
        },
        onFailed: async (failure) => {
          try {
            await recordRazorpayFailure(failure);
          } catch {
            // Keep UI state consistent
          }
          setRideActionMessage('');
          setRidePaymentError(failure.reason || 'Razorpay payment failed. Please retry.');
          await loadRides(page);
          setPayingRideId('');
        },
        onDismiss: () => {
          setRideActionMessage('');
          setRidePaymentError('Checkout closed before ride payment was completed.');
          setPayingRideId('');
        },
      });
    } catch (err) {
      setRideActionMessage('');
      setRidePaymentError(err.message || 'Could not initiate ride payment.');
      await loadRides(page);
      setPayingRideId('');
    }
  };

  const isFormBusy = estimating || booking;

  return (
    <main className="dashboard-page">
      <div className="dashboard-container">
        <section className="panel">
          <div className="dashboard-header">
            <div>
              <span className="eyebrow">{ROLE_LABELS[user?.role] || user?.role} Portal</span>
              <h1>Rider Dashboard</h1>
              <p className="muted-text">
                Signed in as <strong>{user?.name}</strong> ({user?.email}) •{' '}
                {user?.phone}
              </p>
            </div>
            <div className="action-row">
              <Link to="/driver/apply" className="secondary-button small">
                Become a Driver
              </Link>
              <Link to="/operator/apply" className="secondary-button small">
                Become Bus Operator
              </Link>
              <button
                type="button"
                className="secondary-button small"
                onClick={handleRefreshSession}
                disabled={sessionBusy}
              >
                Verify Session
              </button>
              <button
                type="button"
                className="dark-button small"
                onClick={handleLogout}
                disabled={sessionBusy}
              >
                {sessionBusy ? 'Signing out...' : 'Logout'}
              </button>
            </div>
          </div>

          {sessionNote && (
            <div className="alert alert-success" role="status">
              {sessionNote}
            </div>
          )}

          <div className="preset-row">
            <button
              type="button"
              className={
                activeServiceTab === 'rides' ? 'primary-button small' : 'secondary-button small'
              }
              onClick={() => setActiveServiceTab('rides')}
            >
              Local Ride Booking
            </button>
            <button
              type="button"
              className={
                activeServiceTab === 'buses' ? 'primary-button small' : 'secondary-button small'
              }
              onClick={() => setActiveServiceTab('buses')}
            >
              Bus Tickets &amp; Bookings
            </button>
            <button
              type="button"
              className={
                activeServiceTab === 'payments' ? 'primary-button small' : 'secondary-button small'
              }
              onClick={() => setActiveServiceTab('payments')}
            >
              My Payments
            </button>
          </div>
        </section>

        {activeServiceTab === 'buses' && <BusBookingWorkflow />}
        {activeServiceTab === 'payments' && <MyPaymentsSection />}

        {activeServiceTab === 'rides' && (
        <div className="dashboard-grid">
          <section className="panel" aria-labelledby="book-ride-heading">
            <span className="eyebrow">Local Ride</span>
            <h2 id="book-ride-heading">Book a Ride</h2>
            <p className="muted-text">
              Enter pickup and dropoff details to estimate your fare.
            </p>

            <div className="preset-row">
              {SAMPLE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  className="secondary-button small"
                  onClick={() => applyPreset(preset)}
                  disabled={isFormBusy}
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                className="secondary-button small"
                onClick={useBrowserLocation}
                disabled={isFormBusy}
              >
                Use My Location
              </button>
            </div>

            {formError && (
              <div className="alert alert-error" role="alert">
                {formError}
              </div>
            )}

            <form className="auth-form" onSubmit={handleConfirmBooking} noValidate>
              <div className="field">
                <label htmlFor="pickup-address">Pickup Address</label>
                <input
                  id="pickup-address"
                  name="pickupAddress"
                  type="text"
                  placeholder="e.g. MG Road Metro Station, Bengaluru"
                  value={form.pickupAddress}
                  onChange={handleFieldChange}
                  disabled={isFormBusy}
                  required
                />
              </div>

              <div className="coord-row">
                <div className="field">
                  <label htmlFor="pickup-lat">Pickup Latitude</label>
                  <input
                    id="pickup-lat"
                    name="pickupLat"
                    type="number"
                    step="any"
                    placeholder="12.9756"
                    value={form.pickupLat}
                    onChange={handleFieldChange}
                    disabled={isFormBusy}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="pickup-lng">Pickup Longitude</label>
                  <input
                    id="pickup-lng"
                    name="pickupLng"
                    type="number"
                    step="any"
                    placeholder="77.6066"
                    value={form.pickupLng}
                    onChange={handleFieldChange}
                    disabled={isFormBusy}
                    required
                  />
                </div>
              </div>

              <div className="field">
                <label htmlFor="dropoff-address">Destination Address</label>
                <input
                  id="dropoff-address"
                  name="dropoffAddress"
                  type="text"
                  placeholder="e.g. 100 Feet Road, Indiranagar"
                  value={form.dropoffAddress}
                  onChange={handleFieldChange}
                  disabled={isFormBusy}
                  required
                />
              </div>

              <div className="coord-row">
                <div className="field">
                  <label htmlFor="dropoff-lat">Destination Latitude</label>
                  <input
                    id="dropoff-lat"
                    name="dropoffLat"
                    type="number"
                    step="any"
                    placeholder="12.9784"
                    value={form.dropoffLat}
                    onChange={handleFieldChange}
                    disabled={isFormBusy}
                    required
                  />
                </div>
                <div className="field">
                  <label htmlFor="dropoff-lng">Destination Longitude</label>
                  <input
                    id="dropoff-lng"
                    name="dropoffLng"
                    type="number"
                    step="any"
                    placeholder="77.6408"
                    value={form.dropoffLng}
                    onChange={handleFieldChange}
                    disabled={isFormBusy}
                    required
                  />
                </div>
              </div>

              <div className="field">
                <label>Select Vehicle</label>
                <div className="vehicle-grid" role="radiogroup" aria-label="Vehicle type">
                  {VEHICLE_OPTIONS.map((option) => {
                    const selected = form.vehicleType === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`vehicle-option${selected ? ' selected' : ''}`}
                        onClick={() => {
                          setForm((prev) => ({ ...prev, vehicleType: option.value }));
                          setEstimate(null);
                          setFormError('');
                        }}
                        disabled={isFormBusy}
                      >
                        <strong>{option.label}</strong>
                        <span>{option.hint}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="field">
                <label htmlFor="payment-method">Payment Preference</label>
                <select
                  id="payment-method"
                  name="preferredPaymentMethod"
                  value={form.preferredPaymentMethod}
                  onChange={handleFieldChange}
                  disabled={isFormBusy}
                >
                  <option value="cash">Cash</option>
                  <option value="razorpay">Online (Razorpay)</option>
                </select>
              </div>

              {estimate && (
                <div className="status-box status-ok" aria-live="polite">
                  <strong>Fare Estimate ({estimate.vehicleType.toUpperCase()})</strong>
                  <dl className="status-details">
                    <div>
                      <dt>Estimated Distance</dt>
                      <dd>{estimate.distanceKm} km</dd>
                    </div>
                    <div>
                      <dt>Estimated Fare</dt>
                      <dd>{formatInr(estimate.estimatedFare)}</dd>
                    </div>
                    <div>
                      <dt>Base Fare</dt>
                      <dd>{formatInr(estimate.fareBreakdown?.baseFare)}</dd>
                    </div>
                    <div>
                      <dt>Distance Charge</dt>
                      <dd>{formatInr(estimate.fareBreakdown?.distanceFare)}</dd>
                    </div>
                  </dl>
                </div>
              )}

              <div className="action-row">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={handleEstimate}
                  disabled={isFormBusy}
                >
                  {estimating ? 'Calculating...' : 'Get Fare Estimate'}
                </button>
                <button type="submit" className="primary-button" disabled={isFormBusy}>
                  {booking ? 'Booking Ride...' : 'Confirm Booking'}
                </button>
              </div>
            </form>

            {createdRide && (
              <div className="alert alert-success" role="status">
                <strong>Ride Request Created!</strong>
                <dl className="status-details">
                  <div>
                    <dt>Ride ID</dt>
                    <dd>{createdRide.id}</dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd>{createdRide.status}</dd>
                  </div>
                  <div>
                    <dt>Vehicle</dt>
                    <dd>{createdRide.vehicleType}</dd>
                  </div>
                  <div>
                    <dt>Fare</dt>
                    <dd>
                      {formatInr(createdRide.estimatedFare)} ({createdRide.distanceKm} km)
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="my-rides-heading">
            <div className="health-header">
              <div>
                <span className="eyebrow">Ride History</span>
                <h2 id="my-rides-heading">My Rides</h2>
              </div>
              <button
                type="button"
                className="secondary-button small"
                onClick={() => loadRides(page)}
                disabled={ridesState.loading}
              >
                Refresh
              </button>
            </div>

            {ridePaymentError && (
              <div className="alert alert-error" role="alert">
                {ridePaymentError}
              </div>
            )}
            {rideActionMessage && (
              <div className="alert alert-success" role="status">
                {rideActionMessage}
              </div>
            )}

            {ridesState.loading && (
              <div className="status-box status-loading">
                <strong>Loading your rides...</strong>
              </div>
            )}

            {!ridesState.loading && ridesState.error && (
              <div className="alert alert-error" role="alert">
                {ridesState.error}
              </div>
            )}

            {!ridesState.loading && !ridesState.error && ridesState.rides.length === 0 && (
              <div className="status-box">
                <strong>No rides yet</strong>
                <p className="muted-text">
                  Book your first bike, auto, or cab ride using the form.
                </p>
              </div>
            )}

            {!ridesState.loading && ridesState.rides.length > 0 && (
              <ul className="ride-list">
                {ridesState.rides.map((ride) => (
                  <li key={ride.id} className="ride-item">
                    <div className="ride-item-top">
                      <span className="vehicle-pill">{ride.vehicleType}</span>
                      <span className={`status-pill status-${ride.status}`}>{ride.status}</span>
                    </div>
                    <p className="ride-route">
                      <strong>From:</strong> {ride.pickupLocation?.address}
                    </p>
                    <p className="ride-route">
                      <strong>To:</strong> {ride.dropoffLocation?.address}
                    </p>
                    {ride.driver && (
                      <p className="ride-route">
                        <strong>Driver:</strong> {ride.driver.name}
                        {ride.driver.ratingCount > 0 && (
                          <span className="rating-badge">
                            {' '}
                            ★ {Number(ride.driver.ratingAverage).toFixed(2)} ({ride.driver.ratingCount})
                          </span>
                        )}
                        {ride.vehicle
                          ? ` • ${ride.vehicle.make} ${ride.vehicle.model} (${ride.vehicle.color}) • ${ride.vehicle.plateNumber}`
                          : ''}
                      </p>
                    )}
                    <div className="ride-meta">
                      <span>{ride.distanceKm} km</span>
                      <strong>{formatInr(ride.finalFare ?? ride.estimatedFare)}</strong>
                      <span>Method: {ride.preferredPaymentMethod}</span>
                      {ride.status === 'completed' && (
                        <span>
                          Payment:{' '}
                          <strong>
                            {ride.payment?.status === 'paid'
                              ? `Paid (${ride.payment.gatewayVerified ? 'Razorpay Verified' : 'Cash'})`
                              : ride.payment?.status || 'unpaid'}
                          </strong>
                          {ride.payment?.razorpayPaymentId
                            ? ` • ${ride.payment.razorpayPaymentId}`
                            : ''}
                        </span>
                      )}
                      <span>{new Date(ride.createdAt).toLocaleString()}</span>
                    </div>
                    {ride.status === 'completed' &&
                      !['paid', 'refunded'].includes(ride.payment?.status) && (
                        <div className="action-row">
                          <button
                            type="button"
                            className="primary-button small"
                            onClick={() => handlePayRideWithRazorpay(ride)}
                            disabled={payingRideId === ride.id}
                          >
                            {payingRideId === ride.id
                              ? 'Opening Checkout...'
                              : ride.payment?.status === 'failed'
                                ? 'Retry Razorpay Payment'
                                : 'Pay with Razorpay'}
                          </button>
                        </div>
                      )}
                    {['requested', 'accepted', 'arrived', 'in_progress'].includes(ride.status) && (
                      <ActiveRideLivePanel
                        ride={ride}
                        onRideUpdated={(msg) => {
                          if (typeof msg === 'string' && msg) setRideActionMessage(msg);
                          loadRides(page);
                        }}
                      />
                    )}
                    <RideReviewCard
                      ride={ride}
                      onSubmitted={(reviewedRideId, result) => {
                        setRidesState((prev) => ({
                          ...prev,
                          rides: prev.rides.map((item) => {
                            if (item.id === reviewedRideId) {
                              return {
                                ...item,
                                review: result?.review || { rating: 5, comment: '' },
                                driver: item.driver
                                  ? {
                                      ...item.driver,
                                      ...(result?.driverRating || {}),
                                    }
                                  : item.driver,
                              };
                            }
                            if (
                              item.driver &&
                              result?.review?.driverUserId &&
                              String(item.driver.id) === String(result.review.driverUserId)
                            ) {
                              return {
                                ...item,
                                driver: {
                                  ...item.driver,
                                  ...(result?.driverRating || {}),
                                },
                              };
                            }
                            return item;
                          }),
                        }));
                      }}
                    />
                  </li>
                ))}
              </ul>
            )}

            {ridesState.pagination.totalPages > 1 && (
              <div className="pagination-row">
                <button
                  type="button"
                  className="secondary-button small"
                  disabled={page <= 1 || ridesState.loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <span className="muted-text">
                  Page {ridesState.pagination.page} of {ridesState.pagination.totalPages}
                </span>
                <button
                  type="button"
                  className="secondary-button small"
                  disabled={page >= ridesState.pagination.totalPages || ridesState.loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </section>
        </div>
        )}
      </div>
    </main>
  );
}
