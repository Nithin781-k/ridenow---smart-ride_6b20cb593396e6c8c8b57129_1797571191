import { useCallback, useEffect, useState } from 'react';
import { getMyPayments } from '../../services/paymentService';

const STATUS_FILTERS = ['', 'paid', 'pending', 'failed', 'refunded'];

function formatInr(amount) {
  if (typeof amount !== 'number' || Number.isNaN(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function MyPaymentsSection() {
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [state, setState] = useState({
    loading: true,
    payments: [],
    pagination: { page: 1, limit: 8, total: 0, totalPages: 1 },
    error: '',
  });

  const loadPayments = useCallback(async (pageVal, statusVal, signal) => {
    try {
      const res = await getMyPayments({ status: statusVal, page: pageVal, limit: 8, signal });
      if (signal?.aborted) return;
      setState({
        loading: false,
        payments: res?.data?.payments || [],
        pagination: res?.data?.pagination || { page: pageVal, limit: 8, total: 0, totalPages: 1 },
        error: '',
      });
    } catch (err) {
      if (err.name === 'AbortError' || signal?.aborted) return;
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Failed to load payment receipts.',
      }));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadPayments(page, statusFilter, controller.signal);
    return () => controller.abort();
  }, [page, statusFilter, loadPayments]);

  return (
    <section className="panel" aria-labelledby="my-payments-heading">
      <div className="health-header">
        <div>
          <span className="eyebrow">Transaction History</span>
          <h2 id="my-payments-heading">My Payments &amp; Refunds</h2>
        </div>
        <div className="action-row">
          <div className="preset-row">
            {STATUS_FILTERS.map((st) => (
              <button
                key={st || 'all'}
                type="button"
                className={statusFilter === st ? 'primary-button small' : 'secondary-button small'}
                onClick={() => {
                  setState((prev) => ({ ...prev, loading: true }));
                  setPage(1);
                  setStatusFilter(st);
                }}
              >
                {st ? st.toUpperCase() : 'ALL'}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="secondary-button small"
            onClick={() => {
              setState((prev) => ({ ...prev, loading: true }));
              loadPayments(page, statusFilter);
            }}
            disabled={state.loading}
          >
            Refresh
          </button>
        </div>
      </div>

      {state.loading && <p className="muted-text">Loading payment receipts...</p>}
      {!state.loading && state.error && <div className="alert alert-error">{state.error}</div>}

      {!state.loading && !state.error && state.payments.length === 0 && (
        <div className="status-box">
          <strong>No payment records found</strong>
          <p className="muted-text">
            Razorpay transactions and driver-confirmed cash ride receipts appear here.
          </p>
        </div>
      )}

      {!state.loading && state.payments.length > 0 && (
        <ul className="ride-list">
          {state.payments.map((pay) => (
            <li key={pay.id} className="ride-item">
              <div className="ride-item-top">
                <strong>
                  {formatInr(pay.amount)} ({pay.currency}) —{' '}
                  {pay.bookingType === 'bus_booking' ? 'BUS TICKET' : 'LOCAL RIDE'}
                </strong>
                <div className="action-row">
                  <span className="vehicle-pill">
                    {pay.method === 'razorpay'
                      ? pay.gatewayVerified
                        ? 'RAZORPAY VERIFIED'
                        : 'RAZORPAY PENDING'
                      : pay.method === 'cash'
                        ? 'CASH'
                        : 'SIMULATED (HISTORICAL)'}
                  </span>
                  <span
                    className={`status-pill status-${
                      pay.status === 'paid'
                        ? 'verified'
                        : pay.status === 'failed'
                          ? 'cancelled'
                          : 'pending'
                    }`}
                  >
                    {pay.status}
                  </span>
                </div>
              </div>

              <div className="ride-meta">
                {pay.busBooking && (
                  <span>
                    Ticket: <code>{pay.busBooking.bookingCode}</code> ({pay.busBooking.status})
                  </span>
                )}
                {pay.ride && (
                  <span>
                    Ride ({pay.ride.vehicleType}): <code>{pay.ride.id}</code>
                  </span>
                )}
                {pay.razorpayPaymentId && (
                  <span>
                    Payment ID: <code>{pay.razorpayPaymentId}</code>
                  </span>
                )}
                {pay.razorpayRefundId && (
                  <span>
                    Refund ID: <code>{pay.razorpayRefundId}</code> ({pay.refundStatus})
                  </span>
                )}
                <span>{new Date(pay.paidAt || pay.createdAt).toLocaleString()}</span>
              </div>

              {pay.failureReason && <p className="muted-text">{pay.failureReason}</p>}
            </li>
          ))}
        </ul>
      )}

      {state.pagination.totalPages > 1 && (
        <div className="pagination-row">
          <button
            type="button"
            className="secondary-button small"
            disabled={page <= 1 || state.loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <span className="muted-text">
            Page {state.pagination.page} of {state.pagination.totalPages}
          </span>
          <button
            type="button"
            className="secondary-button small"
            disabled={page >= state.pagination.totalPages || state.loading}
            onClick={() => setPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
