import { useCallback, useEffect, useState } from 'react';
import {
  getAdminSupportTicketDetails,
  getAdminSupportTickets,
  replyAdminSupportTicket,
  updateAdminSupportTicketStatus,
} from '../../services/adminService';

export function AdminSupportSection() {
  const [filters, setFilters] = useState({
    status: '',
    category: '',
    priority: '',
    search: '',
  });
  const [page, setPage] = useState(1);

  const [state, setState] = useState({
    loading: true,
    tickets: [],
    pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    error: '',
  });

  const [selected, setSelected] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [isInternal, setIsInternal] = useState(false);
  const [nextStatus, setNextStatus] = useState('in_progress');
  const [resolutionNote, setResolutionNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  const loadTickets = useCallback(
    async (targetPage = page, currentFilters = filters, signal) => {
      setState((prev) => ({ ...prev, loading: true, error: '' }));
      try {
        const res = await getAdminSupportTickets({
          ...currentFilters,
          page: targetPage,
          limit: 10,
          signal,
        });
        if (signal?.aborted) return;
        setState({
          loading: false,
          tickets: res?.data?.tickets || [],
          pagination: res?.data?.pagination || {
            page: targetPage,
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
          error: err.message || 'Failed to load support tickets.',
        }));
      }
    },
    [page, filters]
  );

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getAdminSupportTickets({
      ...filters,
      page,
      limit: 10,
      signal: controller.signal,
    })
      .then((res) => {
        if (!active) return;
        setState({
          loading: false,
          tickets: res?.data?.tickets || [],
          pagination: res?.data?.pagination || {
            page,
            limit: 10,
            total: 0,
            totalPages: 1,
          },
          error: '',
        });
      })
      .catch((err) => {
        if (!active || err.name === 'AbortError') return;
        setState((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Failed to load support tickets.',
        }));
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [page, filters]);

  const handleInspect = async (ticketId) => {
    setDetailLoading(true);
    setActionError('');
    setActionMessage('');
    try {
      const res = await getAdminSupportTicketDetails(ticketId);
      const t = res?.data?.ticket || null;
      setSelected(t);
      if (t) {
        setNextStatus(t.status);
        setResolutionNote(t.resolutionNote || '');
      }
    } catch (err) {
      setActionError(err.message || 'Unable to load ticket details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleReplySubmit = async (e) => {
    e.preventDefault();
    if (!selected || !replyBody.trim()) return;
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      const res = await replyAdminSupportTicket(selected.id, {
        body: replyBody.trim(),
        isInternal,
      });
      const updated = res?.data?.ticket;
      if (updated) setSelected(updated);
      setReplyBody('');
      setIsInternal(false);
      setActionMessage(res?.message || 'Reply saved.');
      await loadTickets(page, filters);
    } catch (err) {
      setActionError(err.message || 'Failed to send reply.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusUpdate = async (e) => {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setActionError('');
    setActionMessage('');
    try {
      const res = await updateAdminSupportTicketStatus(selected.id, {
        status: nextStatus,
        resolutionNote: resolutionNote.trim() || undefined,
      });
      const updated = res?.data?.ticket;
      if (updated) setSelected(updated);
      setActionMessage(res?.message || 'Ticket status updated.');
      await loadTickets(page, filters);
    } catch (err) {
      setActionError(err.message || 'Failed to update ticket status.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel" aria-labelledby="admin-support-heading">
      <div className="health-header">
        <div>
          <span className="eyebrow">Support Queue</span>
          <h2 id="admin-support-heading">Customer Support &amp; Complaints</h2>
        </div>
        <button
          type="button"
          className="secondary-button small"
          onClick={() => loadTickets(page, filters)}
          disabled={state.loading}
        >
          Refresh
        </button>
      </div>

      <div className="coord-grid">
        <div className="field">
          <label htmlFor="admin-sup-search">Search</label>
          <input
            id="admin-sup-search"
            type="search"
            placeholder="Ticket code, subject, reporter..."
            value={filters.search}
            onChange={(e) => {
              setFilters((p) => ({ ...p, search: e.target.value }));
              setPage(1);
            }}
          />
        </div>
        <div className="field">
          <label htmlFor="admin-sup-status">Status</label>
          <select
            id="admin-sup-status"
            value={filters.status}
            onChange={(e) => {
              setFilters((p) => ({ ...p, status: e.target.value }));
              setPage(1);
            }}
          >
            <option value="">All</option>
            <option value="open">Open</option>
            <option value="in_progress">In Progress</option>
            <option value="resolved">Resolved</option>
            <option value="closed">Closed</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="admin-sup-category">Category</label>
          <select
            id="admin-sup-category"
            value={filters.category}
            onChange={(e) => {
              setFilters((p) => ({ ...p, category: e.target.value }));
              setPage(1);
            }}
          >
            <option value="">All</option>
            <option value="ride_issue">Ride Issue</option>
            <option value="bus_booking_issue">Bus Booking</option>
            <option value="payment_issue">Payment</option>
            <option value="account_issue">Account</option>
            <option value="other">Other</option>
          </select>
        </div>
        <div className="field">
          <label htmlFor="admin-sup-priority">Priority</label>
          <select
            id="admin-sup-priority"
            value={filters.priority}
            onChange={(e) => {
              setFilters((p) => ({ ...p, priority: e.target.value }));
              setPage(1);
            }}
          >
            <option value="">All</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>
      </div>

      {state.loading && <p className="muted-text">Loading support queue...</p>}
      {!state.loading && state.error && <div className="alert alert-error">{state.error}</div>}

      {!state.loading && !state.error && state.tickets.length === 0 && (
        <div className="status-box">
          <strong>No matching support tickets</strong>
          <p className="muted-text">Adjust filters or wait for user submissions.</p>
        </div>
      )}

      {!state.loading && state.tickets.length > 0 && (
        <ul className="ride-list">
          {state.tickets.map((t) => (
            <li key={t.id} className="ride-item">
              <div className="ride-item-top">
                <strong>
                  <code>{t.ticketCode}</code> • {t.subject}
                </strong>
                <span className={`status-pill status-${t.status}`}>{t.status}</span>
              </div>
              <p className="ride-route">
                <strong>Reporter:</strong> {t.reporter?.name || 'User'} ({t.reporterRole}) •{' '}
                {t.reporter?.phoneMasked || '—'}
              </p>
              <div className="ride-meta">
                <span>{t.category.replace(/_/g, ' ')}</span>
                <span>Priority: {t.priority}</span>
                <span>Public replies: {t.messageCount}</span>
                <span>Internal notes: {t.internalNoteCount}</span>
              </div>
              <div className="action-row">
                <button
                  type="button"
                  className="secondary-button small"
                  onClick={() => handleInspect(t.id)}
                >
                  Inspect &amp; Resolve
                </button>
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

      {detailLoading && <p className="muted-text">Loading ticket details...</p>}

      {!detailLoading && selected && (
        <div className="profile-card">
          <div className="health-header">
            <div>
              <span className="eyebrow">{selected.ticketCode}</span>
              <h3>{selected.subject}</h3>
            </div>
            <button
              type="button"
              className="secondary-button small"
              onClick={() => setSelected(null)}
            >
              Close Detail
            </button>
          </div>

          {actionError && <div className="alert alert-error">{actionError}</div>}
          {actionMessage && <div className="alert alert-success">{actionMessage}</div>}

          <p className="ride-route">{selected.description}</p>
          {selected.relatedType !== 'none' && (
            <p className="muted-text">
              Referenced {selected.relatedType}: <code>{selected.relatedId}</code>
            </p>
          )}

          <h4>Messages</h4>
          {(selected.messages || []).length === 0 ? (
            <p className="muted-text">No public messages yet.</p>
          ) : (
            <ul className="ride-list">
              {selected.messages.map((m, idx) => (
                <li key={m.id || `${m.createdAt}-${idx}`} className="ride-item">
                  <div className="ride-item-top">
                    <strong>{m.senderRole}</strong>
                    <span className="muted-text">{new Date(m.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="ride-route">{m.body}</p>
                </li>
              ))}
            </ul>
          )}

          {(selected.internalNotes || []).length > 0 && (
            <div className="status-box">
              <strong>Internal Admin-Only Notes</strong>
              {selected.internalNotes.map((n, idx) => (
                <p key={n.id || `${n.createdAt}-${idx}`} className="muted-text">
                  [{new Date(n.createdAt).toLocaleString()}] {n.note}
                </p>
              ))}
            </div>
          )}

          <form className="auth-form" onSubmit={handleReplySubmit}>
            <div className="field">
              <label htmlFor="admin-ticket-reply">Reply or Internal Note</label>
              <textarea
                id="admin-ticket-reply"
                rows={2}
                maxLength={1500}
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                disabled={busy}
                required
              />
            </div>
            <label className="checkbox-inline" htmlFor="admin-note-internal">
              <input
                id="admin-note-internal"
                type="checkbox"
                checked={isInternal}
                onChange={(e) => setIsInternal(e.target.checked)}
                disabled={busy}
              />
              Save as internal admin-only note (hidden from user)
            </label>
            <button type="submit" className="secondary-button small" disabled={busy}>
              {busy ? 'Saving...' : isInternal ? 'Add Internal Note' : 'Send Customer Reply'}
            </button>
          </form>

          <form className="auth-form" onSubmit={handleStatusUpdate}>
            <div className="coord-grid">
              <div className="field">
                <label htmlFor="admin-next-status">Update Ticket Status</label>
                <select
                  id="admin-next-status"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value)}
                  disabled={busy}
                >
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="admin-res-note">Resolution / Status Note</label>
                <input
                  id="admin-res-note"
                  type="text"
                  maxLength={500}
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  disabled={busy}
                />
              </div>
            </div>
            <button type="submit" className="primary-button small" disabled={busy}>
              {busy ? 'Updating...' : 'Update Status'}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
