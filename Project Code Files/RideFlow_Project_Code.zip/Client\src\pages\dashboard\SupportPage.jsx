import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import {
  createSupportTicket,
  getMySupportTicketDetails,
  getMySupportTickets,
  replyToSupportTicket,
} from '../../services/supportService';
import { getDashboardPathForRole } from '../../utils/constants';

export function SupportPage() {
  const { user } = useAuth();

  const [form, setForm] = useState({
    category: 'ride_issue',
    priority: 'medium',
    subject: '',
    description: '',
    relatedType: 'none',
    relatedId: '',
  });
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [createSuccess, setCreateSuccess] = useState('');

  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [listState, setListState] = useState({
    loading: true,
    tickets: [],
    pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    error: '',
  });

  const [selectedTicket, setSelectedTicket] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [replyBody, setReplyBody] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState('');

  const loadTickets = useCallback(async (targetPage = page, targetStatus = statusFilter, signal) => {
    setListState((prev) => ({ ...prev, loading: true, error: '' }));
    try {
      const res = await getMySupportTickets({
        page: targetPage,
        limit: 10,
        status: targetStatus,
        signal,
      });
      if (signal?.aborted) return;
      setListState({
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
      setListState((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Unable to load your support tickets.',
      }));
    }
  }, [page, statusFilter]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getMySupportTickets({ page, limit: 10, status: statusFilter, signal: controller.signal })
      .then((res) => {
        if (!active) return;
        setListState({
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
        setListState((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Unable to load your support tickets.',
        }));
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [page, statusFilter]);

  const handleOpenDetail = async (ticketId) => {
    setDetailLoading(true);
    setReplyError('');
    try {
      const res = await getMySupportTicketDetails(ticketId);
      setSelectedTicket(res?.data?.ticket || null);
    } catch (err) {
      setReplyError(err.message || 'Unable to load ticket conversation.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setCreateError('');
    setCreateSuccess('');

    if (form.subject.trim().length < 4) {
      setCreateError('Subject must be at least 4 characters.');
      return;
    }
    if (form.description.trim().length < 10) {
      setCreateError('Please describe your issue in at least 10 characters.');
      return;
    }
    if (form.relatedType !== 'none' && !form.relatedId.trim()) {
      setCreateError('Please enter the referenced ID or change Related Resource to None.');
      return;
    }

    setCreating(true);
    try {
      const payload = {
        category: form.category,
        priority: form.priority,
        subject: form.subject.trim(),
        description: form.description.trim(),
        relatedType: form.relatedType,
        ...(form.relatedType !== 'none' && { relatedId: form.relatedId.trim() }),
      };
      const res = await createSupportTicket(payload);
      const created = res?.data?.ticket;
      setCreateSuccess(`Ticket ${created?.ticketCode || ''} created successfully.`);
      setForm({
        category: 'ride_issue',
        priority: 'medium',
        subject: '',
        description: '',
        relatedType: 'none',
        relatedId: '',
      });
      if (created) setSelectedTicket(created);
      await loadTickets(1, statusFilter);
    } catch (err) {
      setCreateError(err.message || 'Could not create support ticket.');
    } finally {
      setCreating(false);
    }
  };

  const handleReplySubmit = async (e) => {
    e.preventDefault();
    if (!selectedTicket || !replyBody.trim()) return;
    setReplyBusy(true);
    setReplyError('');

    try {
      const res = await replyToSupportTicket(selectedTicket.id, replyBody.trim());
      setSelectedTicket(res?.data?.ticket || selectedTicket);
      setReplyBody('');
      await loadTickets(page, statusFilter);
    } catch (err) {
      setReplyError(err.message || 'Could not send reply.');
    } finally {
      setReplyBusy(false);
    }
  };

  return (
    <main className="dashboard-page">
      <div className="dashboard-container">
        <section className="panel">
          <div className="health-header">
            <div>
              <span className="eyebrow">Support</span>
              <h1>Help Center</h1>
              <p className="muted-text">Submit or follow up on support tickets.</p>
            </div>
            <Link to={getDashboardPathForRole(user?.role)} className="secondary-button small">
              Back to Dashboard
            </Link>
          </div>
        </section>

        <div className="dashboard-grid">
          <section className="panel" aria-labelledby="create-ticket-heading">
            <span className="eyebrow">New Request</span>
            <h2 id="create-ticket-heading">Open a Support Ticket</h2>

            {createError && (
              <div className="alert alert-error" role="alert">
                {createError}
              </div>
            )}
            {createSuccess && (
              <div className="alert alert-success" role="status">
                {createSuccess}
              </div>
            )}

            <form className="auth-form" onSubmit={handleCreateSubmit} noValidate>
              <div className="coord-grid">
                <div className="field">
                  <label htmlFor="ticket-category">Category</label>
                  <select
                    id="ticket-category"
                    value={form.category}
                    onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                    disabled={creating}
                  >
                    <option value="ride_issue">Ride Issue</option>
                    <option value="bus_booking_issue">Bus Booking Issue</option>
                    <option value="payment_issue">Payment / Fare Issue</option>
                    <option value="account_issue">Account Issue</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="ticket-priority">Priority</label>
                  <select
                    id="ticket-priority"
                    value={form.priority}
                    onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
                    disabled={creating}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>

              <div className="coord-grid">
                <div className="field">
                  <label htmlFor="ticket-related-type">Related Resource (Optional)</label>
                  <select
                    id="ticket-related-type"
                    value={form.relatedType}
                    onChange={(e) => setForm((p) => ({ ...p, relatedType: e.target.value }))}
                    disabled={creating}
                  >
                    <option value="none">None</option>
                    <option value="ride">Local Ride</option>
                    <option value="bus_booking">Bus Booking</option>
                    <option value="payment">Payment Record</option>
                  </select>
                </div>

                {form.relatedType !== 'none' && (
                  <div className="field">
                    <label htmlFor="ticket-related-id">Resource ID</label>
                    <input
                      id="ticket-related-id"
                      type="text"
                      placeholder="Paste Ride / Booking / Payment ID"
                      value={form.relatedId}
                      onChange={(e) => setForm((p) => ({ ...p, relatedId: e.target.value }))}
                      disabled={creating}
                    />
                  </div>
                )}
              </div>

              <div className="field">
                <label htmlFor="ticket-subject">Subject</label>
                <input
                  id="ticket-subject"
                  type="text"
                  maxLength={120}
                  placeholder="Brief summary of the issue"
                  value={form.subject}
                  onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                  disabled={creating}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="ticket-description">Description</label>
                <textarea
                  id="ticket-description"
                  rows={4}
                  maxLength={1500}
                  placeholder="Describe what happened with relevant dates or details..."
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  disabled={creating}
                  required
                />
              </div>

              <button type="submit" className="primary-button" disabled={creating}>
                {creating ? 'Submitting Ticket...' : 'Submit Ticket'}
              </button>
            </form>
          </section>

          <section className="panel" aria-labelledby="my-tickets-heading">
            <div className="health-header">
              <div>
                <span className="eyebrow">Ticket History</span>
                <h2 id="my-tickets-heading">My Support Tickets</h2>
              </div>
              <div className="action-row">
                <select
                  aria-label="Filter tickets by status"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All Statuses</option>
                  <option value="open">Open</option>
                  <option value="in_progress">In Progress</option>
                  <option value="resolved">Resolved</option>
                  <option value="closed">Closed</option>
                </select>
                <button
                  type="button"
                  className="secondary-button small"
                  onClick={() => loadTickets(page, statusFilter)}
                  disabled={listState.loading}
                >
                  Refresh
                </button>
              </div>
            </div>

            {listState.loading && <p className="muted-text">Loading support tickets...</p>}
            {!listState.loading && listState.error && (
              <div className="alert alert-error">{listState.error}</div>
            )}

            {!listState.loading && !listState.error && listState.tickets.length === 0 && (
              <div className="status-box">
                <strong>No support tickets found</strong>
                <p className="muted-text">
                  Use the form on the left if you need help with a ride, bus booking, or payment.
                </p>
              </div>
            )}

            {!listState.loading && listState.tickets.length > 0 && (
              <ul className="ride-list">
                {listState.tickets.map((t) => (
                  <li key={t.id} className="ride-item">
                    <div className="ride-item-top">
                      <strong>
                        <code>{t.ticketCode}</code> • {t.subject}
                      </strong>
                      <span className={`status-pill status-${t.status}`}>{t.status}</span>
                    </div>
                    <div className="ride-meta">
                      <span>{t.category.replace(/_/g, ' ')}</span>
                      <span>Priority: {t.priority}</span>
                      <span>Replies: {t.messageCount}</span>
                      <span>{new Date(t.createdAt).toLocaleString()}</span>
                    </div>
                    <div className="action-row">
                      <button
                        type="button"
                        className="secondary-button small"
                        onClick={() => handleOpenDetail(t.id)}
                      >
                        View Conversation
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {listState.pagination.totalPages > 1 && (
              <div className="pagination-row">
                <button
                  type="button"
                  className="secondary-button small"
                  disabled={page <= 1 || listState.loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <span className="muted-text">
                  Page {listState.pagination.page} of {listState.pagination.totalPages}
                </span>
                <button
                  type="button"
                  className="secondary-button small"
                  disabled={page >= listState.pagination.totalPages || listState.loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </section>
        </div>

        {detailLoading && (
          <section className="panel">
            <p className="muted-text">Loading ticket thread...</p>
          </section>
        )}

        {!detailLoading && selectedTicket && (
          <section className="panel" aria-label="Ticket Details">
            <div className="health-header">
              <div>
                <span className="eyebrow">{selectedTicket.ticketCode}</span>
                <h2>{selectedTicket.subject}</h2>
              </div>
              <div className="action-row">
                <span className={`status-pill status-${selectedTicket.status}`}>
                  {selectedTicket.status}
                </span>
                <button
                  type="button"
                  className="secondary-button small"
                  onClick={() => setSelectedTicket(null)}
                >
                  Close
                </button>
              </div>
            </div>

            <div className="status-box">
              <strong>Original Description</strong>
              <p className="ride-route">{selectedTicket.description}</p>
              {selectedTicket.resolutionNote && (
                <p className="ride-route">
                  <strong>Resolution Note:</strong> {selectedTicket.resolutionNote}
                </p>
              )}
            </div>

            <h3>Conversation</h3>
            {(selectedTicket.messages || []).length === 0 ? (
              <p className="muted-text">No replies yet.</p>
            ) : (
              <ul className="ride-list">
                {selectedTicket.messages.map((m, idx) => (
                  <li key={m.id || `${m.createdAt}-${idx}`} className="ride-item">
                    <div className="ride-item-top">
                      <strong>{m.senderRole === 'admin' ? 'RideFlow Support' : 'You'}</strong>
                      <span className="muted-text">{new Date(m.createdAt).toLocaleString()}</span>
                    </div>
                    <p className="ride-route">{m.body}</p>
                  </li>
                ))}
              </ul>
            )}

            {replyError && (
              <div className="alert alert-error" role="alert">
                {replyError}
              </div>
            )}

            {selectedTicket.status === 'closed' ? (
              <div className="alert">This ticket is closed and can no longer receive replies.</div>
            ) : (
              <form className="auth-form" onSubmit={handleReplySubmit}>
                <div className="field">
                  <label htmlFor="customer-ticket-reply">Add Reply</label>
                  <textarea
                    id="customer-ticket-reply"
                    rows={3}
                    maxLength={1500}
                    placeholder="Write a follow-up message..."
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    disabled={replyBusy}
                    required
                  />
                </div>
                <button type="submit" className="primary-button small" disabled={replyBusy}>
                  {replyBusy ? 'Sending...' : 'Send Reply'}
                </button>
              </form>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
