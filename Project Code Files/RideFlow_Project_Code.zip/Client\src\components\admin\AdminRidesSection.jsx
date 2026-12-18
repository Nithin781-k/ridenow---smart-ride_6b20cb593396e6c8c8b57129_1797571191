import { useCallback, useEffect, useState } from 'react';
import { getAdminRideDetails, getAdminRides } from '../../services/adminService';

const RIDE_STATUSES = ['', 'requested', 'accepted', 'arrived', 'in_progress', 'completed', 'cancelled'];
const VEHICLE_TYPES = ['', 'bike', 'auto', 'cab'];

function formatInr(amount) {
  if (typeof amount !== 'number' || Number.isNaN(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function AdminRidesSection() {
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [vehicleTypeFilter, setVehicleTypeFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [page, setPage] = useState(1);

  const [state, setState] = useState({
    loading: true,
    rides: [],
    pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    error: '',
  });
  const [selectedRide, setSelectedRide] = useState(null);
  const [loadingDetailId, setLoadingDetailId] = useState('');
  const [detailError, setDetailError] = useState('');

  const loadRides = useCallback(async (opts, signal) => {
    try {
      const res = await getAdminRides({ ...opts, limit: 10, signal });
      if (signal?.aborted) return;
      setState({
        loading: false,
        rides: res?.data?.rides || [],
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
        error: err.message || 'Failed to load ride records.',
      }));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getAdminRides({
      status: statusFilter,
      vehicleType: vehicleTypeFilter,
      date: dateFilter,
      search: appliedSearch,
      page,
      limit: 10,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setState({
          loading: false,
          rides: res?.data?.rides || [],
          pagination: res?.data?.pagination || { page, limit: 10, total: 0, totalPages: 1 },
          error: '',
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Failed to load ride records.',
        }));
      });
    return () => controller.abort();
  }, [statusFilter, vehicleTypeFilter, dateFilter, appliedSearch, page]);

  const handleToggleDetails = async (rideId) => {
    if (selectedRide?.id === rideId) {
      setSelectedRide(null);
      return;
    }
    setLoadingDetailId(rideId);
    setDetailError('');
    try {
      const res = await getAdminRideDetails(rideId);
      setSelectedRide(res?.data?.ride || null);
    } catch (err) {
      setDetailError(err.message || 'Failed to load ride details.');
    } finally {
      setLoadingDetailId('');
    }
  };

  return (
    <section className="panel">
      <div className="health-header">
        <div>
          <span className="eyebrow">Read-Only Local Rides</span>
          <h2>Ride Monitoring ({state.pagination.total})</h2>
        </div>
        <button
          type="button"
          className="secondary-button small"
          onClick={() => {
            setState((prev) => ({ ...prev, loading: true }));
            loadRides({
              status: statusFilter,
              vehicleType: vehicleTypeFilter,
              date: dateFilter,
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
          <label htmlFor="ride-search">Search Ride ID, Address, or Rider/Driver</label>
          <input
            id="ride-search"
            type="text"
            placeholder="Search rides..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="ride-status">Status</label>
          <select
            id="ride-status"
            value={statusFilter}
            onChange={(e) => {
              setState((prev) => ({ ...prev, loading: true }));
              setPage(1);
              setStatusFilter(e.target.value);
            }}
          >
            {RIDE_STATUSES.map((st) => (
              <option key={st || 'all'} value={st}>
                {st ? st.replace('_', ' ').toUpperCase() : 'All Statuses'}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="ride-vtype">Vehicle Type &amp; Date</label>
          <div className="coord-row">
            <select
              id="ride-vtype"
              value={vehicleTypeFilter}
              onChange={(e) => {
                setState((prev) => ({ ...prev, loading: true }));
                setPage(1);
                setVehicleTypeFilter(e.target.value);
              }}
            >
              {VEHICLE_TYPES.map((vt) => (
                <option key={vt || 'all'} value={vt}>
                  {vt ? vt.toUpperCase() : 'All Vehicles'}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="Filter by ride creation date"
              value={dateFilter}
              onChange={(e) => {
                setState((prev) => ({ ...prev, loading: true }));
                setPage(1);
                setDateFilter(e.target.value);
              }}
            />
          </div>
        </div>
        <button type="submit" className="primary-button">
          Filter
        </button>
      </form>

      {detailError && <div className="alert alert-error">{detailError}</div>}
      {state.error && <div className="alert alert-error">{state.error}</div>}
      {state.loading && <p className="muted-text">Loading rides...</p>}

      {!state.loading && state.rides.length === 0 && (
        <div className="status-box">
          <strong>No local rides found</strong>
          <p className="muted-text">No rides match your current search or filter criteria.</p>
        </div>
      )}

      {!state.loading && state.rides.length > 0 && (
        <ul className="ride-list">
          {state.rides.map((ride) => {
            const isExpanded = selectedRide?.id === ride.id;
            return (
              <li key={ride.id} className="ride-item">
                <div className="ride-item-top">
                  <strong>
                    <code>{ride.id}</code>
                  </strong>
                  <div className="action-row">
                    <span className="vehicle-pill">{ride.vehicleType}</span>
                    <span className={`status-pill status-${ride.status}`}>{ride.status}</span>
                  </div>
                </div>
                <p className="ride-route">
                  {ride.pickupLocation?.address} &rarr; {ride.dropoffLocation?.address}
                </p>
                <div className="ride-meta">
                  <span>Rider: {ride.rider?.name || 'Unknown'} ({ride.rider?.phoneMasked || '—'})</span>
                  <span>
                    Driver: {ride.driver ? `${ride.driver.name} (${ride.driver.phoneMasked})` : 'Unassigned'}
                  </span>
                  <strong>{formatInr(ride.finalFare ?? ride.estimatedFare)}</strong>
                  <span>{ride.distanceKm} km</span>
                </div>

                <div className="action-row">
                  <button
                    type="button"
                    className="secondary-button small"
                    onClick={() => handleToggleDetails(ride.id)}
                    disabled={loadingDetailId === ride.id}
                  >
                    {loadingDetailId === ride.id
                      ? 'Loading...'
                      : isExpanded
                        ? 'Hide Lifecycle Details'
                        : 'View Lifecycle & Fare Details'}
                  </button>
                </div>

                {isExpanded && selectedRide && (
                  <div className="status-box">
                    <strong>Ride Lifecycle &amp; Pricing Audit</strong>
                    <dl className="status-details">
                      <div>
                        <dt>Estimated / Final Fare</dt>
                        <dd>
                          {formatInr(selectedRide.estimatedFare)} /{' '}
                          {selectedRide.finalFare !== null ? formatInr(selectedRide.finalFare) : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt>Vehicle Assigned</dt>
                        <dd>
                          {selectedRide.vehicle
                            ? `${selectedRide.vehicle.make} ${selectedRide.vehicle.model} (${selectedRide.vehicle.plateNumber})`
                            : 'None'}
                        </dd>
                      </div>
                      <div>
                        <dt>Requested</dt>
                        <dd>{new Date(selectedRide.timestamps.createdAt).toLocaleString()}</dd>
                      </div>
                      <div>
                        <dt>Accepted / Arrived</dt>
                        <dd>
                          {selectedRide.timestamps.acceptedAt
                            ? new Date(selectedRide.timestamps.acceptedAt).toLocaleString()
                            : '—'}{' '}
                          /{' '}
                          {selectedRide.timestamps.arrivedAt
                            ? new Date(selectedRide.timestamps.arrivedAt).toLocaleString()
                            : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt>Started / Completed</dt>
                        <dd>
                          {selectedRide.timestamps.startedAt
                            ? new Date(selectedRide.timestamps.startedAt).toLocaleString()
                            : '—'}{' '}
                          /{' '}
                          {selectedRide.timestamps.completedAt
                            ? new Date(selectedRide.timestamps.completedAt).toLocaleString()
                            : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt>Cancellation Info</dt>
                        <dd>
                          {selectedRide.timestamps.cancelledAt
                            ? `${selectedRide.cancelledBy || 'unknown'}: ${selectedRide.cancellationReason || 'No reason'}`
                            : '—'}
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
