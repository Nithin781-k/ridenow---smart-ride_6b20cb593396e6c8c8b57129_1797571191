import { useEffect, useState } from 'react';
import { getDriverMetrics } from '../../services/driverService';

function formatInr(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount || 0);
}

export function DriverPerformanceSection() {
  const [state, setState] = useState({
    loading: true,
    metrics: null,
    error: '',
  });

  const refreshMetrics = () => {
    setState((prev) => ({ ...prev, loading: true, error: '' }));
    getDriverMetrics()
      .then((res) => {
        setState({
          loading: false,
          metrics: res?.data || null,
          error: '',
        });
      })
      .catch((err) => {
        setState((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Unable to load performance metrics.',
        }));
      });
  };

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getDriverMetrics(controller.signal)
      .then((res) => {
        if (!active) return;
        setState({
          loading: false,
          metrics: res?.data || null,
          error: '',
        });
      })
      .catch((err) => {
        if (!active || err.name === 'AbortError') return;
        setState({
          loading: false,
          metrics: null,
          error: err.message || 'Unable to load performance metrics.',
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const m = state.metrics;

  return (
    <section className="panel" aria-labelledby="driver-metrics-heading">
      <div className="health-header">
        <div>
          <span className="eyebrow">Performance Summary</span>
          <h2 id="driver-metrics-heading">Driver Metrics &amp; Fare Summary</h2>
        </div>
        <button
          type="button"
          className="secondary-button small"
          onClick={refreshMetrics}
          disabled={state.loading}
        >
          {state.loading ? 'Loading...' : 'Refresh'}
        </button>
      </div>

      {state.loading && <p className="muted-text">Loading performance metrics...</p>}
      {!state.loading && state.error && <div className="alert alert-error">{state.error}</div>}

      {!state.loading && m && (
        <>
          <div className="stats-grid">
            <div className="metric-card">
              <span className="eyebrow">Completed Rides</span>
              <strong className="metric-value">{m.rides.completed}</strong>
              <span className="muted-text">{m.rides.totalDistanceKm} km total distance</span>
            </div>
            <div className="metric-card">
              <span className="eyebrow">Cancelled (Driver)</span>
              <strong className="metric-value">{m.rides.cancelledByDriver}</strong>
              <span className="muted-text">{m.rides.cancelledTotal} total assigned cancelled</span>
            </div>
            <div className="metric-card">
              <span className="eyebrow">Completion Rate</span>
              <strong className="metric-value">{m.rides.completionRatePercent}%</strong>
              <span className="muted-text">{m.rides.completionRateBasis}</span>
            </div>
            <div className="metric-card">
              <span className="eyebrow">Passenger Rating</span>
              <strong className="metric-value">
                {m.ratings.ratingCount > 0 ? `★ ${Number(m.ratings.ratingAverage).toFixed(2)}` : '—'}
              </strong>
              <span className="muted-text">{m.ratings.ratingCount} rating(s)</span>
            </div>
          </div>

          <div className="status-box">
            <strong>Fare &amp; Payment Breakdown (INR)</strong>
            <p className="muted-text">
              Ride fare totals distinguish rider payment preference from verified Razorpay gateway
              payments and driver-confirmed cash collections.
            </p>
            <dl className="status-details">
              <div>
                <dt>Completed Ride Fare Value</dt>
                <dd>{formatInr(m.earnings.completedRideFareValue)}</dd>
              </div>
              <div>
                <dt>Cash-Preferred Trips</dt>
                <dd>{formatInr(m.earnings.cashPreferredFareValue)}</dd>
              </div>
              <div>
                <dt>Online-Preferred Trips (Razorpay / Legacy Sim)</dt>
                <dd>
                  {formatInr(m.earnings.razorpayPreferredFareValue || 0)} /{' '}
                  {formatInr(m.earnings.simulatedOnlinePreferredFareValue)}
                </dd>
              </div>
              <div>
                <dt>Recorded Payment (Paid Cash / Sim)</dt>
                <dd>
                  {formatInr(m.earnings.recordedCashPaidAmount)} /{' '}
                  {formatInr(m.earnings.recordedSimulatedPaidAmount)}
                </dd>
              </div>
              <div>
                <dt>Razorpay Gateway-Verified</dt>
                <dd>{formatInr(m.earnings.gatewayVerifiedAmount)}</dd>
              </div>
            </dl>
          </div>
        </>
      )}
    </section>
  );
}
