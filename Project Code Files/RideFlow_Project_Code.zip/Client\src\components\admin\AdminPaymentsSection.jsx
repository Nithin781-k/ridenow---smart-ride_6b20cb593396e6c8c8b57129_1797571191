import { useCallback, useEffect, useState } from 'react';
import { getAdminPaymentDetails, getAdminPayments } from '../../services/adminService';
import { retryPaymentRefund } from '../../services/paymentService';

const PAYMENT_STATUSES = ['', 'pending', 'paid', 'failed', 'refunded'];
const PAYMENT_METHODS = ['', 'razorpay', 'cash', 'simulated_online'];

function formatInr(amount) {
  if (typeof amount !== 'number' || Number.isNaN(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function AdminPaymentsSection() {
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [page, setPage] = useState(1);

  const [state, setState] = useState({
    loading: true,
    payments: [],
    pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    error: '',
  });
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [loadingDetailId, setLoadingDetailId] = useState('');
  const [retryingRefundId, setRetryingRefundId] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [detailError, setDetailError] = useState('');

  const loadPayments = useCallback(async (opts, signal) => {
    try {
      const res = await getAdminPayments({ ...opts, limit: 10, signal });
      if (signal?.aborted) return;
      setState({
        loading: false,
        payments: res?.data?.payments || [],
        pagination: res?.data?.pagination || {
          page: opts.page,
          limit: 10,
          total: 0,
          totalPages: 1,
        },
        error: '',
      });
    } catch (err) {
      if (err.name === 'AbortError' || signal?.aborted) return;
      setState((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Failed to load payment records.',
      }));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getAdminPayments({
      status: statusFilter,
      method: methodFilter,
      search: appliedSearch,
      page,
      limit: 10,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setState({
          loading: false,
          payments: res?.data?.payments || [],
          pagination: res?.data?.pagination || { page, limit: 10, total: 0, totalPages: 1 },
          error: '',
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Failed to load payment records.',
        }));
      });
    return () => controller.abort();
  }, [statusFilter, methodFilter, appliedSearch, page]);

  const handleRetryRefund = async (paymentId) => {
    setRetryingRefundId(paymentId);
    setDetailError('');
    setActionSuccess('');
    try {
      const res = await retryPaymentRefund(paymentId);
      setActionSuccess(res?.message || 'Refund retry processed.');
      await loadPayments({
        status: statusFilter,
        method: methodFilter,
        search: appliedSearch,
        page,
      });
      if (selectedPayment?.id === paymentId && res?.data?.payment) {
        setSelectedPayment((prev) => (prev ? { ...prev, ...res.data.payment } : prev));
      }
    } catch (err) {
      setDetailError(err.message || 'Refund retry failed.');
    } finally {
      setRetryingRefundId('');
    }
  };

  const handleToggleDetails = async (paymentId) => {
    if (selectedPayment?.id === paymentId) {
      setSelectedPayment(null);
      return;
    }
    setLoadingDetailId(paymentId);
    setDetailError('');
    try {
      const res = await getAdminPaymentDetails(paymentId);
      setSelectedPayment(res?.data?.payment || null);
    } catch (err) {
      setDetailError(err.message || 'Failed to load payment details.');
    } finally {
      setLoadingDetailId('');
    }
  };

  return (
    <section className="panel">
      <div className="health-header">
        <div>
          <span className="eyebrow">Ledger</span>
          <h2>Payments ({state.pagination.total})</h2>
        </div>
        <button
          type="button"
          className="secondary-button small"
          onClick={() => {
            setState((prev) => ({ ...prev, loading: true }));
            loadPayments({
              status: statusFilter,
              method: methodFilter,
              search: appliedSearch,
              page,
            });
          }}
          disabled={state.loading}
        >
          Refresh
        </button>
      </div>

      <p className="muted-text">
        Razorpay verified payments, cash collections, and historical records.
      </p>

      <form
        className="search-bar-grid"
        onSubmit={(e) => {
          e.preventDefault();
          setState((prev) => ({ ...prev, loading: true }));
          setPage(1);
          setAppliedSearch(searchInput.trim());
        }}
      >
        <div className="field">
          <label htmlFor="pay-search">Search Transaction Ref, Booking Code, or Payer</label>
          <input
            id="pay-search"
            type="text"
            placeholder="Search payment records..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="pay-status">Payment Status</label>
          <select
            id="pay-status"
            value={statusFilter}
            onChange={(e) => {
              setState((prev) => ({ ...prev, loading: true }));
              setPage(1);
              setStatusFilter(e.target.value);
            }}
          >
            {PAYMENT_STATUSES.map((st) => (
              <option key={st || 'all'} value={st}>
                {st ? st.toUpperCase() : 'All Statuses'}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="pay-method">Payment Method</label>
          <select
            id="pay-method"
            value={methodFilter}
            onChange={(e) => {
              setState((prev) => ({ ...prev, loading: true }));
              setPage(1);
              setMethodFilter(e.target.value);
            }}
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m || 'all'} value={m}>
                {m ? m.replace('_', ' ').toUpperCase() : 'All Methods'}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="primary-button">
          Filter
        </button>
      </form>

      {actionSuccess && <div className="alert alert-success">{actionSuccess}</div>}
      {detailError && <div className="alert alert-error">{detailError}</div>}
      {state.error && <div className="alert alert-error">{state.error}</div>}
      {state.loading && <p className="muted-text">Loading payment records...</p>}

      {!state.loading && state.payments.length === 0 && (
        <div className="status-box">
          <strong>No payment records exist</strong>
          <p className="muted-text">
            No real payment records match this query. Confirmed bookings without a payment checkout
            step do not generate synthetic payment rows.
          </p>
        </div>
      )}

      {!state.loading && state.payments.length > 0 && (
        <ul className="ride-list">
          {state.payments.map((pay) => {
            const isExpanded = selectedPayment?.id === pay.id;
            return (
              <li key={pay.id} className="ride-item">
                <div className="ride-item-top">
                  <strong>
                    {formatInr(pay.amount)} ({pay.currency}) — {pay.bookingType.toUpperCase()}
                  </strong>
                  <div className="action-row">
                    <span className="vehicle-pill">
                      {pay.method === 'razorpay'
                        ? pay.gatewayVerified
                          ? 'RAZORPAY (VERIFIED)'
                          : 'RAZORPAY (UNVERIFIED)'
                        : pay.method === 'simulated_online'
                          ? 'SIMULATED (HISTORICAL)'
                          : 'CASH RECORD'}
                    </span>
                    <span className={`status-pill status-${pay.status === 'paid' ? 'verified' : pay.status === 'failed' ? 'cancelled' : 'pending'}`}>
                      {pay.status}
                    </span>
                  </div>
                </div>
                <div className="ride-meta">
                  <span>Payer: {pay.payer?.name || 'Unknown'} ({pay.payer?.phoneMasked || '—'})</span>
                  <span>Ref: <code>{pay.transactionRef || pay.razorpayOrderId || pay.id}</code></span>
                  {pay.razorpayPaymentId && (
                    <span>RZP Payment: <code>{pay.razorpayPaymentId}</code></span>
                  )}
                  {pay.refundStatus && pay.refundStatus !== 'none' && (
                    <span>
                      Refund: <strong>{pay.refundStatus}</strong>
                      {pay.razorpayRefundId ? ` (${pay.razorpayRefundId})` : ''}
                    </span>
                  )}
                  {pay.busBooking && (
                    <span>Ticket: <code>{pay.busBooking.bookingCode}</code> ({pay.busBooking.status})</span>
                  )}
                  {pay.ride && <span>Ride: <code>{pay.ride.id}</code> ({pay.ride.status})</span>}
                </div>

                <div className="action-row">
                  <button
                    type="button"
                    className="secondary-button small"
                    onClick={() => handleToggleDetails(pay.id)}
                    disabled={loadingDetailId === pay.id}
                  >
                    {loadingDetailId === pay.id
                      ? 'Loading...'
                      : isExpanded
                        ? 'Hide Details'
                        : 'View Record Details'}
                  </button>
                  {pay.method === 'razorpay' &&
                    pay.status === 'paid' &&
                    ['failed', 'pending'].includes(pay.refundStatus) && (
                      <button
                        type="button"
                        className="primary-button small"
                        onClick={() => handleRetryRefund(pay.id)}
                        disabled={retryingRefundId === pay.id}
                      >
                        {retryingRefundId === pay.id ? 'Retrying Refund...' : 'Retry Refund'}
                      </button>
                    )}
                </div>

                {isExpanded && selectedPayment && (
                  <div className="status-box">
                    <strong>Payment Record Audit</strong>
                    <dl className="status-details">
                      <div>
                        <dt>Verification Status</dt>
                        <dd>
                          {selectedPayment.gatewayVerified
                            ? 'Gateway Verified'
                            : `Unverified by Gateway (${selectedPayment.verificationSource})`}
                        </dd>
                      </div>
                      <div>
                        <dt>Created / Paid / Refunded</dt>
                        <dd>
                          {new Date(selectedPayment.timestamps.createdAt).toLocaleString()} /{' '}
                          {selectedPayment.timestamps.paidAt
                            ? new Date(selectedPayment.timestamps.paidAt).toLocaleString()
                            : '—'}{' '}
                          /{' '}
                          {selectedPayment.timestamps.refundedAt
                            ? new Date(selectedPayment.timestamps.refundedAt).toLocaleString()
                            : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt>Failure Reason</dt>
                        <dd>{selectedPayment.failureReason || '—'}</dd>
                      </div>
                    </dl>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {state.pagination.totalPages > 1 && (
        <div className="pagination-row">
          <button
            type="button"
            className="secondary-button small"
            disabled={page <= 1 || state.loading}
            onClick={() => {
              setState((prev) => ({ ...prev, loading: true }));
              setPage((p) => Math.max(1, p - 1));
            }}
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
            onClick={() => {
              setState((prev) => ({ ...prev, loading: true }));
              setPage((p) => p + 1);
            }}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}
