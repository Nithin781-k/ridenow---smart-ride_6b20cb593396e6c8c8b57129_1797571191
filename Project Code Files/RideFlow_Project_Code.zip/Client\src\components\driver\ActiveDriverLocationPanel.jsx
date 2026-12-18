import { useCallback, useEffect, useRef, useState } from 'react';
import { useSocket } from '../../hooks/useSocket';
import { updateDriverLocationRest } from '../../services/driverService';

const MIN_PING_INTERVAL_MS = 3500;

export function ActiveDriverLocationPanel({ activeRide }) {
  const { connected, joinRideRoom, leaveRideRoom, emitDriverLocation } = useSocket();

  const [sharing, setSharing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [lastCoords, setLastCoords] = useState(null);
  const watchIdRef = useRef(null);
  const lastSentAtRef = useRef(0);

  const rideId = activeRide?.id;
  const isEligible = Boolean(
    rideId && ['accepted', 'arrived', 'in_progress'].includes(activeRide.status)
  );

  const clearGeoWatch = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const stopWatch = useCallback(() => {
    clearGeoWatch();
    setSharing(false);
  }, [clearGeoWatch]);

  useEffect(() => {
    if (!isEligible || !rideId || !connected) {
      return undefined;
    }
    joinRideRoom(rideId);
    return () => {
      leaveRideRoom(rideId);
    };
  }, [isEligible, rideId, connected, joinRideRoom, leaveRideRoom]);

  // Automatically clear geolocation watch when ride becomes ineligible or component unmounts
  useEffect(() => {
    if (!isEligible) {
      clearGeoWatch();
    }
    return () => {
      clearGeoWatch();
    };
  }, [isEligible, clearGeoWatch]);

  const publishCoordinates = useCallback(
    async ({ lat, lng, heading = null }) => {
      if (!rideId) return;
      const now = Date.now();
      if (now - lastSentAtRef.current < MIN_PING_INTERVAL_MS) {
        return;
      }
      lastSentAtRef.current = now;

      const payload = {
        rideId,
        lat: Number(lat),
        lng: Number(lng),
        ...(heading !== null && Number.isFinite(heading) ? { heading } : {}),
        recordedAt: new Date(now).toISOString(),
      };

      try {
        if (connected) {
          await emitDriverLocation(payload);
        } else {
          await updateDriverLocationRest(payload);
        }
        setLastCoords({ lat: payload.lat, lng: payload.lng, updatedAt: now });
        setErrorMsg('');
        setStatusMsg(
          `Shared location (${payload.lat.toFixed(5)}, ${payload.lng.toFixed(5)}) via ${
            connected ? 'live socket' : 'HTTPS'
          }.`
        );
      } catch (err) {
        setErrorMsg(err.message || 'Failed to publish driver coordinates.');
      }
    },
    [rideId, connected, emitDriverLocation]
  );

  const handleStartSharing = () => {
    setErrorMsg('');
    setStatusMsg('');

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setErrorMsg('Browser geolocation is unavailable on this device.');
      return;
    }

    stopWatch();
    setSharing(true);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        publishCoordinates({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          heading:
            typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading)
              ? pos.coords.heading
              : null,
        });
      },
      (geoErr) => {
        if (geoErr.code === 1) {
          setErrorMsg(
            'Location permission denied. Enable browser location permission to share pickup updates.'
          );
          stopWatch();
        } else if (geoErr.code === 2) {
          setErrorMsg('GPS position is currently unavailable.');
        } else {
          setErrorMsg('Location request timed out. Retrying...');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 5000,
        timeout: 10000,
      }
    );
  };

  const handleSendSampleStep = () => {
    const pickupLat = activeRide?.pickupLocation?.lat;
    const pickupLng = activeRide?.pickupLocation?.lng;
    if (typeof pickupLat !== 'number' || typeof pickupLng !== 'number') {
      setErrorMsg('Ride pickup coordinates missing for sample update.');
      return;
    }
    // Offset ~0.008 deg (~0.9 km) near pickup so desktop/no-GPS testing exercises real server validation
    lastSentAtRef.current = 0;
    publishCoordinates({
      lat: Number((pickupLat - 0.008).toFixed(6)),
      lng: Number((pickupLng - 0.006).toFixed(6)),
    });
  };

  if (!isEligible) return null;

  return (
    <div className="status-box">
      <div className="ride-item-top">
        <strong>Live Location Sharing</strong>
        <span className="muted-text">{sharing ? 'Watching GPS' : 'Inactive'}</span>
      </div>
      <p className="muted-text">
        Location permission shares your coordinates exclusively with the assigned rider during this active trip for approximate pickup ETA and stops automatically when the ride ends.
      </p>

      {errorMsg && (
        <div className="alert alert-error" role="alert">
          {errorMsg}
        </div>
      )}
      {statusMsg && (
        <div className="alert alert-success" role="status">
          {statusMsg}
        </div>
      )}
      {lastCoords && (
        <p className="muted-text">
          Last sent: {lastCoords.lat.toFixed(5)}, {lastCoords.lng.toFixed(5)} at{' '}
          {new Date(lastCoords.updatedAt).toLocaleTimeString()}
        </p>
      )}

      <div className="action-row">
        {!sharing ? (
          <button type="button" className="primary-button small" onClick={handleStartSharing}>
            Start Live Location Sharing
          </button>
        ) : (
          <button type="button" className="secondary-button small" onClick={stopWatch}>
            Stop Location Sharing
          </button>
        )}
        <button type="button" className="secondary-button small" onClick={handleSendSampleStep}>
          Send Current / Nearby Test Ping
        </button>
      </div>
    </div>
  );
}
