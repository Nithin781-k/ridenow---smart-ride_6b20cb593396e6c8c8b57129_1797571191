import { useCallback, useEffect, useState } from 'react';
import {
  createOperatorRoute,
  getOperatorRoutes,
  updateOperatorRoute,
  updateOperatorRouteStatus,
} from '../../services/operatorService';

const EMPTY_STOP = () => ({ name: '', address: '', offsetMinutes: '0' });

const EMPTY_FORM = {
  originCity: '',
  destinationCity: '',
  distanceKm: '',
  estimatedDurationMinutes: '',
  boardingPoints: [],
  droppingPoints: [],
};

function sanitizeStops(stops) {
  return stops
    .filter((stop) => stop.name.trim() || stop.address.trim())
    .map((stop) => ({
      name: stop.name.trim(),
      address: stop.address.trim(),
      offsetMinutes: Number(stop.offsetMinutes || 0),
    }));
}

function validateRouteForm(form) {
  const errors = {};
  const originCity = form.originCity.trim();
  const destinationCity = form.destinationCity.trim();
  const distanceKm = Number(form.distanceKm);
  const estimatedDurationMinutes = Number(form.estimatedDurationMinutes);

  if (originCity.length < 2 || originCity.length > 80) {
    errors.originCity = 'Origin city must be 2–80 characters.';
  }
  if (destinationCity.length < 2 || destinationCity.length > 80) {
    errors.destinationCity = 'Destination city must be 2–80 characters.';
  } else if (originCity && destinationCity.toLowerCase() === originCity.toLowerCase()) {
    errors.destinationCity = 'Destination city must differ from origin city.';
  }

  if (!Number.isFinite(distanceKm) || distanceKm < 1 || distanceKm > 5000) {
    errors.distanceKm = 'Distance must be between 1 and 5000 km.';
  }
  if (
    !Number.isInteger(estimatedDurationMinutes) ||
    estimatedDurationMinutes < 5 ||
    estimatedDurationMinutes > 4320
  ) {
    errors.estimatedDurationMinutes = 'Estimated duration must be a whole number (5–4320 min).';
  }

  const boardingPoints = sanitizeStops(form.boardingPoints);
  const droppingPoints = sanitizeStops(form.droppingPoints);

  for (const stop of [...boardingPoints, ...droppingPoints]) {
    if (stop.name.length < 2 || stop.name.length > 100) {
      errors.stops = 'Each stop must have a name between 2 and 100 characters.';
      break;
    }
    if (!Number.isFinite(stop.offsetMinutes) || stop.offsetMinutes < 0) {
      errors.stops = 'Stop offset minutes cannot be negative.';
      break;
    }
  }

  return {
    errors,
    payload: {
      originCity,
      destinationCity,
      distanceKm,
      estimatedDurationMinutes,
      boardingPoints,
      droppingPoints,
    },
  };
}

function StopListEditor({ label, stops, onAdd, onChange, onRemove, disabled }) {
  return (
    <div className="status-box">
      <div className="ride-item-top">
        <strong>{label}</strong>
        <button type="button" className="secondary-button small" onClick={onAdd} disabled={disabled}>
          + Add Stop
        </button>
      </div>
      {stops.length === 0 && <p className="muted-text">No stops added yet (optional).</p>}
      {stops.map((stop, idx) => (
        <div key={idx} className="stop-row">
          <input
            type="text"
            placeholder="Stop name (e.g. Majestic)"
            value={stop.name}
            onChange={(e) => onChange(idx, 'name', e.target.value)}
            disabled={disabled}
          />
          <input
            type="text"
            placeholder="Address / Landmark"
            value={stop.address}
            onChange={(e) => onChange(idx, 'address', e.target.value)}
            disabled={disabled}
          />
          <input
            type="number"
            min="0"
            placeholder="Min offset"
            value={stop.offsetMinutes}
            onChange={(e) => onChange(idx, 'offsetMinutes', e.target.value)}
            disabled={disabled}
          />
          <button
            type="button"
            className="secondary-button small"
            onClick={() => onRemove(idx)}
            disabled={disabled}
          >
            Remove
          </button>
        </div>
      ))}
    </div>
  );
}

export function RouteManagementSection({ onDataChanged }) {
  const [filter, setFilter] = useState('all');
  const [routes, setRoutes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState('');

  const [editingRouteId, setEditingRouteId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [busyRouteId, setBusyRouteId] = useState('');
  const [feedbackError, setFeedbackError] = useState('');
  const [feedbackSuccess, setFeedbackSuccess] = useState('');

  const loadRoutes = useCallback(async (activeFilter, signal) => {
    const query =
      activeFilter === 'active'
        ? { isActive: true, signal }
        : activeFilter === 'inactive'
          ? { isActive: false, signal }
          : { signal };

    try {
      const response = await getOperatorRoutes({ ...query, page: 1, limit: 50 });
      if (signal?.aborted) return;
      setRoutes(response?.data?.routes || []);
      setListError('');
    } catch (err) {
      if (err.name === 'AbortError' || signal?.aborted) return;
      setListError(err.message || 'Failed to load routes.');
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

    getOperatorRoutes({ ...query, page: 1, limit: 50 })
      .then((response) => {
        if (controller.signal.aborted) return;
        setRoutes(response?.data?.routes || []);
        setListError('');
        setLoading(false);
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setListError(err.message || 'Failed to load routes.');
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

  const updateStopField = (key, index, field, value) => {
    setForm((prev) => ({
      ...prev,
      [key]: prev[key].map((item, idx) => (idx === index ? { ...item, [field]: value } : item)),
    }));
    setFieldErrors((prev) => {
      if (!prev.stops) return prev;
      const next = { ...prev };
      delete next.stops;
      return next;
    });
  };

  const resetForm = () => {
    setEditingRouteId(null);
    setForm(EMPTY_FORM);
    setFieldErrors({});
  };

  const handleEditClick = (route) => {
    setEditingRouteId(route.id);
    setForm({
      originCity: route.originCity,
      destinationCity: route.destinationCity,
      distanceKm: String(route.distanceKm),
      estimatedDurationMinutes: String(route.estimatedDurationMinutes),
      boardingPoints: (route.boardingPoints || []).map((s) => ({
        name: s.name,
        address: s.address || '',
        offsetMinutes: String(s.offsetMinutes ?? 0),
      })),
      droppingPoints: (route.droppingPoints || []).map((s) => ({
        name: s.name,
        address: s.address || '',
        offsetMinutes: String(s.offsetMinutes ?? 0),
      })),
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

    const { errors, payload } = validateRouteForm(form);
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFeedbackError('Please fix the highlighted route fields.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const response = editingRouteId
        ? await updateOperatorRoute(editingRouteId, payload)
        : await createOperatorRoute(payload);

      setFeedbackSuccess(
        response?.message || (editingRouteId ? 'Route updated.' : 'Route created.')
      );
      resetForm();
      await loadRoutes(filter);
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
        setFeedbackError(err.message || 'Unable to save route.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleStatus = async (route) => {
    const nextActive = !route.isActive;
    const actionWord = nextActive ? 'activate' : 'deactivate';
    if (
      !window.confirm(
        `Are you sure you want to ${actionWord} route ${route.originCity} -> ${route.destinationCity}?`
      )
    ) {
      return;
    }

    setBusyRouteId(route.id);
    setFeedbackError('');
    setFeedbackSuccess('');

    try {
      const response = await updateOperatorRouteStatus(route.id, nextActive);
      setFeedbackSuccess(response?.message || `Route ${actionWord}d.`);
      await loadRoutes(filter);
      if (onDataChanged) await onDataChanged();
    } catch (err) {
      setFeedbackError(err.message || `Could not ${actionWord} route.`);
    } finally {
      setBusyRouteId('');
    }
  };

  return (
    <div className="dashboard-grid">
      <section className="panel">
        <span className="eyebrow">{editingRouteId ? 'Edit Corridor' : 'New Route'}</span>
        <h2>{editingRouteId ? 'Update Route Details' : 'Add Bus Route'}</h2>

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
              <label htmlFor="route-origin">Origin City</label>
              <input
                id="route-origin"
                name="originCity"
                type="text"
                placeholder="Bengaluru"
                value={form.originCity}
                onChange={handleFieldChange}
                disabled={submitting}
                required
              />
              {fieldErrors.originCity && (
                <span className="field-error" role="alert">
                  {fieldErrors.originCity}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="route-dest">Destination City</label>
              <input
                id="route-dest"
                name="destinationCity"
                type="text"
                placeholder="Mysuru"
                value={form.destinationCity}
                onChange={handleFieldChange}
                disabled={submitting}
                required
              />
              {fieldErrors.destinationCity && (
                <span className="field-error" role="alert">
                  {fieldErrors.destinationCity}
                </span>
              )}
            </div>
          </div>

          <div className="coord-row">
            <div className="field">
              <label htmlFor="route-dist">Distance (km)</label>
              <input
                id="route-dist"
                name="distanceKm"
                type="number"
                min="1"
                step="0.1"
                placeholder="150"
                value={form.distanceKm}
                onChange={handleFieldChange}
                disabled={submitting}
                required
              />
              {fieldErrors.distanceKm && (
                <span className="field-error" role="alert">
                  {fieldErrors.distanceKm}
                </span>
              )}
            </div>

            <div className="field">
              <label htmlFor="route-dur">Estimated Duration (minutes)</label>
              <input
                id="route-dur"
                name="estimatedDurationMinutes"
                type="number"
                min="5"
                placeholder="180"
                value={form.estimatedDurationMinutes}
                onChange={handleFieldChange}
                disabled={submitting}
                required
              />
              {fieldErrors.estimatedDurationMinutes && (
                <span className="field-error" role="alert">
                  {fieldErrors.estimatedDurationMinutes}
                </span>
              )}
            </div>
          </div>

          <StopListEditor
            label="Boarding Points"
            stops={form.boardingPoints}
            disabled={submitting}
            onAdd={() =>
              setForm((prev) => ({ ...prev, boardingPoints: [...prev.boardingPoints, EMPTY_STOP()] }))
            }
            onChange={(idx, field, value) => updateStopField('boardingPoints', idx, field, value)}
            onRemove={(idx) =>
              setForm((prev) => ({
                ...prev,
                boardingPoints: prev.boardingPoints.filter((_, i) => i !== idx),
              }))
            }
          />

          <StopListEditor
            label="Dropping Points"
            stops={form.droppingPoints}
            disabled={submitting}
            onAdd={() =>
              setForm((prev) => ({ ...prev, droppingPoints: [...prev.droppingPoints, EMPTY_STOP()] }))
            }
            onChange={(idx, field, value) => updateStopField('droppingPoints', idx, field, value)}
            onRemove={(idx) =>
              setForm((prev) => ({
                ...prev,
                droppingPoints: prev.droppingPoints.filter((_, i) => i !== idx),
              }))
            }
          />

          {fieldErrors.stops && (
            <span className="field-error" role="alert">
              {fieldErrors.stops}
            </span>
          )}

          <div className="action-row">
            <button type="submit" className="primary-button" disabled={submitting}>
              {submitting ? 'Saving...' : editingRouteId ? 'Save Changes' : 'Create Route'}
            </button>
            {editingRouteId && (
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
            <span className="eyebrow">Corridors</span>
            <h2>My Routes</h2>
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
                loadRoutes(filter);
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

        {loading && <p className="muted-text">Loading routes...</p>}

        {!loading && routes.length === 0 && (
          <div className="status-box">
            <strong>No routes found</strong>
            <p className="muted-text">
              Add your first intercity corridor with distance, duration, and boarding/dropping stops.
            </p>
          </div>
        )}

        {!loading && routes.length > 0 && (
          <ul className="ride-list">
            {routes.map((route) => (
              <li key={route.id} className="ride-item">
                <div className="ride-item-top">
                  <strong>
                    {route.originCity} &rarr; {route.destinationCity}
                  </strong>
                  <span
                    className={`status-pill ${route.isActive ? 'status-verified' : 'status-cancelled'}`}
                  >
                    {route.isActive ? 'ACTIVE' : 'INACTIVE'}
                  </span>
                </div>

                <div className="ride-meta">
                  <span>{route.distanceKm} km</span>
                  <span>{route.estimatedDurationMinutes} min</span>
                  <span>Boarding stops: {route.boardingPoints?.length || 0}</span>
                  <span>Dropping stops: {route.droppingPoints?.length || 0}</span>
                </div>

                {(route.boardingPoints?.length > 0 || route.droppingPoints?.length > 0) && (
                  <p className="muted-text">
                    {route.boardingPoints?.length > 0 && (
                      <>
                        Boarding:{' '}
                        {route.boardingPoints
                          .map((s) => `${s.name} (+${s.offsetMinutes}m)`)
                          .join(', ')}
                      </>
                    )}
                    {route.boardingPoints?.length > 0 && route.droppingPoints?.length > 0 && ' • '}
                    {route.droppingPoints?.length > 0 && (
                      <>
                        Dropping:{' '}
                        {route.droppingPoints
                          .map((s) => `${s.name} (+${s.offsetMinutes}m)`)
                          .join(', ')}
                      </>
                    )}
                  </p>
                )}

                <div className="action-row">
                  <button
                    type="button"
                    className="secondary-button small"
                    onClick={() => handleEditClick(route)}
                    disabled={busyRouteId === route.id || submitting}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="secondary-button small"
                    onClick={() => handleToggleStatus(route)}
                    disabled={busyRouteId === route.id}
                  >
                    {busyRouteId === route.id
                      ? 'Updating...'
                      : route.isActive
                        ? 'Deactivate'
                        : 'Activate'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
