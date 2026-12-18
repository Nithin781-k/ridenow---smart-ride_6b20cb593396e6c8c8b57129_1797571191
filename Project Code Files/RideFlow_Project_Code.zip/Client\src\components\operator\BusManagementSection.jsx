import { useCallback, useEffect, useState } from 'react';
import {
  createOperatorBus,
  getOperatorBuses,
  previewBusSeatLayout,
  updateOperatorBus,
  updateOperatorBusStatus,
} from '../../services/operatorService';
import { BusSeatGrid } from './BusSeatGrid';

const BUS_NUMBER_REGEX = /^[A-Z0-9-]+$/;

const BUS_TYPE_LABELS = {
  standard: 'Standard',
  ac: 'AC Seater',
  sleeper: 'Sleeper',
  semi_sleeper: 'Semi Sleeper',
};

const EMPTY_FORM = {
  busNumber: '',
  busName: '',
  busType: 'ac',
  totalSeats: '40',
  amenitiesText: '',
};

function validateBusForm(form) {
  const errors = {};
  const busNumber = form.busNumber.trim().toUpperCase();
  const busName = form.busName.trim();
  const totalSeats = Number(form.totalSeats);
  const amenities = form.amenitiesText
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (busNumber.length < 4 || busNumber.length > 20 || !BUS_NUMBER_REGEX.test(busNumber)) {
    errors.busNumber = 'Bus number must be 4–20 characters (letters, numbers, hyphens).';
  }
  if (busName.length < 2 || busName.length > 100) {
    errors.busName = 'Bus name must be between 2 and 100 characters.';
  }
  if (!Number.isInteger(totalSeats) || totalSeats < 10 || totalSeats > 60) {
    errors.totalSeats = 'Total seats must be a whole number between 10 and 60.';
  }
  if (amenities.length > 15) {
    errors.amenitiesText = 'You can list up to 15 amenities.';
  }

  return {
    errors,
    payload: {
      busNumber,
      busName,
      busType: form.busType,
      totalSeats,
      amenities,
    },
  };
}

export function BusManagementSection({ onDataChanged }) {
  const [filter, setFilter] = useState('all');
  const [buses, setBuses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');

  const [editingBusId, setEditingBusId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [busyBusId, setBusyBusId] = useState('');
  const [feedbackError, setFeedbackError] = useState('');
  const [feedbackSuccess, setFeedbackSuccess] = useState('');
  const [expandedLayoutBusId, setExpandedLayoutBusId] = useState(null);
  const [previewSeats, setPreviewSeats] = useState([]);
  const [previewLoading, setPreviewLoading] = useState(false);

  const loadBuses = useCallback(async (activeFilter, signal) => {
    const query =
      activeFilter === 'active'
        ? { isActive: true, signal }
        : activeFilter === 'inactive'
          ? { isActive: false, signal }
          : { signal };

    try {
      const response = await getOperatorBuses({ ...query, page: 1, limit: 50 });
      if (signal?.aborted) return;
      setBuses(response?.data?.buses || []);
      setListError('');
    } catch (err) {
      if (err.name === 'AbortError' || signal?.aborted) return;
      setListError(err.message || 'Failed to load buses.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const query =
      filter === 'active'
        ? { isActive: true, signal: controller.signal }
        : filter === 'inactive'
          ? { isActive: false, signal: controller.signal }
          : { signal: controller.signal };

    getOperatorBuses({ ...query, page: 1, limit: 50 })
      .then((response) => {
        if (controller.signal.aborted) return;
        setBuses(response?.data?.buses || []);
        setListError('');
        setLoading(false);
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setListError(err.message || 'Failed to load buses.');
        setLoading(false);
      });

    return () => controller.abort();
  }, [filter]);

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
    setEditingBusId(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
  };

  const handleEditClick = (bus) => {
    setEditingBusId(bus.id);
    setForm({
      busNumber: bus.busNumber,
      busName: bus.busName,
      busType: bus.busType,
      totalSeats: String(bus.totalSeats),
      amenitiesText: (bus.amenities || []).join(', '),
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

    const { errors, payload } = validateBusForm(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFeedbackError('Please fix the highlighted bus fields.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const response = editingBusId
        ? await updateOperatorBus(editingBusId, payload)
        : await createOperatorBus(payload);

      setFeedbackSuccess(
        response?.message || (editingBusId ? 'Bus updated.' : 'Bus registered.')
      );
      resetForm();
      await loadBuses(filter);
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
        setFeedbackError(err.message || 'Unable to save bus.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (bus) => {
    const nextActive = !bus.isActive;
    const actionWord = nextActive ? 'activate' : 'deactivate';
    if (!window.confirm(`Are you sure you want to ${actionWord} bus ${bus.busNumber}?`)) {
      return;
    }

    setBusyBusId(bus.id);
    setFeedbackError('');
    setFeedbackSuccess('');

    try {
      const response = await updateOperatorBusStatus(bus.id, nextActive);
      setFeedbackSuccess(response?.message || `Bus ${actionWord}d.`);
      await loadBuses(filter);
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      setFeedbackError(err.message || `Could not ${actionWord} bus.`);
    } finally {
      setBusyBusId('');
    }
  };

  const parsedSeatCount = Number(form.totalSeats);
  const isValidSeatCount =
    Number.isInteger(parsedSeatCount) && parsedSeatCount >= 10 && parsedSeatCount <= 60;

  useEffect(() => {
    if (!isValidSeatCount) {
      return undefined;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setPreviewLoading(true);
      try {
        const res = await previewBusSeatLayout({
          busType: form.busType,
          totalSeats: parsedSeatCount,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setPreviewSeats(res?.data?.seatLayout || []);
        }
      } catch (err) {
        if (err.name !== 'AbortError' && !controller.signal.aborted) {
          setPreviewSeats([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setPreviewLoading(false);
        }
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [form.busType, parsedSeatCount, isValidSeatCount]);

  return (
    <div className="dashboard-grid">
      <section className="panel">
        <span className="eyebrow">{editingBusId ? 'Edit Vehicle' : 'Register Bus'}</span>
        <h2>{editingBusId ? 'Update Bus Details' : 'Add New Bus'}</h2>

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

        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <div className="coord-row">
            <div className="field">
              <label htmlFor="bus-number">Bus Number</label>
              <input
                id="bus-number"
                name="busNumber"
                type="text"
                placeholder="KA-01-F-4422"
                value={form.busNumber}
                onChange={handleFieldChange}
                disabled={submitting}
                required
              />
              {fieldErrors.busNumber && (
                <span className="field-error" role="alert">
                  {fieldErrors.busNumber}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="bus-name">Bus Name</label>
              <input
                id="bus-name"
                name="busName"
                type="text"
                placeholder="GreenLine Volvo AC"
                value={form.busName}
                onChange={handleFieldChange}
                disabled={submitting}
                required
              />
              {fieldErrors.busName && (
                <span className="field-error" role="alert">
                  {fieldErrors.busName}
                </span>
              )}
            </div>
          </div>

          <div className="coord-row">
            <div className="field">
              <label htmlFor="bus-type">Bus Type</label>
              <select
                id="bus-type"
                name="busType"
                value={form.busType}
                onChange={handleFieldChange}
                disabled={submitting}
              >
                {Object.entries(BUS_TYPE_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="bus-seats">Total Seats (10–60)</label>
              <input
                id="bus-seats"
                name="totalSeats"
                type="number"
                min="10"
                max="60"
                value={form.totalSeats}
                onChange={handleFieldChange}
                disabled={submitting}
                required
              />
              {fieldErrors.totalSeats && (
                <span className="field-error" role="alert">
                  {fieldErrors.totalSeats}
                </span>
              )}
            </div>
          </div>

          <div className="field">
            <label htmlFor="bus-amenities">Amenities (comma-separated)</label>
            <input
              id="bus-amenities"
              name="amenitiesText"
              type="text"
              placeholder="AC, WiFi, Charging Point, Water Bottle"
              value={form.amenitiesText}
              onChange={handleFieldChange}
              disabled={submitting}
            />
            {fieldErrors.amenitiesText && (
              <span className="field-error" role="alert">
                {fieldErrors.amenitiesText}
              </span>
            )}
          </div>

          <BusSeatGrid
            seatLayout={isValidSeatCount ? previewSeats : []}
            title={
              previewLoading
                ? 'Loading Server Seat Layout Preview...'
                : `Authoritative ${BUS_TYPE_LABELS[form.busType] || form.busType} Layout Preview`
            }
          />

          <div className="action-row">
            <button type="submit" className="primary-button" disabled={submitting}>
              {submitting ? 'Saving...' : editingBusId ? 'Save Changes' : 'Add Bus'}
            </button>
            {editingBusId && (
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
            <span className="eyebrow">Fleet Inventory</span>
            <h2>My Buses</h2>
          </div>
          <div className="action-row">
            <div className="preset-row">
              {['all', 'active', 'inactive'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className={filter === tab ? 'primary-button small' : 'secondary-button small'}
                  onClick={() => {
                    setLoading(true);
                    setFilter(tab);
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
                loadBuses(filter);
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

        {loading && <p className="muted-text">Loading fleet...</p>}

        {!loading && buses.length === 0 && (
          <div className="status-box">
            <strong>No buses found</strong>
            <p className="muted-text">
              Register your first bus using the form to configure seats and fleet availability.
            </p>
          </div>
        )}

        {!loading && buses.length > 0 && (
          <ul className="ride-list">
            {buses.map((bus) => {
              const isExpanded = expandedLayoutBusId === bus.id;
              return (
                <li key={bus.id} className="ride-item">
                  <div className="ride-item-top">
                    <strong>
                      {bus.busName} (<code>{bus.busNumber}</code>)
                    </strong>
                    <span className={`status-pill ${bus.isActive ? 'status-verified' : 'status-cancelled'}`}>
                      {bus.isActive ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </div>

                  <div className="ride-meta">
                    <span>Type: {BUS_TYPE_LABELS[bus.busType] || bus.busType}</span>
                    <span>Capacity: {bus.totalSeats} seats</span>
                    <span>
                      Amenities: {bus.amenities?.length ? bus.amenities.join(', ') : 'None'}
                    </span>
                  </div>

                  <div className="action-row">
                    <button
                      type="button"
                      className="secondary-button small"
                      onClick={() => setExpandedLayoutBusId(isExpanded ? null : bus.id)}
                    >
                      {isExpanded ? 'Hide Seat Layout' : 'View Seat Layout'}
                    </button>
                    <button
                      type="button"
                      className="secondary-button small"
                      onClick={() => handleEditClick(bus)}
                      disabled={busyBusId === bus.id || submitting}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="secondary-button small"
                      onClick={() => handleToggleStatus(bus)}
                      disabled={busyBusId === bus.id}
                    >
                      {busyBusId === bus.id
                        ? 'Updating...'
                        : bus.isActive
                          ? 'Deactivate'
                          : 'Activate'}
                    </button>
                  </div>

                  {isExpanded && (
                    <BusSeatGrid
                      seatLayout={bus.seatLayout}
                      title={`${bus.busNumber} Saved Layout`}
                    />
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
