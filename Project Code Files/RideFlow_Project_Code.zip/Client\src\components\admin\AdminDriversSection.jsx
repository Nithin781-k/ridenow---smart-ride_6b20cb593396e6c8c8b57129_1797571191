import { useCallback, useEffect, useState } from 'react';
import {
  getAdminDriverDetails,
  getDriverApplications,
  updateAdminDriverStatus,
  verifyDriverApplication,
} from '../../services/adminService';

export function AdminDriversSection({ currentAdminId }) {
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [availabilityFilter, setAvailabilityFilter] = useState('');
  const [page, setPage] = useState(1);

  const [state, setState] = useState({
    loading: true,
    applications: [],
    pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    error: '',
  });

  const [busyId, setBusyId] = useState('');
  const [rejectionReasons, setRejectionReasons] = useState({});
  const [feedbackError, setFeedbackError] = useState('');
  const [feedbackSuccess, setFeedbackSuccess] = useState('');

  const [selectedDetail, setSelectedDetail] = useState(null);
  const [loadingDetailId, setLoadingDetailId] = useState('');

  const loadDrivers = useCallback(async (opts, signal) => {
    try {
      const res = await getDriverApplications({ ...opts, limit: 10, signal });
      if (signal?.aborted) return;
      setState({
        loading: false,
        applications: res?.data?.applications || [],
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
        error: err.message || 'Failed to load driver applications.',
      }));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getDriverApplications({
      status: statusFilter,
      isAvailable: availabilityFilter,
      search: appliedSearch,
      page,
      limit: 10,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setState({
          loading: false,
          applications: res?.data?.applications || [],
          pagination: res?.data?.pagination || { page, limit: 10, total: 0, totalPages: 1 },
          error: '',
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setState((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Failed to load driver applications.',
        }));
      });

    return () => controller.abort();
  }, [statusFilter, availabilityFilter, appliedSearch, page]);

  const handleDecision = async (profileId, decision) => {
    setFeedbackError('');
    setFeedbackSuccess('');

    const reason = (rejectionReasons[profileId] || '').trim();
    if (decision === 'rejected' && reason.length < 3) {
      setFeedbackError('Please enter a rejection reason (at least 3 characters).');
      return;
    }

    setBusyId(profileId);
    try {
      const res = await verifyDriverApplication(profileId, {
        status: decision,
        ...(decision === 'rejected' && { rejectionReason: reason }),
      });
      setFeedbackSuccess(res?.message || `Driver application ${decision}.`);
      await loadDrivers({
        status: statusFilter,
        isAvailable: availabilityFilter,
        search: appliedSearch,
        page,
      });
    } catch (err) {
      setFeedbackError(err.message || 'Failed to update driver verification status.');
    } finally {
      setBusyId('');
    }
  };

  const handleToggleAccount = async (item) => {
    const nextActive = !item.applicant?.isActive;
    if (
      !nextActive &&
      !window.confirm(
        `Deactivate driver account for ${item.applicant?.name || 'driver'}? Availability will be turned off and active login prevented.`
      )
    ) {
      return;
    }

    setBusyId(item.id);
    setFeedbackError('');
    setFeedbackSuccess('');

    try {
      const res = await updateAdminDriverStatus(item.id, nextActive);
      setFeedbackSuccess(res?.message || 'Driver account status updated.');
      await loadDrivers({
        status: statusFilter,
        isAvailable: availabilityFilter,
        search: appliedSearch,
        page,
      });
    } catch (err) {
      setFeedbackError(err.message || 'Failed to update driver account status.');
    } finally {
      setBusyId('');
    }
  };

  const handleViewDetails = async (profileId) => {
    if (selectedDetail?.id === profileId) {
      setSelectedDetail(null);
      return;
    }
    setLoadingDetailId(profileId);
    setFeedbackError('');
    try {
      const res = await getAdminDriverDetails(profileId);
      setSelectedDetail(res?.data?.driver || null);
    } catch (err) {
      setFeedbackError(err.message || 'Failed to fetch driver details.');
    } finally {
      setLoadingDetailId('');
    }
  };

  return (
    <section className="panel">
      <div className="health-header">
        <div>
          <span className="eyebrow">Driver Verification &amp; Operations</span>
          <h2>Drivers ({state.pagination.total})</h2>
        </div>
        <div className="action-row">
          <div className="preset-row">
            {['pending', 'verified', 'rejected', ''].map((tab) => (
              <button
                key={tab || 'all'}
                type="button"
                className={statusFilter === tab ? 'primary-button small' : 'secondary-button small'}
                onClick={() => {
                  setState((prev) => ({ ...prev, loading: true }));
                  setPage(1);
                  setStatusFilter(tab);
                }}
              >
                {tab ? tab.toUpperCase() : 'ALL'}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="secondary-button small"
            onClick={() => {
              setState((prev) => ({ ...prev, loading: true }));
              loadDrivers({
                status: statusFilter,
                isAvailable: availabilityFilter,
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
          <label htmlFor="drv-search">Search Applicant Name / Email / Phone</label>
          <input
            id="drv-search"
            type="text"
            placeholder="Search drivers..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="drv-avail">Availability</label>
          <select
            id="drv-avail"
            value={availabilityFilter}
            onChange={(e) => {
              setState((prev) => ({ ...prev, loading: true }));
              setPage(1);
              setAvailabilityFilter(e.target.value);
            }}
          >
            <option value="">All Availability</option>
            <option value="true">Online / Available</option>
            <option value="false">Offline</option>
          </select>
        </div>
        <div />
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

      {state.loading && <p className="muted-text">Loading drivers...</p>}

      {!state.loading && state.applications.length === 0 && (
        <div className="status-box">
          <strong>No driver profiles found</strong>
          <p className="muted-text">No driver applications or profiles match this filter.</p>
        </div>
      )}

      {!state.loading && state.applications.length > 0 && (
        <ul className="ride-list">
          {state.applications.map((appItem) => {
            const isOwn = String(appItem.applicant?.id) === String(currentAdminId);
            const isExpanded = selectedDetail?.id === appItem.id;

            return (
              <li key={appItem.id} className="ride-item">
                <div className="ride-item-top">
                  <strong>
                    {appItem.applicant?.name || 'Applicant'} ({appItem.applicant?.email})
                  </strong>
                  <div className="action-row">
                    <span
                      className={`status-pill ${appItem.isAvailable ? 'status-verified' : 'status-pending'}`}
                    >
                      {appItem.isAvailable ? 'ONLINE' : 'OFFLINE'}
                    </span>
                    <span className={`status-pill status-${appItem.verificationStatus}`}>
                      {appItem.verificationStatus}
                    </span>
                  </div>
                </div>
                <p className="muted-text">
                  Role: {appItem.applicant?.role || 'unknown'} • Account:{' '}
                  {appItem.applicant?.isActive ? 'Active' : 'Suspended'} • Phone:{' '}
                  {appItem.applicant?.phone} • Licence: {appItem.licenseNumberMasked} • Expires:{' '}
                  {new Date(appItem.licenseExpiry).toLocaleDateString()}
                </p>
                {appItem.vehicles?.map((v) => (
                  <p key={v.id} className="ride-route">
                    Vehicle: {v.vehicleType.toUpperCase()} • {v.make} {v.model} ({v.color}) •{' '}
                    <code>{v.plateNumber}</code>
                  </p>
                ))}

                {appItem.verificationStatus === 'pending' && isOwn && (
                  <p className="muted-text">
                    Own application — another administrator must review this request.
                  </p>
                )}

                {appItem.verificationStatus === 'pending' && !isOwn && (
                  <div className="auth-form">
                    <div className="field">
                      <label htmlFor={`reject-${appItem.id}`}>
                        Rejection Reason (required if rejecting)
                      </label>
                      <input
                        id={`reject-${appItem.id}`}
                        type="text"
                        placeholder="e.g. Invalid licence details"
                        value={rejectionReasons[appItem.id] || ''}
                        onChange={(e) =>
                          setRejectionReasons((prev) => ({
                            ...prev,
                            [appItem.id]: e.target.value,
                          }))
                        }
                        disabled={busyId === appItem.id}
                      />
                    </div>
                    <div className="action-row">
                      <button
                        type="button"
                        className="primary-button small"
                        onClick={() => handleDecision(appItem.id, 'verified')}
                        disabled={busyId === appItem.id}
                      >
                        Approve Driver
                      </button>
                      <button
                        type="button"
                        className="secondary-button small"
                        onClick={() => handleDecision(appItem.id, 'rejected')}
                        disabled={busyId === appItem.id}
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                )}

                <div className="action-row">
                  <button
                    type="button"
                    className="secondary-button small"
                    onClick={() => handleViewDetails(appItem.id)}
                    disabled={loadingDetailId === appItem.id}
                  >
                    {loadingDetailId === appItem.id
                      ? 'Loading...'
                      : isExpanded
                        ? 'Hide Details'
                        : 'View Details'}
                  </button>
                  {!isOwn && appItem.applicant && (
                    <button
                      type="button"
                      className="secondary-button small"
                      onClick={() => handleToggleAccount(appItem)}
                      disabled={busyId === appItem.id}
                    >
                      {appItem.applicant.isActive ? 'Deactivate Driver' : 'Activate Driver'}
                    </button>
                  )}
                </div>

                {isExpanded && selectedDetail && (
                  <div className="status-box">
                    <strong>Driver Profile &amp; Audit Details</strong>
                    <dl className="status-details">
                      <div>
                        <dt>Completed Rides</dt>
                        <dd>{selectedDetail.totalCompletedRides ?? 0} (total assigned: {selectedDetail.rideCount ?? 0})</dd>
                      </div>
                      <div>
                        <dt>Verified By</dt>
                        <dd>
                          {selectedDetail.verifiedByUser
                            ? `${selectedDetail.verifiedByUser.name} (${selectedDetail.verifiedByUser.email})`
                            : 'Not reviewed yet'}
                        </dd>
                      </div>
                      <div>
                        <dt>Verified At</dt>
                        <dd>
                          {selectedDetail.verifiedAt
                            ? new Date(selectedDetail.verifiedAt).toLocaleString()
                            : '—'}
                        </dd>
                      </div>
                      <div>
                        <dt>Rejection Reason</dt>
                        <dd>{selectedDetail.rejectionReason || '—'}</dd>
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
