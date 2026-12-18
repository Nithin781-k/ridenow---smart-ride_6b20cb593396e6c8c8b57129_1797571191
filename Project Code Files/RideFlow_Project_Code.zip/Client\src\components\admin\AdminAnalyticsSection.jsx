import { useCallback, useEffect, useState } from 'react';
import { getAdminAnalytics } from '../../services/adminService';

function formatInr(amount) {
  if (typeof amount !== 'number' || Number.isNaN(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function AdminAnalyticsSection() {
  const [state, setState] = useState({
    loading: true,
    analytics: null,
    error: '',
  });

  const loadAnalytics = useCallback(async (signal) => {
    try {
      const res = await getAdminAnalytics(signal);
      if (signal?.aborted) return;
      setState({ loading: false, analytics: res?.data || null, error: '' });
    } catch (err) {
      if (err.name === 'AbortError' || signal?.aborted) return;
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Failed to load platform analytics.',
      }));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getAdminAnalytics(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setState({ loading: false, analytics: res?.data || null, error: '' });
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Failed to load platform analytics.',
        }));
      });
    return () => controller.abort();
  }, []);

  const data = state.analytics;

  return (
    <div className="dashboard-container">
      <section className="panel">
        <div className="health-header">
          <div>
            <span className="eyebrow">Analytics</span>
            <h2>Platform Overview</h2>
          </div>
          <button
            type="button"
            className="secondary-button small"
            onClick={() => {
              setState((prev) => ({ ...prev, loading: true }));
              loadAnalytics();
            }}
            disabled={state.loading}
          >
            Refresh
          </button>
        </div>

        {state.error && (
          <div className="alert alert-error" role="alert">
            {state.error}
          </div>
        )}

        {state.loading && <p className="muted-text">Aggregating platform metrics...</p>}

        {!state.loading && data && (
          <>
            <div className="stats-grid">
              <div className="metric-card">
                <span className="eyebrow">Total Users</span>
                <strong className="metric-value">{data.users.total}</strong>
                <span className="muted-text">
                  {data.users.active} active • {data.users.inactive} suspended
                </span>
              </div>
              <div className="metric-card">
                <span className="eyebrow">Pending Reviews</span>
                <strong className="metric-value">
                  {data.applications.pendingDrivers + data.applications.pendingOperators}
                </strong>
                <span className="muted-text">
                  {data.applications.pendingDrivers} drivers •{' '}
                  {data.applications.pendingOperators} operators
                </span>
              </div>
              <div className="metric-card">
                <span className="eyebrow">Total Rides</span>
                <strong className="metric-value">{data.rides.total}</strong>
                <span className="muted-text">
                  {data.rides.byStatus.completed} completed • {data.rides.byStatus.requested} open
                </span>
              </div>
              <div className="metric-card">
                <span className="eyebrow">Bus Bookings</span>
                <strong className="metric-value">{data.busBookings.total}</strong>
                <span className="muted-text">
                  {data.busBookings.byStatus.confirmed} confirmed •{' '}
                  {data.busBookings.byStatus.pending_payment} held
                </span>
              </div>
            </div>

            <div className="dashboard-grid">
              <div className="status-box">
                <strong>Users &amp; Fleet Breakdown</strong>
                <dl className="status-details">
                  <div>
                    <dt>Riders</dt>
                    <dd>{data.users.byRole.rider}</dd>
                  </div>
                  <div>
                    <dt>Drivers</dt>
                    <dd>
                      {data.users.byRole.driver} ({data.applications.verifiedDrivers} verified)
                    </dd>
                  </div>
                  <div>
                    <dt>Bus Operators</dt>
                    <dd>
                      {data.users.byRole.bus_operator} ({data.applications.verifiedOperators}{' '}
                      verified)
                    </dd>
                  </div>
                  <div>
                    <dt>Admins</dt>
                    <dd>{data.users.byRole.admin}</dd>
                  </div>
                  <div>
                    <dt>Ride Vehicles</dt>
                    <dd>
                      {data.fleet.totalVehicles} ({data.fleet.activeVehicles} active)
                    </dd>
                  </div>
                  <div>
                    <dt>Buses &amp; Schedules</dt>
                    <dd>
                      {data.fleet.totalBuses} buses • {data.fleet.activeSchedules}/
                      {data.fleet.totalSchedules} active schedules
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="status-box">
                <strong>Rides &amp; Bus Bookings by Status</strong>
                <dl className="status-details">
                  <div>
                    <dt>Local Rides Breakdown</dt>
                    <dd>
                      Req {data.rides.byStatus.requested} • Acc {data.rides.byStatus.accepted} •
                      Arr {data.rides.byStatus.arrived} • Trip {data.rides.byStatus.in_progress} •
                      Done {data.rides.byStatus.completed} • Canc {data.rides.byStatus.cancelled}
                    </dd>
                  </div>
                  <div>
                    <dt>Bus Bookings Breakdown</dt>
                    <dd>
                      Held {data.busBookings.byStatus.pending_payment} • Conf{' '}
                      {data.busBookings.byStatus.confirmed} • Exp{' '}
                      {data.busBookings.byStatus.expired} • Canc{' '}
                      {data.busBookings.byStatus.cancelled}
                    </dd>
                  </div>
                  <div>
                    <dt>Completed Ride Fare Value</dt>
                    <dd>{formatInr(data.rides.completedRideFareValue)}</dd>
                  </div>
                  <div>
                    <dt>Confirmed Bus Ticket Value</dt>
                    <dd>{formatInr(data.busBookings.confirmedBookingValue)}</dd>
                  </div>
                </dl>
              </div>
            </div>

            <div className="status-box">
              <strong>Payment Records Summary (Separated from Booking Value)</strong>
              <p className="muted-text">
                Note: Confirmed bus bookings and completed rides represent booking/fare value. Only
                server-verified Razorpay <code>paid</code> records count toward Gateway-Verified
                Revenue (excluding refunded, failed, cash, and historical simulated entries).
              </p>
              <dl className="status-details">
                <div>
                  <dt>Total Payment Records</dt>
                  <dd>{data.payments.totalRecords}</dd>
                </div>
                <div>
                  <dt>Gateway-Verified Revenue</dt>
                  <dd>{formatInr(data.payments.gatewayVerifiedAmount)}</dd>
                </div>
                <div>
                  <dt>Simulated Online Paid ({data.payments.byStatus.paid.count} paid total)</dt>
                  <dd>{formatInr(data.payments.simulatedPaidAmount)}</dd>
                </div>
                <div>
                  <dt>Cash Paid Records</dt>
                  <dd>{formatInr(data.payments.cashRecordedPaidAmount)}</dd>
                </div>
                <div>
                  <dt>Pending Payments ({data.payments.byStatus.pending.count})</dt>
                  <dd>{formatInr(data.payments.pendingPaymentAmount)}</dd>
                </div>
                <div>
                  <dt>
                    Refunded ({data.payments.byStatus.refunded.count}) / Failed (
                    {data.payments.byStatus.failed.count})
                  </dt>
                  <dd>
                    {formatInr(data.payments.refundedAmount)} /{' '}
                    {formatInr(data.payments.byStatus.failed.amount)}
                  </dd>
                </div>
              </dl>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
