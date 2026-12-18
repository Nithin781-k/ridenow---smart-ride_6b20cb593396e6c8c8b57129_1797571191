import { useEffect, useState } from 'react';
import { useSocket } from '../../hooks/useSocket';
import { cancelRideByRider } from '../../services/rideService';

const CANCELLABLE_STATUSES = ['requested', 'accepted', 'arrived'];
const ACTIVE_STATUSES = ['requested', 'accepted', 'arrived', 'in_progress'];
const STALE_AFTER_MS = 2 * 60 * 1000;

export function ActiveRideLivePanel({ ride, onRideUpdated }) {
  const { socket, connected, joinRideRoom, leaveRideRoom } = useSocket();

  const [liveUpdate, setLiveUpdate] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState('');
  const [cancelSuccess, setCancelSuccess] = useState('');

  const isActive = Boolean(ride && ACTIVE_STATUSES.includes(ride.status));

  useEffect(() => {
    if (!isActive || !ride?.id || !socket || !connected) {
      return undefined;
    }

    joinRideRoom(ride.id);

    const handleLocation = (payload) => {
      if (String(payload?.rideId) !== String(ride.id)) return;
      setLiveUpdate((prev) => ({
        ...(prev || {}),
        rideId: ride.id,
        driverLocation: payload.location || null,
      }));
    };

    const handleEta = (payload) => {
      if (String(payload?.rideId) !== String(ride.id)) return;
      setLiveUpdate((prev) => ({
        ...(prev || {}),
        rideId: ride.id,
        eta: payload.eta || null,
        driverLocation: payload.eta?.driverLocation ?? prev?.driverLocation ?? null,
      }));
      setNowMs(Date.now());
    };

    const handleStatusOrCancel = (payload) => {
      const updatedId = payload?.ride?.id || payload?.ride?._id;
      if (!updatedId || String(updatedId) === String(ride.id)) {
        if (onRideUpdated) onRideUpdated();
      }
    };

    socket.on('driver:location_updated', handleLocation);
    socket.on('ride:eta_updated', handleEta);
    socket.on('ride:status_updated', handleStatusOrCancel);
    socket.on('ride:cancelled', handleStatusOrCancel);

    return () => {
      socket.off('driver:location_updated', handleLocation);
      socket.off('ride:eta_updated', handleEta);
      socket.off('ride:status_updated', handleStatusOrCancel);
      socket.off('ride:cancelled', handleStatusOrCancel);
      leaveRideRoom(ride.id);
    };
  }, [isActive, ride?.id, socket, connected, joinRideRoom, leaveRideRoom, onRideUpdated]);

  const activeEta =
    liveUpdate && String(liveUpdate.rideId) === String(ride?.id) && liveUpdate.eta
      ? liveUpdate.eta
      : ride?.pickupEta || null;

  const activeDriverLocation =
    liveUpdate && String(liveUpdate.rideId) === String(ride?.id) && liveUpdate.driverLocation
      ? liveUpdate.driverLocation
      : activeEta?.driverLocation || null;

  const hasUpdatedAt = Boolean(activeDriverLocation?.updatedAt);

  useEffect(() => {
    if (!isActive || !hasUpdatedAt) return undefined;
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 10000);
    return () => clearInterval(timer);
  }, [isActive, hasUpdatedAt]);

  if (!ride) return null;

  const canCancel = CANCELLABLE_STATUSES.includes(ride.status);

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    setCancelling(true);
    setCancelError('');
    setCancelSuccess('');
    try {
      await cancelRideByRider(ride.id, cancelReason.trim() || 'Cancelled by rider');
      setConfirmOpen(false);
      setCancelReason('');
      setCancelSuccess('Ride cancelled.');
      if (onRideUpdated) onRideUpdated('Ride cancelled.');
    } catch (err) {
      setCancelError(err.message || 'Unable to cancel ride.');
    } finally {
      setCancelling(false);
    }
  };

  let locationBadgeLabel = 'Waiting for driver location';
  let locationDetails = null;

  if (['accepted', 'arrived', 'in_progress'].includes(ride.status)) {
    const updatedMs = activeDriverLocation?.updatedAt
      ? new Date(activeDriverLocation.updatedAt).getTime()
      : NaN;
    const ageMs = Number.isFinite(updatedMs) ? Math.max(0, nowMs - updatedMs) : null;
    const isStale = ageMs !== null && ageMs > STALE_AFTER_MS;

    if (ride.status === 'in_progress') {
      locationBadgeLabel = isStale
        ? 'Trip in progress (last location stale)'
        : activeDriverLocation
          ? 'Trip in progress (location updating)'
          : 'Trip in progress (waiting for driver location)';
      if (activeDriverLocation) {
        locationDetails = (
          <p className="muted-text">
            Driver coordinates: {activeDriverLocation.lat.toFixed(5)},{' '}
            {activeDriverLocation.lng.toFixed(5)}
            {ageMs !== null ? ` • Updated ${Math.round(ageMs / 1000)}s ago` : ''}
          </p>
        );
      }
    } else if (!activeDriverLocation) {
      locationBadgeLabel =
        activeEta?.status === 'unavailable'
          ? 'Location / pickup coordinates unavailable'
          : 'Waiting for driver location';
    } else if (isStale || activeEta?.status === 'stale') {
      locationBadgeLabel = 'Location unavailable or stale';
      locationDetails = (
        <p className="muted-text">
          Last known position: {activeDriverLocation.lat.toFixed(5)},{' '}
          {activeDriverLocation.lng.toFixed(5)} • Last updated{' '}
          {ageMs !== null ? `${Math.round(ageMs / 1000)}s ago` : 'earlier'} (stale &gt; 2 min).
        </p>
      );
    } else if (activeEta?.status === 'available') {
      locationBadgeLabel = `Approximate ETA: ~${activeEta.estimatedMinutes} min`;
      locationDetails = (
        <>
          <p className="ride-route">
            <strong>Live Driver Location:</strong> {activeDriverLocation.lat.toFixed(5)},{' '}
            {activeDriverLocation.lng.toFixed(5)} ({activeEta.straightLineDistanceKm} km
            straight-line)
            {ageMs !== null ? ` • Updated ${Math.round(ageMs / 1000)}s ago` : ''}
          </p>
          <p className="muted-text">{activeEta.disclaimer}</p>
        </>
      );
    }
  }

  return (
    <div className="live-ride-box">
      {['accepted', 'arrived', 'in_progress'].includes(ride.status) && (
        <div className="status-box">
          <div className="ride-item-top">
            <strong>{locationBadgeLabel}</strong>
            <span className="muted-text">
              {connected ? 'Live updates connected' : 'Polling fallback'}
            </span>
          </div>
          {locationDetails}
        </div>
      )}

      {cancelError && (
        <div className="alert alert-error" role="alert">
          {cancelError}
        </div>
      )}
      {cancelSuccess && (
        <div className="alert alert-success" role="status">
          {cancelSuccess}
        </div>
      )}

      {canCancel && !confirmOpen && (
        <div className="action-row">
          <button
            type="button"
            className="secondary-button small"
            onClick={() => setConfirmOpen(true)}
            disabled={cancelling}
          >
            Cancel Ride
          </button>
        </div>
      )}

      {canCancel && confirmOpen && (
        <form className="review-form-box" onSubmit={handleConfirmCancel}>
          <strong>Confirm Ride Cancellation</strong>
          <p className="muted-text">
            {ride.driver
              ? 'Your assigned driver will be notified and live location sharing will stop.'
              : 'This pending ride request will be cancelled immediately.'}
          </p>
          <div className="field">
            <label htmlFor={`cancel-reason-${ride.id}`}>Reason (optional)</label>
            <input
              id={`cancel-reason-${ride.id}`}
              type="text"
              maxLength={300}
              placeholder="e.g. Change of plans"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              disabled={cancelling}
            />
          </div>
          <div className="action-row">
            <button type="submit" className="primary-button small" disabled={cancelling}>
              {cancelling ? 'Cancelling...' : 'Confirm Cancel'}
            </button>
            <button
              type="button"
              className="secondary-button small"
              onClick={() => setConfirmOpen(false)}
              disabled={cancelling}
            >
              Keep Ride
            </button>
          </div>
        </form>
      )}

      {ride.status === 'in_progress' && (
        <p className="muted-text">
          Rider cancellation is no longer available once the trip is in progress.
        </p>
      )}
    </div>
  );
}
