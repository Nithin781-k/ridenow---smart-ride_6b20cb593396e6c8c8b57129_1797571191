import { useCallback, useEffect, useState } from 'react';
import { getAdminFleet } from '../../services/adminService';

export function AdminFleetSection() {
  const [assetType, setAssetType] = useState('all');
  const [activeFilter, setActiveFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [state, setState] = useState({
    loading: true,
    items: [],
    summary: { totalVehicles: 0, activeVehicles: 0, totalBuses: 0, activeBuses: 0 },
    pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    error: '',
  });

  const loadFleet = useCallback(async (opts, signal) => {
    try {
      const res = await getAdminFleet({ ...opts, limit: 10, signal });
      if (signal?.aborted) return;
      setState({
        loading: false,
        items: res?.data?.items || [],
        summary: res?.data?.summary || {
          totalVehicles: 0,
          activeVehicles: 0,
          totalBuses: 0,
          activeBuses: 0,
        },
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
        error: err.message || 'Failed to load fleet registry.',
      }));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getAdminFleet({
      assetType,
      isActive: activeFilter,
      search: appliedSearch,
      page,
      limit: 10,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setState({
          loading: false,
          items: res?.data?.items || [],
          summary: res?.data?.summary || {
            totalVehicles: 0,
            activeVehicles: 0,
            totalBuses: 0,
            activeBuses: 0,
          },
          pagination: res?.data?.pagination || { page, limit: 10, total: 0, totalPages: 1 },
          error: '',
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Failed to load fleet registry.',
        }));
      });

    return () => controller.abort();
  }, [assetType, activeFilter, appliedSearch, page]);

  return (
    <div className="dashboard-container">
      <section className="stats-grid">
        <div className="metric-card">
          <span className="eyebrow">Ride Vehicles</span>
          <strong className="metric-value">{state.summary.totalVehicles}</strong>
          <span className="muted-text">{state.summary.activeVehicles} active</span>
        </div>
        <div className="metric-card">
          <span className="eyebrow">Active Vehicles</span>
          <strong className="metric-value">{state.summary.activeVehicles}</strong>
          <span className="muted-text">Bikes, autos &amp; cabs</span>
        </div>
        <div className="metric-card">
          <span className="eyebrow">Registered Buses</span>
          <strong className="metric-value">{state.summary.totalBuses}</strong>
          <span className="muted-text">{state.summary.activeBuses} active</span>
        </div>
        <div className="metric-card">
          <span className="eyebrow">Active Buses</span>
          <strong className="metric-value">{state.summary.activeBuses}</strong>
          <span className="muted-text">Operator coaches</span>
        </div>
      </section>

      <section className="panel">
        <div className="health-header">
          <div>
            <span className="eyebrow">Read-Only Asset Oversight</span>
            <h2>Platform Fleet ({state.pagination.total})</h2>
          </div>
          <div className="action-row">
            <div className="preset-row">
              {[
                { key: 'all', label: 'ALL' },
                { key: 'vehicles', label: 'RIDE VEHICLES' },
                { key: 'buses', label: 'BUSES' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  className={
                    assetType === tab.key ? 'primary-button small' : 'secondary-button small'
                  }
                  onClick={() => {
                    setState((prev) => ({ ...prev, loading: true }));
                    setPage(1);
                    setAssetType(tab.key);
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="secondary-button small"
              onClick={() => {
                setState((prev) => ({ ...prev, loading: true }));
                loadFleet({
                  assetType,
                  isActive: activeFilter,
                  search: appliedSearch,
                  page,
                });
              }}
              disabled={state.loading}
            >
              Refresh
            </button>
          </div>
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
            <label htmlFor="flt-search">Search Plate, Bus Number, or Model</label>
            <input
              id="flt-search"
              type="text"
              placeholder="e.g. KA01 or Volvo..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="flt-active">Asset Status</label>
            <select
              id="flt-active"
              value={activeFilter}
              onChange={(e) => {
                setState((prev) => ({ ...prev, loading: true }));
                setPage(1);
                setActiveFilter(e.target.value);
              }}
            >
              <option value="">All</option>
              <option value="true">Active Only</option>
              <option value="false">Inactive Only</option>
            </select>
          </div>
          <div />
          <button type="submit" className="primary-button">
            Filter
          </button>
        </form>

        {state.error && (
          <div className="alert alert-error" role="alert">
            {state.error}
          </div>
        )}

        {state.loading && <p className="muted-text">Loading fleet registry...</p>}

        {!state.loading && state.items.length === 0 && (
          <div className="status-box">
            <strong>No fleet assets found</strong>
            <p className="muted-text">No registered vehicles or buses match your current filter.</p>
          </div>
        )}

        {!state.loading && state.items.length > 0 && (
          <ul className="ride-list">
            {state.items.map((item) => (
              <li key={`${item.assetCategory}-${item.id}`} className="ride-item">
                <div className="ride-item-top">
                  <strong>
                    {item.displayName} (<code>{item.registrationNumber}</code>)
                  </strong>
                  <div className="action-row">
                    <span className="vehicle-pill">
                      {item.assetCategory.toUpperCase()} • {item.subType}
                    </span>
                    <span
                      className={`status-pill ${item.isActive ? 'status-verified' : 'status-cancelled'}`}
                    >
                      {item.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>
                </div>

                <div className="ride-meta">
                  <span>Capacity: {item.capacity} seats</span>
                  <span>
                    Owner ({item.owner?.ownerType === 'bus_operator' ? 'Operator' : 'Driver'}):{' '}
                    <strong>{item.owner?.name}</strong> ({item.owner?.contact})
                  </span>
                  <span>Owner Verification: {item.owner?.verificationStatus}</span>
                </div>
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
    </div>
  );
}
