import { useCallback, useEffect, useState } from 'react';
import {
  createOperatorSchedule,
  getOperatorBuses,
  getOperatorRoutes,
  getOperatorSchedules,
  updateOperatorSchedule,
  updateOperatorScheduleStatus,
} from '../../services/operatorService';

const STATUS_FILTERS = ['all', 'scheduled', 'boarding', 'departed', 'completed', 'cancelled'];

const SCHEDULE_STATUS_ACTIONS = {
  scheduled: [
    { nextStatus: 'boarding', label: 'Start Boarding', cls: 'secondary-button small' },
    { nextStatus: 'departed', label: 'Mark Departed', cls: 'secondary-button small' },
    { nextStatus: 'cancelled', label: 'Cancel Schedule', cls: 'secondary-button small' },
  ],
  boarding: [
    { nextStatus: 'departed', label: 'Mark Departed', cls: 'primary-button small' },
    { nextStatus: 'cancelled', label: 'Cancel Schedule', cls: 'secondary-button small' },
  ],
  departed: [{ nextStatus: 'completed', label: 'Mark Completed', cls: 'primary-button small' }],
  completed: [],
  cancelled: [],
};

const EMPTY_FORM = {
  busId: '',
  routeId: '',
  departureTime: '',
  arrivalTime: '',
  baseFare: '',
};

function toDateTimeLocalValue(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatInr(amount) {
  if (typeof amount !== 'number' || Number.isNaN(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

function validateScheduleForm(form, isEditMode) {
  const errors = {};
  const departureDate = form.departureTime ? new Date(form.departureTime) : null;
  const arrivalDate = form.arrivalTime ? new Date(form.arrivalTime) : null;
  const baseFare = Number(form.baseFare);

  if (!form.busId) errors.busId = 'Please select an active bus.';
  if (!form.routeId) errors.routeId = 'Please select an active route.';

  if (!departureDate || Number.isNaN(departureDate.getTime())) {
    errors.departureTime = 'Please enter a valid departure date and time.';
  } else if (!isEditMode && departureDate <= new Date()) {
    errors.departureTime = 'Departure time must be in the future.';
  }

  if (!arrivalDate || Number.isNaN(arrivalDate.getTime())) {
    errors.arrivalTime = 'Please enter a valid arrival date and time.';
  } else if (departureDate && !Number.isNaN(departureDate.getTime()) && arrivalDate <= departureDate) {
    errors.arrivalTime = 'Arrival time must be after departure time.';
  }

  if (!Number.isFinite(baseFare) || baseFare < 1 || baseFare > 50000) {
    errors.baseFare = 'Base fare must be between 1 and 50000 INR.';
  }

  return {
    errors,
    payload: {
      busId: form.busId,
      routeId: form.routeId,
      departureTime: departureDate ? departureDate.toISOString() : '',
      arrivalTime: arrivalDate ? arrivalDate.toISOString() : '',
      baseFare,
    },
  };
}

export function ScheduleManagementSection({ onDataChanged }) {
  const [statusFilter, setStatusFilter] = useState('all');
  const [schedules, setSchedules] = useState([]);
  const [activeBuses, setActiveBuses] = useState([]);
  const [activeRoutes, setActiveRoutes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');

  const [editingScheduleId, setEditingScheduleId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [busyScheduleId, setBusyScheduleId] = useState('');
  const [feedbackError, setFeedbackError] = useState('');
  const [feedbackSuccess, setFeedbackSuccess] = useState('');

  const loadScheduleData = useCallback(async (filterValue, signal) => {
    try {
      const [schedRes, busRes, routeRes] = await Promise.all([
        getOperatorSchedules({
          status: filterValue === 'all' ? '' : filterValue,
          page: 1,
          limit: 50,
          signal,
        }),
        getOperatorBuses({ isActive: true, page: 1, limit: 50, signal }),
        getOperatorRoutes({ isActive: true, page: 1, limit: 50, signal }),
      ]);
      if (signal?.aborted) return;

      setSchedules(schedRes?.data?.schedules || []);
      setActiveBuses(busRes?.data?.buses || []);
      setActiveRoutes(routeRes?.data?.routes || []);
      setListError('');
    } catch (err) {
      if (err.name === 'AbortError' || signal?.aborted) return;
      setListError(err.message || 'Failed to load schedules.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      getOperatorSchedules({
        status: statusFilter === 'all' ? '' : statusFilter,
        page: 1,
        limit: 50,
        signal: controller.signal,
      }),
      getOperatorBuses({ isActive: true, page: 1, limit: 50, signal: controller.signal }),
      getOperatorRoutes({ isActive: true, page: 1, limit: 50, signal: controller.signal }),
    ])
      .then(([schedRes, busRes, routeRes]) => {
        if (controller.signal.aborted) return;
        setSchedules(schedRes?.data?.schedules || []);
        setActiveBuses(busRes?.data?.buses || []);
        setActiveRoutes(routeRes?.data?.routes || []);
        setListError('');
        setLoading(false);
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setListError(err.message || 'Failed to load schedules.');
        setLoading(false);
      });

    return () => controller.abort();
  }, [statusFilter]);

  const handleFieldChange = (event) => {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
    setFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
    setFeedbackError('');
  };

  const resetForm = () => {
    setEditingScheduleId(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
  };

  const handleEditClick = (schedule) => {
    setEditingScheduleId(schedule.id);
    setForm({
      busId: String(schedule.busId || schedule.bus?.id || ''),
      routeId: String(schedule.routeId || schedule.route?.id || ''),
      departureTime: toDateTimeLocalValue(schedule.departureTime),
      arrivalTime: toDateTimeLocalValue(schedule.arrivalTime),
      baseFare: String(schedule.baseFare ?? ''),
    });
    setFieldErrors({});
    setFeedbackError('');
    setFeedbackSuccess('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submitting) return;

    setFeedbackError('');
    setFeedbackSuccess('');

    const { errors, payload } = validateScheduleForm(form, Boolean(editingScheduleId));
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFeedbackError('Please fix the highlighted schedule fields.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const response = editingScheduleId
        ? await updateOperatorSchedule(editingScheduleId, payload)
        : await createOperatorSchedule(payload);

      setFeedbackSuccess(
        response?.message || (editingScheduleId ? 'Schedule updated.' : 'Schedule created.')
      );
      resetForm();
      await loadScheduleData(statusFilter);
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      if (Array.isArray(err.details) && err.details.length > 0) {
        const mapped = {};
        for (const issue of err.details) {
          if (issue.path && issue.message && !mapped[issue.path]) {
            mapped[issue.path] = issue.message;
          }
        }
        setFieldErrors(mapped);
        setFeedbackError(err.details[0]?.message || err.message || 'Validation failed.');
      } else {
        setFeedbackError(err.message || 'Unable to save schedule.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (schedule, nextStatus) => {
    const routeTitle = schedule.route
      ? `${schedule.route.originCity} -> ${schedule.route.destinationCity}`
      : 'this trip';

    if (
      ['departed', 'completed', 'cancelled'].includes(nextStatus) &&
      !window.confirm(`Confirm changing schedule (${routeTitle}) to "${nextStatus}"?`)
    ) {
      return;
    }

    setBusyScheduleId(schedule.id);
    setFeedbackError('');
    setFeedbackSuccess('');

    try {
      const response = await updateOperatorScheduleStatus(schedule.id, nextStatus);
      setFeedbackSuccess(response?.message || `Schedule updated to ${nextStatus}.`);
      await loadScheduleData(statusFilter);
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      setFeedbackError(err.message || `Could not mark schedule as ${nextStatus}.`);
    } finally {
      setBusyScheduleId('');
    }
  };

  const selectedBus = activeBuses.find((b) => String(b.id) === String(form.busId)) || null;
  const canCreate = activeBuses.length > 0 && activeRoutes.length > 0;

  return (
    <div className="dashboard-grid">
      <section className="panel">
        <span className="eyebrow">{editingScheduleId ? 'Edit Trip' : 'Publish Timetable'}</span>
        <h2>{editingScheduleId ? 'Update Schedule' : 'Create Bus Schedule'}</h2>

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

        {!loading && !canCreate && (
          <div className="status-box">
            <strong>Active bus and route required</strong>
            <p className="muted-text">
              Register and keep at least one active bus ({activeBuses.length} available) and one
              active route ({activeRoutes.length} available) before publishing a schedule.
            </p>
          </div>
        )}

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="field">
            <label htmlFor="sched-bus">Select Active Bus</label>
            <select
              id="sched-bus"
              name="busId"
              value={form.busId}
              onChange={handleFieldChange}
              disabled={submitting || !canCreate}
            >
              <option value="">-- Choose an active bus --</option>
              {activeBuses.map((bus) => (
                <option key={bus.id} value={bus.id}>
                  {bus.busName} ({bus.busNumber}) — {bus.totalSeats} seats
                </option>
              ))}
            </select>
            {fieldErrors.busId && (
              <span className="field-error" role="alert">
                {fieldErrors.busId}
              </span>
            )}
          </div>

          {selectedBus && (
            <div className="status-box">
              <strong>Derived Seat Capacity: {selectedBus.totalSeats} seats</strong>
              <p className="muted-text">
                Type: {selectedBus.busType.toUpperCase()} • Schedule seat capacity is automatically
                derived from this bus on the backend.
              </p>
            </div>
          )}

          <div className="field">
            <label htmlFor="sched-route">Select Active Route</label>
            <select
              id="sched-route"
              name="routeId"
              value={form.routeId}
              onChange={handleFieldChange}
              disabled={submitting || !canCreate}
            >
              <option value="">-- Choose an active route --</option>
              {activeRoutes.map((route) => (
                <option key={route.id} value={route.id}>
                  {route.originCity} &rarr; {route.destinationCity} ({route.distanceKm} km,{' '}
                  {route.estimatedDurationMinutes} min)
                </option>
              ))}
            </select>
            {fieldErrors.routeId && (
              <span className="field-error" role="alert">
                {fieldErrors.routeId}
              </span>
            )}
          </div>

          <div className="coord-row">
            <div className="field">
              <label htmlFor="sched-dep">Departure Date &amp; Time</label>
              <input
                id="sched-dep"
                name="departureTime"
                type="datetime-local"
                value={form.departureTime}
                onChange={handleFieldChange}
                disabled={submitting || !canCreate}
                required
              />
              {fieldErrors.departureTime && (
                <span className="field-error" role="alert">
                  {fieldErrors.departureTime}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="sched-arr">Arrival Date &amp; Time</label>
              <input
                id="sched-arr"
                name="arrivalTime"
                type="datetime-local"
                value={form.arrivalTime}
                onChange={handleFieldChange}
                disabled={submitting || !canCreate}
                required
              />
              {fieldErrors.arrivalTime && (
                <span className="field-error" role="alert">
                  {fieldErrors.arrivalTime}
                </span>
              )}
            </div>
          </div>

          <div className="field">
            <label htmlFor="sched-fare">Base Fare (INR)</label>
            <input
              id="sched-fare"
              name="baseFare"
              type="number"
              min="1"
              step="1"
              placeholder="550"
              value={form.baseFare}
              onChange={handleFieldChange}
              disabled={submitting || !canCreate}
              required
            />
            {fieldErrors.baseFare && (
              <span className="field-error" role="alert">
                {fieldErrors.baseFare}
              </span>
            )}
          </div>

          <div className="action-row">
            <button type="submit" className="primary-button" disabled={submitting || !canCreate}>
              {submitting ? 'Saving...' : editingScheduleId ? 'Save Changes' : 'Publish Schedule'}
            </button>
            {editingScheduleId && (
              <button
                type="button"
                className="secondary-button"
                onClick={resetForm}
                disabled={submitting}
              >
                Cancel Edit
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="panel">
        <div className="health-header">
          <div>
            <span className="eyebrow">Timetables</span>
            <h2>My Schedules</h2>
          </div>
          <div className="action-row">
            <div className="preset-row">
              {STATUS_FILTERS.map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className={
                    statusFilter === tab ? 'primary-button small' : 'secondary-button small'
                  }
                  onClick={() => {
                    setLoading(true);
                    setStatusFilter(tab);
                  }}
                >
                  {tab.toUpperCase()}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="secondary-button small"
              onClick={() => {
                setLoading(true);
                loadScheduleData(statusFilter);
              }}
              disabled={loading}
            >
              Refresh
            </button>
          </div>
        </div>

        {listError && (
          <div className="alert alert-error" role="alert">
            {listError}
          </div>
        )}

        {loading && <p className="muted-text">Loading schedules...</p>}

        {!loading && schedules.length === 0 && (
          <div className="status-box">
            <strong>No schedules found</strong>
            <p className="muted-text">
              Publish a trip by choosing one of your active buses, routes, and departure window.
            </p>
          </div>
        )}

        {!loading && schedules.length > 0 && (
          <ul className="ride-list">
            {schedules.map((sched) => {
              const canEdit =
                ['scheduled', 'boarding'].includes(sched.status) &&
                sched.activeReservedCount === 0;
              const nextActions = SCHEDULE_STATUS_ACTIONS[sched.status] || [];

              return (
                <li key={sched.id} className="ride-item">
                  <div className="ride-item-top">
                    <strong>
                      {sched.route
                        ? `${sched.route.originCity} -> ${sched.route.destinationCity}`
                        : 'Route'}
                    </strong>
                    <span className={`status-pill status-${sched.status}`}>{sched.status}</span>
                  </div>

                  <p className="ride-route">
                    Bus: {sched.bus ? `${sched.bus.busName} (${sched.bus.busNumber})` : sched.busId}
                  </p>

                  <div className="ride-meta">
                    <span>Departs: {new Date(sched.departureTime).toLocaleString()}</span>
                    <span>Arrives: {new Date(sched.arrivalTime).toLocaleString()}</span>
                  </div>

                  <div className="ride-meta">
                    <span>Fare: {formatInr(sched.baseFare)}</span>
                    <span>
                      Seats: {sched.availableSeatsCount} / {sched.totalSeats} available
                    </span>
                    <span>Reserved/Held: {sched.activeReservedCount}</span>
                  </div>

                  {(canEdit || nextActions.length > 0) && (
                    <div className="action-row">
                      {canEdit && (
                        <button
                          type="button"
                          className="secondary-button small"
                          onClick={() => handleEditClick(sched)}
                          disabled={busyScheduleId === sched.id || submitting}
                        >
                          Edit
                        </button>
                      )}
                      {nextActions.map((act) => (
                        <button
                          key={act.nextStatus}
                          type="button"
                          className={act.cls}
                          onClick={() => handleStatusChange(sched, act.nextStatus)}
                          disabled={busyScheduleId === sched.id}
                        >
                          {busyScheduleId === sched.id ? 'Updating...' : act.label}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
