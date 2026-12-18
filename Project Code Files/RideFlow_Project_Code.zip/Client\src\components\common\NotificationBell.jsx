import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getMyNotifications,
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../services/notificationService';

function isSafeInternalPath(path) {
  return typeof path === 'string' && path.startsWith('/') && !path.startsWith('//');
}

export function NotificationBell() {
  const navigate = useNavigate();

  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notifications, setNotifications] = useState([]);

  const fetchList = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const res = await getMyNotifications({ page: 1, limit: 15, signal });
      if (signal?.aborted) return;
      setNotifications(res?.data?.notifications || []);
      setUnreadCount(res?.data?.unreadCount ?? 0);
    } catch (err) {
      if (err.name === 'AbortError' || signal?.aborted) return;
      setError(err.message || 'Could not load notifications.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    const pollUnread = () => {
      getUnreadNotificationCount(controller.signal)
        .then((res) => {
          if (!active) return;
          setUnreadCount(res?.data?.unreadCount ?? 0);
        })
        .catch(() => null);
    };

    pollUnread();
    const timer = setInterval(pollUnread, 20000);

    return () => {
      active = false;
      clearInterval(timer);
      controller.abort();
    };
  }, []);

  const handleToggleOpen = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) {
      fetchList();
    }
  };

  const handleMarkRead = async (notification) => {
    setBusy(true);
    setError('');
    try {
      const res = await markNotificationRead(notification.id);
      setUnreadCount(res?.data?.unreadCount ?? 0);
      setNotifications((prev) =>
        prev.map((n) => (n.id === notification.id ? { ...n, isRead: true } : n))
      );
    } catch (err) {
      setError(err.message || 'Failed to mark notification read.');
    } finally {
      setBusy(false);
    }
  };

  const handleNotificationClick = async (notification) => {
    if (!notification.isRead) {
      await handleMarkRead(notification);
    }
    if (isSafeInternalPath(notification.actionPath)) {
      setOpen(false);
      navigate(notification.actionPath);
    }
  };

  const handleMarkAllRead = async () => {
    setBusy(true);
    setError('');
    try {
      await markAllNotificationsRead();
      setUnreadCount(0);
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    } catch (err) {
      setError(err.message || 'Failed to mark all notifications read.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="notification-wrapper">
      <button
        type="button"
        className="nav-button secondary notification-trigger"
        onClick={handleToggleOpen}
        aria-expanded={open}
        aria-label={`Notifications (${unreadCount} unread)`}
      >
        <span>Alerts</span>
        {unreadCount > 0 && <span className="notif-badge">{unreadCount}</span>}
      </button>

      {open && (
        <div className="notification-drawer" role="dialog" aria-label="Notifications">
          <div className="notification-drawer-header">
            <strong>Notifications</strong>
            <div className="action-row">
              <button
                type="button"
                className="secondary-button small"
                onClick={() => fetchList()}
                disabled={loading || busy}
              >
                Refresh
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  className="secondary-button small"
                  onClick={handleMarkAllRead}
                  disabled={busy}
                >
                  Mark all read
                </button>
              )}
              <button
                type="button"
                className="secondary-button small"
                onClick={() => setOpen(false)}
              >
                Close
              </button>
            </div>
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              {error}
            </div>
          )}

          {loading && <p className="muted-text">Loading notifications...</p>}

          {!loading && notifications.length === 0 && (
            <div className="status-box">
              <strong>No notifications yet</strong>
              <p className="muted-text">
                Updates for rides, bookings, verifications, and support tickets will appear here.
              </p>
            </div>
          )}

          {!loading && notifications.length > 0 && (
            <ul className="notification-list">
              {notifications.map((n) => (
                <li
                  key={n.id}
                  className={`notification-item${n.isRead ? '' : ' unread'}`}
                >
                  <button
                    type="button"
                    className="notification-item-main"
                    onClick={() => handleNotificationClick(n)}
                  >
                    <div className="ride-item-top">
                      <strong>{n.title}</strong>
                      {!n.isRead && <span className="notif-dot" aria-label="Unread" />}
                    </div>
                    <p className="ride-route">{n.message}</p>
                    <span className="muted-text">
                      {new Date(n.createdAt).toLocaleString()}
                    </span>
                  </button>
                  {!n.isRead && (
                    <button
                      type="button"
                      className="secondary-button small"
                      onClick={() => handleMarkRead(n)}
                      disabled={busy}
                    >
                      Mark read
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
