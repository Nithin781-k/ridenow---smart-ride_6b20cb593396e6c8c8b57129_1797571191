import { useCallback, useEffect, useState } from 'react';
import {
  getAdminUserDetails,
  getAdminUsers,
  updateAdminUserStatus,
} from '../../services/adminService';
import { ROLE_LABELS, ROLES } from '../../utils/constants';

export function AdminUsersSection({ currentAdminId }) {
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [page, setPage] = useState(1);

  const [state, setState] = useState({
    loading: true,
    users: [],
    pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    error: '',
  });
  const [busyId, setBusyId] = useState('');
  const [feedbackError, setFeedbackError] = useState('');
  const [feedbackSuccess, setFeedbackSuccess] = useState('');

  const [selectedDetails, setSelectedDetails] = useState(null);
  const [loadingDetailsId, setLoadingDetailsId] = useState('');

  const loadUsers = useCallback(async (opts, signal) => {
    try {
      const res = await getAdminUsers({ ...opts, limit: 10, signal });
      if (signal?.aborted) return;
      setState({
        loading: false,
        users: res?.data?.users || [],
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
        error: err.message || 'Failed to load platform users.',
      }));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getAdminUsers({
      search: appliedSearch,
      role: roleFilter,
      isActive: activeFilter,
      page,
      limit: 10,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setState({
          loading: false,
          users: res?.data?.users || [],
          pagination: res?.data?.pagination || { page, limit: 10, total: 0, totalPages: 1 },
          error: '',
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Failed to load platform users.',
        }));
      });

    return () => controller.abort();
  }, [appliedSearch, roleFilter, activeFilter, page]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setState((prev) => ({ ...prev, loading: true }));
    setPage(1);
    setAppliedSearch(searchInput.trim());
  };

  const handleViewDetails = async (userId) => {
    if (selectedDetails?.user?.id === userId) {
      setSelectedDetails(null);
      return;
    }
    setLoadingDetailsId(userId);
    setFeedbackError('');
    try {
      const res = await getAdminUserDetails(userId);
      setSelectedDetails(res?.data || null);
    } catch (err) {
      setFeedbackError(err.message || 'Failed to load user details.');
    } finally {
      setLoadingDetailsId('');
    }
  };

  const handleToggleStatus = async (targetUser) => {
    const nextActive = !targetUser.isActive;
    const actionWord = nextActive ? 'activate' : 'deactivate';
    if (
      !nextActive &&
      !window.confirm(
        `Are you sure you want to deactivate ${targetUser.name} (${targetUser.email})? Existing rides and bookings will be preserved, but they will be signed out of access.`
      )
    ) {
      return;
    }

    setBusyId(targetUser.id);
    setFeedbackError('');
    setFeedbackSuccess('');

    try {
      const res = await updateAdminUserStatus(targetUser.id, nextActive);
      setFeedbackSuccess(res?.message || `User ${actionWord}d.`);
      await loadUsers({
        search: appliedSearch,
        role: roleFilter,
        isActive: activeFilter,
        page,
      });
      if (selectedDetails?.user?.id === targetUser.id) {
        const detailRes = await getAdminUserDetails(targetUser.id);
        setSelectedDetails(detailRes?.data || null);
      }
    } catch (err) {
      setFeedbackError(err.message || `Could not ${actionWord} user account.`);
    } finally {
      setBusyId('');
    }
  };

  return (
    <section className="panel">
      <div className="health-header">
        <div>
          <span className="eyebrow">Directory &amp; Account Controls</span>
          <h2>User Management ({state.pagination.total})</h2>
        </div>
        <button
          type="button"
          className="secondary-button small"
          onClick={() => {
            setState((prev) => ({ ...prev, loading: true }));
            loadUsers({ search: appliedSearch, role: roleFilter, isActive: activeFilter, page });
          }}
          disabled={state.loading}
        >
          Refresh
        </button>
      </div>

      <form className="search-bar-grid" onSubmit={handleSearchSubmit}>
        <div className="field">
          <label htmlFor="usr-search">Search Name, Email, or Phone</label>
          <input
            id="usr-search"
            type="text"
            placeholder="Search user..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="usr-role">Role</label>
          <select
            id="usr-role"
            value={roleFilter}
            onChange={(e) => {
              setState((prev) => ({ ...prev, loading: true }));
              setPage(1);
              setRoleFilter(e.target.value);
            }}
          >
            <option value="">All Roles</option>
            {Object.values(ROLES).map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r] || r}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="usr-active">Account Status</label>
          <select
            id="usr-active"
            value={activeFilter}
            onChange={(e) => {
              setState((prev) => ({ ...prev, loading: true }));
              setPage(1);
              setActiveFilter(e.target.value);
            }}
          >
            <option value="">All Statuses</option>
            <option value="true">Active</option>
            <option value="false">Deactivated</option>
          </select>
        </div>
        <button type="submit" className="primary-button">
          Filter
        </button>
      </form>

      {feedbackError && (
        <div className="alert alert-error" role="alert">
          {feedbackError}
        </div>
      )}
      {feedbackSuccess && (
        <div className="alert alert-success" role="status">
          {feedbackSuccess}
        </div>
      )}
      {state.error && (
        <div className="alert alert-error" role="alert">
          {state.error}
        </div>
      )}

      {state.loading && <p className="muted-text">Loading users...</p>}

      {!state.loading && state.users.length === 0 && (
        <div className="status-box">
          <strong>No matching users found</strong>
          <p className="muted-text">Adjust search keywords or filters to view accounts.</p>
        </div>
      )}

      {!state.loading && state.users.length > 0 && (
        <ul className="ride-list">
          {state.users.map((u) => {
            const isSelf = String(u.id) === String(currentAdminId);
            const isExpanded = selectedDetails?.user?.id === u.id;

            return (
              <li key={u.id} className="ride-item">
                <div className="ride-item-top">
                  <strong>
                    {u.name} ({u.email})
                  </strong>
                  <div className="action-row">
                    <span className="vehicle-pill">{ROLE_LABELS[u.role] || u.role}</span>
                    <span
                      className={`status-pill ${u.isActive ? 'status-verified' : 'status-cancelled'}`}
                    >
                      {u.isActive ? 'ACTIVE' : 'DEACTIVATED'}
                    </span>
                  </div>
                </div>
                <div className="ride-meta">
                  <span>Phone: {u.phone}</span>
                  <span>Joined: {new Date(u.createdAt).toLocaleDateString()}</span>
                  {isSelf && <strong>(Your Admin Account)</strong>}
                </div>

                <div className="action-row">
                  <button
                    type="button"
                    className="secondary-button small"
                    onClick={() => handleViewDetails(u.id)}
                    disabled={loadingDetailsId === u.id}
                  >
                    {loadingDetailsId === u.id
                      ? 'Loading...'
                      : isExpanded
                        ? 'Hide Details'
                        : 'View Details'}
                  </button>
                  {!isSelf && (
                    <button
                      type="button"
                      className="secondary-button small"
                      onClick={() => handleToggleStatus(u)}
                      disabled={busyId === u.id}
                    >
                      {busyId === u.id
                        ? 'Updating...'
                        : u.isActive
                          ? 'Deactivate Account'
                          : 'Activate Account'}
                    </button>
                  )}
                </div>

                {isExpanded && selectedDetails && (
                  <div className="status-box">
                    <strong>User Activity &amp; Linked Profiles</strong>
                    <dl className="status-details">
                      <div>
                        <dt>Local Rides Requested</dt>
                        <dd>{selectedDetails.activity?.riderRideCount ?? 0}</dd>
                      </div>
                      <div>
                        <dt>Bus Bookings Placed</dt>
                        <dd>{selectedDetails.activity?.busBookingCount ?? 0}</dd>
                      </div>
                      <div>
                        <dt>Driver Profile</dt>
                        <dd>
                          {selectedDetails.driverProfile
                            ? `${selectedDetails.driverProfile.verificationStatus} (${selectedDetails.driverProfile.licenseNumberMasked})`
                            : 'None'}
                        </dd>
                      </div>
                      <div>
                        <dt>Bus Operator Profile</dt>
                        <dd>
                          {selectedDetails.busOperator
                            ? `${selectedDetails.busOperator.companyName} (${selectedDetails.busOperator.verificationStatus})`
                            : 'None'}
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
