import { useCallback, useEffect, useState } from 'react';
import {
  getAdminOperatorDetails,
  getBusOperatorApplications,
  updateAdminOperatorStatus,
  verifyBusOperatorApplication,
} from '../../services/adminService';

export function AdminOperatorsSection({ currentAdminId }) {
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('pending');
  const [activeFilter, setActiveFilter] = useState('');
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

  const loadOperators = useCallback(async (opts, signal) => {
    try {
      const res = await getBusOperatorApplications({ ...opts, limit: 10, signal });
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
        error: err.message || 'Failed to load bus operator applications.',
      }));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getBusOperatorApplications({
      status: statusFilter,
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
          error: err.message || 'Failed to load bus operator applications.',
        }));
      });

    return () => controller.abort();
  }, [statusFilter, activeFilter, appliedSearch, page]);

  const handleDecision = async (operatorId, decision) => {
    setFeedbackError('');
    setFeedbackSuccess('');

    const reason = (rejectionReasons[operatorId] || '').trim();
    if (decision === 'rejected' && reason.length < 3) {
      setFeedbackError('Please enter a rejection reason (at least 3 characters).');
      return;
    }

    setBusyId(operatorId);
    try {
      const res = await verifyBusOperatorApplication(operatorId, {
        status: decision,
        ...(decision === 'rejected' && { rejectionReason: reason }),
      });
      setFeedbackSuccess(res?.message || `Bus operator application ${decision}.`);
      await loadOperators({
        status: statusFilter,
        isActive: activeFilter,
        search: appliedSearch,
        page,
      });
    } catch (err) {
      setFeedbackError(err.message || 'Failed to update bus operator verification status.');
    } finally {
      setBusyId('');
    }
  };

  const handleToggleAccount = async (item) => {
    const nextActive = !item.isActive;
    if (
      !nextActive &&
      !window.confirm(
        `Deactivate bus operator "${item.companyName}"? Their schedules and bookings stay preserved, but operational access is suspended.`
      )
    ) {
      return;
    }

    setBusyId(item.id);
    setFeedbackError('');
    setFeedbackSuccess('');

    try {
      const res = await updateAdminOperatorStatus(item.id, nextActive);
      setFeedbackSuccess(res?.message || 'Bus operator status updated.');
      await loadOperators({
        status: statusFilter,
        isActive: activeFilter,
        search: appliedSearch,
        page,
      });
    } catch (err) {
      setFeedbackError(err.message || 'Failed to update operator account status.');
    } finally {
      setBusyId('');
    }
  };

  const handleViewDetails = async (operatorId) => {
    if (selectedDetail?.operator?.id === operatorId) {
      setSelectedDetail(null);
      return;
    }
    setLoadingDetailId(operatorId);
    setFeedbackError('');
    try {
      const res = await getAdminOperatorDetails(operatorId);
      setSelectedDetail(res?.data || null);
    } catch (err) {
      setFeedbackError(err.message || 'Failed to load operator operations summary.');
    } finally {
      setLoadingDetailId('');
    }
  };

  return (
    <section className="panel">
      <div className="health-header">
        <div>
          <span className="eyebrow">Bus Operator Verification &amp; Oversight</span>
          <h2>Bus Operators ({state.pagination.total})</h2>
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
              loadOperators({
                status: statusFilter,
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
          <label htmlFor="op-search">Search Company or Applicant</label>
          <input
            id="op-search"
            type="text"
            placeholder="Search company, name, or email..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="op-active">Operator Account Status</label>
          <select
            id="op-active"
            value={activeFilter}
            onChange={(e) => {
              setState((prev) => ({ ...prev, loading: true }));
              setPage(1);
              setActiveFilter(e.target.value);
            }}
          >
            <option value="">All Statuses</option>
            <option value="true">Active</option>
            <option value="false">Inactive</option>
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

      {state.loading && <p className="muted-text">Loading bus operators...</p>}

      {!state.loading && state.applications.length === 0 && (
        <div className="status-box">
          <strong>No bus operators found</strong>
          <p className="muted-text">No bus operator applications or accounts match this filter.</p>
        </div>
      )}

      {!state.loading && state.applications.length > 0 && (
        <ul className="ride-list">
          {state.applications.map((appItem) => {
            const isOwn = String(appItem.applicant?.id) === String(currentAdminId);
            const isExpanded = selectedDetail?.operator?.id === appItem.id;

            return (
              <li key={appItem.id} className="ride-item">
                <div className="ride-item-top">
                  <strong>
                    {appItem.companyName} — {appItem.applicant?.name || 'Applicant'} (
                    {appItem.applicant?.email || 'No email'})
                  </strong>
                  <div className="action-row">
                    <span
                      className={`status-pill ${appItem.isActive ? 'status-verified' : 'status-cancelled'}`}
                    >
                      {appItem.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                    <span className={`status-pill status-${appItem.verificationStatus}`}>
                      {appItem.verificationStatus}
                    </span>
                  </div>
                </div>
                <p className="muted-text">
                  Role: {appItem.applicant?.role || 'unknown'} • Licence:{' '}
                  <code>{appItem.licenseNumberMasked}</code> • Submitted:{' '}
                  {new Date(appItem.createdAt).toLocaleDateString()}
                </p>
                <p className="ride-route">
                  Business Contact: {appItem.contactPhone} • {appItem.contactEmail} • Buses:{' '}
                  {appItem.counts?.buses ?? 0} • Routes: {appItem.counts?.routes ?? 0} • Schedules:{' '}
                  {appItem.counts?.schedules ?? 0}
                </p>

                {appItem.verificationStatus === 'rejected' && appItem.rejectionReason && (
                  <p className="muted-text">
                    <strong>Rejection Reason:</strong> {appItem.rejectionReason}
                  </p>
                )}

                {appItem.verificationStatus === 'pending' && isOwn && (
                  <p className="muted-text">
                    Own application — another administrator must review this request.
                  </p>
                )}

                {appItem.verificationStatus === 'pending' && !isOwn && (
                  <div className="auth-form">
                    <div className="field">
                      <label htmlFor={`op-reject-${appItem.id}`}>
                        Rejection Reason (required if rejecting)
                      </label>
                      <input
                        id={`op-reject-${appItem.id}`}
                        type="text"
                        placeholder="e.g. Invalid transport permit number"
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
                        Approve Operator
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
                        ? 'Hide Operations'
                        : 'View Buses, Routes & Schedules'}
                  </button>
                  {!isOwn && (
                    <button
                      type="button"
                      className="secondary-button small"
                      onClick={() => handleToggleAccount(appItem)}
                      disabled={busyId === appItem.id}
                    >
                      {appItem.isActive ? 'Deactivate Operator' : 'Activate Operator'}
                    </button>
                  )}
                </div>

                {isExpanded && selectedDetail && (
                  <div className="status-box">
                    <strong>Read-Only Operator Portfolio</strong>
                    <p className="muted-text">
                      Verified By:{' '}
                      {selectedDetail.operator?.verifiedByUser
                        ? `${selectedDetail.operator.verifiedByUser.name} (${selectedDetail.operator.verifiedByUser.email})`
                        : 'Pending'}
                    </p>
                    <p className="muted-text">
                      <strong>Buses ({selectedDetail.buses?.length || 0}):</strong>{' '}
                      {selectedDetail.buses?.length
                        ? selectedDetail.buses
                            .map((b) => `${b.busName} (${b.busNumber}, ${b.totalSeats}s)`)
                            .join(', ')
                        : 'None'}
                    </p>
                    <p className="muted-text">
                      <strong>Routes ({selectedDetail.routes?.length || 0}):</strong>{' '}
                      {selectedDetail.routes?.length
                        ? selectedDetail.routes
                            .map((rt) => `${rt.originCity} -> ${rt.destinationCity}`)
                            .join(', ')
                        : 'None'}
                    </p>
                    <p className="muted-text">
                      <strong>Schedules ({selectedDetail.schedules?.length || 0}):</strong>{' '}
                      {selectedDetail.schedules?.length
                        ? selectedDetail.schedules
                            .slice(0, 6)
                            .map(
                              (sc) =>
                                `${sc.route ? `${sc.route.originCity}->${sc.route.destinationCity}` : 'Trip'} [${sc.status}] (${new Date(sc.departureTime).toLocaleDateString()})`
                            )
                            .join(' • ')
                        : 'None'}
                    </p>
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
