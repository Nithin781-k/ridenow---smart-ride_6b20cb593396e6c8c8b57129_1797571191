import { useCallback, useEffect, useState } from 'react';
import { getAdminBusBookingDetails, getAdminBusBookings } from '../../services/adminService';

const BOOKING_STATUSES = ['', 'pending_payment', 'confirmed', 'expired', 'cancelled', 'completed'];

function formatInr(amount) {
  if (typeof amount !== 'number' || Number.isNaN(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function AdminBusBookingsSection() {
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [travelDate, setTravelDate] = useState('');
  const [page, setPage] = useState(1);

  const [state, setState] = useState({
    loading: true,
    bookings: [],
    pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    error: '',
  });
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [loadingDetailId, setLoadingDetailId] = useState('');
  const [detailError, setDetailError] = useState('');

  const loadBookings = useCallback(async (opts, signal) => {
    try {
      const res = await getAdminBusBookings({ ...opts, limit: 10, signal });
      if (signal?.aborted) return;
      setState({
        loading: false,
        bookings: res?.data?.bookings || [],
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
        error: err.message || 'Failed to load bus bookings.',
      }));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getAdminBusBookings({
      status: statusFilter,
      date: travelDate,
      search: appliedSearch,
      page,
      limit: 10,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setState({
          loading: false,
          bookings: res?.data?.bookings || [],
          pagination: res?.data?.pagination || { page, limit: 10, total: 0, totalPages: 1 },
          error: '',
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Failed to load bus bookings.',
        }));
      });
    return () => controller.abort();
  }, [statusFilter, travelDate, appliedSearch, page]);

  const handleToggleDetails = async (bookingId) => {
    if (selectedBooking?.id === bookingId) {
      setSelectedBooking(null);
      return;
    }
    setLoadingDetailId(bookingId);
    setDetailError('');
    try {
      const res = await getAdminBusBookingDetails(bookingId);
      setSelectedBooking(res?.data?.booking || null);
    } catch (err) {
      setDetailError(err.message || 'Failed to load ticket details.');
    } finally {
      setLoadingDetailId('');
    }
  };

  return (
    <section className="panel">
      <div className="health-header">
        <div>
          <span className="eyebrow">Read-Only Bus Reservations</span>
          <h2>Bus Bookings ({state.pagination.total})</h2>
        </div>
        <button
          type="button"
          className="secondary-button small"
          onClick={() => {
            setState((prev) => ({ ...prev, loading: true }));
            loadBookings({
              status: statusFilter,
              date: travelDate,
              search: appliedSearch,
              page,
            });
          }}
          disabled={state.loading}
        >
          Refresh
        </button>
      </div>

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
          <label htmlFor="bk-search">Search Booking Code, Passenger, or Rider</label>
          <input
            id="bk-search"
            type="text"
            placeholder="e.g. RFB-..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="bk-status">Booking Status</label>
          <select
            id="bk-status"
            value={statusFilter}
            onChange={(e) => {
              setState((prev) => ({ ...prev, loading: true }));
              setPage(1);
              setStatusFilter(e.target.value);
            }}
          >
            {BOOKING_STATUSES.map((st) => (
              <option key={st || 'all'} value={st}>
                {st ? st.replace('_', ' ').toUpperCase() : 'All Statuses'}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="bk-date">Travel Date</label>
          <input
            id="bk-date"
            type="date"
            value={travelDate}
            onChange={(e) => {
              setState((prev) => ({ ...prev, loading: true }));
              setPage(1);
              setTravelDate(e.target.value);
            }}
          />
        </div>
        <button type="submit" className="primary-button">
          Filter
        </button>
      </form>

      {detailError && <div className="alert alert-error">{detailError}</div>}
      {state.error && <div className="alert alert-error">{state.error}</div>}
      {state.loading && <p className="muted-text">Loading bus bookings...</p>}

      {!state.loading && state.bookings.length === 0 && (
        <div className="status-box">
          <strong>No bus bookings found</strong>
          <p className="muted-text">No bus reservations match your search or travel date filters.</p>
        </div>
      )}

      {!state.loading && state.bookings.length > 0 && (
        <ul className="ride-list">
          {state.bookings.map((bk) => {
            const isExpanded = selectedBooking?.id === bk.id;
            return (
              <li key={bk.id} className="ride-item">
                <div className="ride-item-top">
                  <strong>
                    <code>{bk.bookingCode}</code> — {bk.operator?.companyName || 'Operator'}
                  </strong>
                  <span className={`status-pill status-${bk.status}`}>{bk.status}</span>
                </div>
                {bk.schedule?.route && (
                  <p className="ride-route">
                    {bk.schedule.route.originCity} &rarr; {bk.schedule.route.destinationCity} •{' '}
                    {bk.schedule.bus?.busName} (<code>{bk.schedule.bus?.busNumber}</code>)
                  </p>
                )}
                <div className="ride-meta">
                  <span>Rider: {bk.rider?.name || 'Unknown'} ({bk.rider?.phoneMasked || '—'})</span>
                  <span>Seats: {bk.seatNumbers.join(', ')} ({bk.passengerCount} pax)</span>
                  <strong>{formatInr(bk.totalAmount)}</strong>
                  {bk.schedule?.departureTime && (
                    <span>Travel: {new Date(bk.schedule.departureTime).toLocaleString()}</span>
                  )}
                </div>

                <div className="action-row">
                  <button
                    type="button"
                    className="secondary-button small"
                    onClick={() => handleToggleDetails(bk.id)}
                    disabled={loadingDetailId === bk.id}
                  >
                    {loadingDetailId === bk.id
                      ? 'Loading...'
                      : isExpanded
                        ? 'Hide Ticket Details'
                        : 'View Ticket & Passengers'}
                  </button>
                </div>

                {isExpanded && selectedBooking && (
                  <div className="status-box">
                    <strong>Ticket &amp; Passenger Manifest</strong>
                    <dl className="status-details">
                      <div>
                        <dt>Boarding / Dropping</dt>
                        <dd>
                          {selectedBooking.boardingPoint} &rarr; {selectedBooking.droppingPoint}
                        </dd>
                      </div>
                      <div>
                        <dt>Hold Expires / Confirmed</dt>
                        <dd>
                          {selectedBooking.timestamps.holdExpiresAt
                            ? new Date(selectedBooking.timestamps.holdExpiresAt).toLocaleString()
                            : '—'}{' '}
                          /{' '}
                          {selectedBooking.timestamps.confirmedAt
                            ? new Date(selectedBooking.timestamps.confirmedAt).toLocaleString()
                            : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt>Created / Cancelled</dt>
                        <dd>
                          {new Date(selectedBooking.timestamps.createdAt).toLocaleString()} /{' '}
                          {selectedBooking.timestamps.cancelledAt
                            ? new Date(selectedBooking.timestamps.cancelledAt).toLocaleString()
                            : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt>Passengers</dt>
                        <dd>
                          {(selectedBooking.passengers || [])
                            .map((p) => `${p.seatNumber}: ${p.name} (${p.age}, ${p.gender})`)
                            .join('; ') || '—'}
                        </dd>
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
