import { useEffect, useState } from 'react';
import { getOperatorMetrics } from '../../services/operatorService';

function formatInr(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount || 0);
}

export function OperatorPerformanceSection() {
  const [state, setState] = useState({
    loading: true,
    metrics: null,
    error: '',
  });

  const refreshMetrics = () => {
    setState((prev) => ({ ...prev, loading: true, error: '' }));
    getOperatorMetrics()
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
          error: err.message || 'Unable to load operator performance metrics.',
        }));
      });
  };

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getOperatorMetrics(controller.signal)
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
          error: err.message || 'Unable to load operator performance metrics.',
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const m = state.metrics;

  return (
    <section className="panel" aria-labelledby="operator-metrics-heading">
      <div className="health-header">
        <div>
          <span className="eyebrow">Operations &amp; Occupancy</span>
          <h2 id="operator-metrics-heading">Business Performance Metrics</h2>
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

      {state.loading && <p className="muted-text">Loading operator metrics...</p>}
      {!state.loading && state.error && <div className="alert alert-error">{state.error}</div>}

      {!state.loading && m && (
        <>
          <div className="stats-grid">
            <div className="metric-card">
              <span className="eyebrow">Seat Occupancy Rate</span>
              <strong className="metric-value">{m.occupancy.occupancyRatePercent}%</strong>
              <span className="muted-text">
                {m.occupancy.confirmedSeats} / {m.occupancy.totalScheduledSeats} seats
              </span>
            </div>
            <div className="metric-card">
              <span className="eyebrow">Confirmed Bookings</span>
              <strong className="metric-value">
                {m.bookings.confirmed + m.bookings.completed}
              </strong>
              <span className="muted-text">{m.bookings.total} total bookings</span>
            </div>
            <div className="metric-card">
              <span className="eyebrow">Confirmed Booking Value</span>
              <strong className="metric-value">
                {formatInr(m.financials.confirmedBookingValue)}
              </strong>
              <span className="muted-text">Booking value (not gateway revenue)</span>
            </div>
            <div className="metric-card">
              <span className="eyebrow">Razorpay Verified</span>
              <strong className="metric-value">
                {formatInr(m.financials.gatewayVerifiedAmount)}
              </strong>
              <span className="muted-text">Gateway-verified paid bookings (excludes refunds)</span>
            </div>
          </div>

          <div className="status-box">
            <strong>Bookings &amp; Payment Ledger Summary</strong>
            <dl className="status-details">
              <div>
                <dt>Pending Holds</dt>
                <dd>{m.bookings.pendingPayment}</dd>
              </div>
              <div>
                <dt>Cancelled / Expired</dt>
                <dd>
                  {m.bookings.cancelled} / {m.bookings.expired}
                </dd>
              </div>
              <div>
                <dt>Cash Recorded Paid</dt>
                <dd>{formatInr(m.financials.cashRecordedPaidAmount)}</dd>
              </div>
              <div>
                <dt>Simulated Paid</dt>
                <dd>{formatInr(m.financials.simulatedPaidAmount)}</dd>
              </div>
            </dl>
          </div>

          <div>
            <h3>Top Routes by Confirmed Seats</h3>
            {m.topRoutes.length === 0 ? (
              <p className="muted-text">
                No confirmed route bookings recorded yet. Metrics update automatically once passengers confirm seats.
              </p>
            ) : (
              <ul className="ride-list">
                {m.topRoutes.map((route) => (
                  <li key={route.routeId} className="ride-item">
                    <div className="ride-item-top">
                      <strong>
                        {route.originCity} → {route.destinationCity}
                      </strong>
                      <strong>{formatInr(route.bookingValue)}</strong>
                    </div>
                    <div className="ride-meta">
                      <span>{route.bookingsCount} booking(s)</span>
                      <span>{route.confirmedSeats} seat(s) sold</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}
