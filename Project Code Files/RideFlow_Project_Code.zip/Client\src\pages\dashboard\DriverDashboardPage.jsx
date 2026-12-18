import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { useSocket } from '../../hooks/useSocket';
import { ROLE_LABELS } from '../../utils/constants';
import {
  acceptRideRequest,
  getAvailableRides,
  getDriverRides,
  getMyDriverProfile,
  updateDriverAvailability,
  updateDriverRideStatus,
} from '../../services/driverService';
import { getMyDriverReviews } from '../../services/reviewService';
import { confirmRideCashPayment } from '../../services/paymentService';
import { DriverPerformanceSection } from '../../components/driver/DriverPerformanceSection';
import { ActiveDriverLocationPanel } from '../../components/driver/ActiveDriverLocationPanel';

function formatInr(amount) {
  if (typeof amount !== 'number' || Number.isNaN(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function DriverDashboardPage() {
  const { user, logout, refreshUser } = useAuth();
  const { socket, connected } = useSocket();
  const navigate = useNavigate();

  const [profileState, setProfileState] = useState({
    loading: true,
    profile: null,
    vehicles: [],
    error: '',
  });

  const [ridesData, setRidesData] = useState({
    loading: false,
    availableRides: [],
    activeRide: null,
    history: [],
    error: '',
  });
  const [reviewsData, setReviewsData] = useState({
    loading: false,
    reviews: [],
    error: '',
  });

  const [actionBusy, setActionBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');

  const handleConfirmCashPayment = async (rideId) => {
    setActionBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      const res = await confirmRideCashPayment(rideId);
      setActionMessage(res?.message || 'Cash payment collection confirmed.');
      await loadDriverRides();
    } catch (err) {
      setActionError(err.message || 'Unable to confirm cash collection.');
    } finally {
      setActionBusy(false);
    }
  };

  const isVerified = profileState.profile?.verificationStatus === 'verified';

  const loadProfile = useCallback(async (signal) => {
    try {
      const response = await getMyDriverProfile(signal);
      if (signal?.aborted) return null;
      const nextProfile = response?.data?.profile || null;
      const nextVehicles = response?.data?.vehicles || [];
      setProfileState({
        loading: false,
        profile: nextProfile,
        vehicles: nextVehicles,
        error: '',
      });
      return nextProfile;
    } catch (err) {
      if (err.name === 'AbortError') return null;
      setProfileState((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Failed to load driver profile.',
      }));
      return null;
    }
  }, []);

  const loadDriverRides = useCallback(async (signal) => {
    setRidesData((prev) => ({ ...prev, loading: true, error: '' }));
    setReviewsData((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const [availRes, driverRes, reviewsRes] = await Promise.all([
        getAvailableRides({ page: 1, limit: 10, signal }),
        getDriverRides({ page: 1, limit: 10, signal }),
        getMyDriverReviews({ page: 1, limit: 5, signal }).catch(() => null),
      ]);
      if (signal?.aborted) return;

      const allAssigned = driverRes?.data?.rides || [];
      const active = driverRes?.data?.activeRide || null;
      const past = allAssigned.filter((r) => !active || r.id !== active.id);

      setRidesData({
        loading: false,
        availableRides: availRes?.data?.rides || [],
        activeRide: active,
        history: past,
        error: '',
      });
      setReviewsData({
        loading: false,
        reviews: reviewsRes?.data?.reviews || [],
        error: '',
      });
    } catch (err) {
      if (err.name === 'AbortError') return;
      setRidesData((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Failed to load driver rides.',
      }));
    }
  }, []);

  const refreshAll = useCallback(
    async (signal) => {
      const nextProfile = await loadProfile(signal);
      if (nextProfile?.verificationStatus === 'verified' && !signal?.aborted) {
        await loadDriverRides(signal);
      }
    },
    [loadProfile, loadDriverRides]
  );

  useEffect(() => {
    const controller = new AbortController();
    refreshAll(controller.signal);
    return () => controller.abort();
  }, [refreshAll]);

  useEffect(() => {
    if (!isVerified) return undefined;
    const intervalMs = connected ? 25000 : 10000;
    const timer = setInterval(() => {
      loadDriverRides();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [isVerified, connected, loadDriverRides]);

  useEffect(() => {
    if (!isVerified || !socket || !connected) return undefined;
    const handleRealTimeSync = () => {
      loadDriverRides();
    };
    socket.on('ride:cancelled', handleRealTimeSync);
    socket.on('ride:status_updated', handleRealTimeSync);
    return () => {
      socket.off('ride:cancelled', handleRealTimeSync);
      socket.off('ride:status_updated', handleRealTimeSync);
    };
  }, [isVerified, socket, connected, loadDriverRides]);

  const handleLogout = async () => {
    setActionBusy(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setActionBusy(false);
    }
  };

  const handleToggleAvailability = async () => {
    if (!profileState.profile) return;
    setActionBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      const res = await updateDriverAvailability(!profileState.profile.isAvailable);
      setProfileState((prev) => ({ ...prev, profile: res?.data?.profile || prev.profile }));
      setActionMessage(res?.message || 'Availability updated.');
    } catch (err) {
      setActionError(err.message || 'Could not update availability.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleAcceptRide = async (rideId) => {
    setActionBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      const res = await acceptRideRequest(rideId);
      setActionMessage(res?.message || 'Ride accepted.');
      await loadDriverRides();
    } catch (err) {
      setActionError(err.message || 'Could not accept ride.');
      await loadDriverRides();
    } finally {
      setActionBusy(false);
    }
  };

  const handleStatusChange = async (rideId, nextStatus) => {
    setActionBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      const res = await updateDriverRideStatus(rideId, {
        status: nextStatus,
        ...(nextStatus === 'cancelled' && { cancellationReason: 'Cancelled by driver' }),
      });
      setActionMessage(res?.message || `Ride updated to ${nextStatus}.`);
      await refreshAll();
    } catch (err) {
      setActionError(err.message || 'Failed to update ride status.');
    } finally {
      setActionBusy(false);
    }
  };

  const { profile, vehicles } = profileState;

  return (
    <main className="dashboard-page">
      <div className="dashboard-container">
        <section className="panel">
          <div className="dashboard-header">
            <div>
              <span className="eyebrow">{ROLE_LABELS[user?.role] || user?.role} Portal</span>
              <h1>Driver Dashboard</h1>
              <p className="muted-text">
                Signed in as <strong>{user?.name}</strong> ({user?.email})
              </p>
            </div>
            <div className="action-row">
              <button
                type="button"
                className="secondary-button small"
                onClick={async () => {
                  setActionBusy(true);
                  await refreshUser();
                  await refreshAll();
                  setActionBusy(false);
                }}
                disabled={actionBusy}
              >
                Refresh
              </button>
              <button
                type="button"
                className="dark-button small"
                onClick={handleLogout}
                disabled={actionBusy}
              >
                Logout
              </button>
            </div>
          </div>

          {actionError && (
            <div className="alert alert-error" role="alert">
              {actionError}
            </div>
          )}
          {actionMessage && (
            <div className="alert alert-success" role="status">
              {actionMessage}
            </div>
          )}
        </section>

        {profileState.loading && (
          <section className="panel">
            <p className="muted-text">Loading driver profile...</p>
          </section>
        )}

        {!profileState.loading && profileState.error && (
          <section className="panel">
            <div className="alert alert-error">{profileState.error}</div>
          </section>
        )}

        {!profileState.loading && !profileState.error && !profile && (
          <section className="panel">
            <h2>No Driver Application</h2>
            <p className="muted-text">
              Submit your driving licence and vehicle details for verification before accepting rides.
            </p>
            <div className="action-row">
              <Link to="/driver/apply" className="primary-button">
                Submit Driver Application
              </Link>
            </div>
          </section>
        )}

        {!profileState.loading && profile && (
          <>
            <section className="panel">
              <div className="ride-item-top">
                <div>
                  <span className="eyebrow">Driver Profile &amp; Vehicle</span>
                  <h2>Verification &amp; Availability</h2>
                </div>
                <span className={`status-pill status-${profile.verificationStatus}`}>
                  {profile.verificationStatus}
                </span>
              </div>

              {profile.verificationStatus === 'pending' && (
                <div className="alert">
                  <strong>Pending Admin Verification:</strong> You cannot accept rides until an
                  administrator approves your driver application.
                </div>
              )}

              {profile.verificationStatus === 'rejected' && (
                <div className="alert alert-error">
                  <strong>Verification Rejected:</strong>{' '}
                  {profile.rejectionReason || 'Your driver verification was rejected.'} You cannot
                  accept rides.
                </div>
              )}

              <dl className="status-details">
                <div>
                  <dt>Licence</dt>
                  <dd>{profile.licenseNumberMasked}</dd>
                </div>
                <div>
                  <dt>Licence Expiry</dt>
                  <dd>{new Date(profile.licenseExpiry).toLocaleDateString()}</dd>
                </div>
                <div>
                  <dt>Completed Rides</dt>
                  <dd>{profile.totalCompletedRides}</dd>
                </div>
                <div>
                  <dt>Driver Rating</dt>
                  <dd>
                    {profile.ratingCount > 0
                      ? `★ ${Number(profile.ratingAverage).toFixed(2)} (${profile.ratingCount} reviews)`
                      : 'No ratings yet'}
                  </dd>
                </div>
                <div>
                  <dt>Availability</dt>
                  <dd>{profile.isAvailable ? 'Available' : 'Offline'}</dd>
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

              {isVerified && (
                <div className="action-row">
                  <button
                    type="button"
                    className={profile.isAvailable ? 'secondary-button' : 'primary-button'}
                    onClick={handleToggleAvailability}
                    disabled={actionBusy}
                  >
                    {profile.isAvailable ? 'Go Offline' : 'Go Available'}
                  </button>
                </div>
              )}
            </section>

            {isVerified && (
              <div className="dashboard-grid">
                <section className="panel">
                  <div className="health-header">
                    <div>
                      <span className="eyebrow">Dispatch Queue</span>
                      <h2>Available Ride Requests</h2>
                    </div>
                    <button
                      type="button"
                      className="secondary-button small"
                      onClick={() => loadDriverRides()}
                      disabled={ridesData.loading || actionBusy}
                    >
                      Refresh
                    </button>
                  </div>

                  {ridesData.error && (
                    <div className="alert alert-error">{ridesData.error}</div>
                  )}

                  {ridesData.loading && ridesData.availableRides.length === 0 && (
                    <p className="muted-text">Checking open ride requests...</p>
                  )}

                  {!ridesData.loading && ridesData.availableRides.length === 0 && (
                    <div className="status-box">
                      <strong>No open requests</strong>
                      <p className="muted-text">
                        No pending rides currently match your registered vehicle type.
                      </p>
                    </div>
                  )}

                  {ridesData.availableRides.length > 0 && (
                    <ul className="ride-list">
                      {ridesData.availableRides.map((ride) => (
                        <li key={ride.id} className="ride-item">
                          <div className="ride-item-top">
                            <span className="vehicle-pill">{ride.vehicleType}</span>
                            <span className="status-pill status-requested">{ride.status}</span>
                          </div>
                          <p className="ride-route">
                            <strong>Pickup:</strong> {ride.pickupLocation?.address}
                          </p>
                          <p className="ride-route">
                            <strong>Dropoff:</strong> {ride.dropoffLocation?.address}
                          </p>
                          <div className="ride-meta">
                            <span>{ride.distanceKm} km</span>
                            <strong>{formatInr(ride.estimatedFare)}</strong>
                            <span>{ride.preferredPaymentMethod}</span>
                          </div>
                          <div className="action-row">
                            <button
                              type="button"
                              className="primary-button small"
                              onClick={() => handleAcceptRide(ride.id)}
                              disabled={actionBusy || Boolean(ridesData.activeRide)}
                            >
                              {ridesData.activeRide ? 'Finish Active Ride First' : 'Accept Ride'}
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="panel">
                  <span className="eyebrow">Active &amp; Past Trips</span>
                  <h2>Assigned &amp; Completed Rides</h2>

                  {ridesData.activeRide ? (
                    <div className="status-box status-ok">
                      <div className="ride-item-top">
                        <strong>Active Ride</strong>
                        <span className={`status-pill status-${ridesData.activeRide.status}`}>
                          {ridesData.activeRide.status}
                        </span>
                      </div>
                      {ridesData.activeRide.rider?.name && (
                        <p className="ride-route">
                          <strong>Rider:</strong> {ridesData.activeRide.rider.name}
                        </p>
                      )}
                      <p className="ride-route">
                        <strong>Pickup:</strong> {ridesData.activeRide.pickupLocation?.address}
                      </p>
                      <p className="ride-route">
                        <strong>Dropoff:</strong> {ridesData.activeRide.dropoffLocation?.address}
                      </p>
                      <div className="ride-meta">
                        <span>{ridesData.activeRide.distanceKm} km</span>
                        <strong>{formatInr(ridesData.activeRide.estimatedFare)}</strong>
                        <span>{ridesData.activeRide.preferredPaymentMethod}</span>
                      </div>

                      <div className="action-row">
                        {ridesData.activeRide.status === 'accepted' && (
                          <button
                            type="button"
                            className="primary-button small"
                            onClick={() => handleStatusChange(ridesData.activeRide.id, 'arrived')}
                            disabled={actionBusy}
                          >
                            Mark Arrived
                          </button>
                        )}
                        {ridesData.activeRide.status === 'arrived' && (
                          <button
                            type="button"
                            className="primary-button small"
                            onClick={() =>
                              handleStatusChange(ridesData.activeRide.id, 'in_progress')
                            }
                            disabled={actionBusy}
                          >
                            Start Ride
                          </button>
                        )}
                        {ridesData.activeRide.status === 'in_progress' && (
                          <button
                            type="button"
                            className="primary-button small"
                            onClick={() => handleStatusChange(ridesData.activeRide.id, 'completed')}
                            disabled={actionBusy}
                          >
                            Complete Ride
                          </button>
                        )}
                        {['accepted', 'arrived'].includes(ridesData.activeRide.status) && (
                          <button
                            type="button"
                            className="secondary-button small"
                            onClick={() => handleStatusChange(ridesData.activeRide.id, 'cancelled')}
                            disabled={actionBusy}
                          >
                            Cancel Ride
                          </button>
                        )}
                      </div>

                      <ActiveDriverLocationPanel activeRide={ridesData.activeRide} />
                    </div>
                  ) : (
                    <div className="status-box">
                      <strong>No active ride</strong>
                      <p className="muted-text">Accept a ride request from the queue to begin.</p>
                    </div>
                  )}

                  <h3>Driver Ride History</h3>
                  {ridesData.history.length === 0 ? (
                    <p className="muted-text">No past rides yet.</p>
                  ) : (
                    <ul className="ride-list">
                      {ridesData.history.map((ride) => (
                        <li key={ride.id} className="ride-item">
                          <div className="ride-item-top">
                            <span className="vehicle-pill">{ride.vehicleType}</span>
                            <span className={`status-pill status-${ride.status}`}>
                              {ride.status}
                            </span>
                          </div>
                          <p className="ride-route">
                            {ride.pickupLocation?.address} → {ride.dropoffLocation?.address}
                          </p>
                          <div className="ride-meta">
                            <span>{ride.distanceKm} km</span>
                            <strong>{formatInr(ride.finalFare ?? ride.estimatedFare)}</strong>
                            <span>Method: {ride.preferredPaymentMethod}</span>
                            {ride.status === 'completed' && (
                              <span>
                                Payment:{' '}
                                <strong>
                                  {ride.payment?.status === 'paid'
                                    ? `Paid (${ride.payment.gatewayVerified ? 'Razorpay' : 'Cash'})`
                                    : ride.payment?.status || 'unpaid'}
                                </strong>
                              </span>
                            )}
                            <span>{new Date(ride.createdAt).toLocaleString()}</span>
                          </div>
                          {ride.status === 'completed' &&
                            ride.preferredPaymentMethod === 'cash' &&
                            ride.payment?.status !== 'paid' && (
                              <div className="action-row">
                                <button
                                  type="button"
                                  className="primary-button small"
                                  onClick={() => handleConfirmCashPayment(ride.id)}
                                  disabled={actionBusy}
                                >
                                  {actionBusy ? 'Saving...' : 'Confirm Cash Collected'}
                                </button>
                              </div>
                            )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            )}

            {isVerified && <DriverPerformanceSection />}

            {isVerified && (
              <section className="panel" aria-labelledby="driver-reviews-heading">
                <div className="health-header">
                  <div>
                    <span className="eyebrow">Passenger Feedback</span>
                    <h2 id="driver-reviews-heading">Ratings &amp; Reviews</h2>
                  </div>
                  <span className="rating-badge">
                    {profile.ratingCount > 0
                      ? `★ ${Number(profile.ratingAverage).toFixed(2)} (${profile.ratingCount})`
                      : 'No ratings yet'}
                  </span>
                </div>

                {reviewsData.loading && (
                  <p className="muted-text">Loading passenger feedback...</p>
                )}

                {!reviewsData.loading && reviewsData.reviews.length === 0 && (
                  <div className="status-box">
                    <strong>No reviews yet</strong>
                    <p className="muted-text">
                      Rider ratings for completed trips will appear here.
                    </p>
                  </div>
                )}

                {!reviewsData.loading && reviewsData.reviews.length > 0 && (
                  <ul className="ride-list">
                    {reviewsData.reviews.map((rev) => (
                      <li key={rev.id} className="ride-item">
                        <div className="ride-item-top">
                          <strong>{rev.reviewer?.name || 'Rider'}</strong>
                          <span className="rating-badge">★ {rev.rating}/5</span>
                        </div>
                        {rev.comment ? (
                          <p className="ride-route">&ldquo;{rev.comment}&rdquo;</p>
                        ) : (
                          <p className="muted-text">No written comment provided.</p>
                        )}
                        <div className="ride-meta">
                          <span>{rev.ride?.vehicleType || 'Ride'}</span>
                          <span>{new Date(rev.createdAt).toLocaleString()}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
