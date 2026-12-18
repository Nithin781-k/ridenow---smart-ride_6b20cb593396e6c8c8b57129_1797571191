import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { getOperatorDashboard } from '../../services/operatorService';
import { ROLE_LABELS } from '../../utils/constants';
import { BusManagementSection } from '../../components/operator/BusManagementSection';
import { RouteManagementSection } from '../../components/operator/RouteManagementSection';
import { ScheduleManagementSection } from '../../components/operator/ScheduleManagementSection';
import { OperatorPerformanceSection } from '../../components/operator/OperatorPerformanceSection';

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'buses', label: 'My Buses' },
  { id: 'routes', label: 'My Routes' },
  { id: 'schedules', label: 'Schedules' },
];

export function OperatorDashboardPage() {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [operator, setOperator] = useState(null);
  const [stats, setStats] = useState({
    totalBuses: 0,
    activeBuses: 0,
    totalRoutes: 0,
    activeRoutes: 0,
    totalSchedules: 0,
    activeSchedules: 0,
  });

  const loadDashboard = useCallback(async (signal) => {
    try {
      const response = await getOperatorDashboard(signal);
      if (signal?.aborted) return;
      setOperator(response?.data?.operator || null);
      if (response?.data?.stats) {
        setStats(response.data.stats);
      }
      setError('');
    } catch (err) {
      if (err.name === 'AbortError' || signal?.aborted) return;
      setOperator(null);
      setError(err.message || 'Unable to load Bus Operator dashboard.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getOperatorDashboard(controller.signal)
      .then((response) => {
        if (controller.signal.aborted) return;
        setOperator(response?.data?.operator || null);
        if (response?.data?.stats) {
          setStats(response.data.stats);
        }
        setError('');
        setLoading(false);
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setOperator(null);
        setError(err.message || 'Unable to load Bus Operator dashboard.');
        setLoading(false);
      });

    return () => controller.abort();
  }, []);

  const handleRefreshAll = async () => {
    setRefreshing(true);
    try {
      await Promise.all([refreshUser(), loadDashboard()]);
    } finally {
      setRefreshing(false);
    }
  };

  const handleLogout = async () => {
    setRefreshing(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <main className="dashboard-page">
      <div className="dashboard-container">
        <section className="panel">
          <div className="dashboard-header">
            <div>
              <span className="eyebrow">{ROLE_LABELS[user?.role] || user?.role} Portal</span>
              <h1>{operator?.companyName || 'Bus Operator Dashboard'}</h1>
              <p className="muted-text">
                Signed in as <strong>{user?.name}</strong> ({user?.email})
              </p>
            </div>
            <div className="action-row">
              {operator && (
                <span className={`status-pill status-${operator.verificationStatus}`}>
                  {operator.verificationStatus}
                </span>
              )}
              <button
                type="button"
                className="secondary-button small"
                onClick={handleRefreshAll}
                disabled={refreshing || loading}
              >
                {refreshing ? 'Refreshing...' : 'Refresh'}
              </button>
              <button
                type="button"
                className="dark-button small"
                onClick={handleLogout}
                disabled={refreshing}
              >
                Logout
              </button>
            </div>
          </div>

          {!loading && operator && (
            <div className="preset-row">
              {TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  className={
                    activeTab === tab.id ? 'primary-button small' : 'secondary-button small'
                  }
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          )}
        </section>

        {loading && (
          <section className="panel">
            <div className="status-box status-loading">
              <strong>Loading Bus Operator dashboard...</strong>
            </div>
          </section>
        )}

        {!loading && error && (
          <section className="panel">
            <div className="alert alert-error" role="alert">
              {error}
            </div>
            <p className="muted-text">
              Fleet and route management requires an active, verified Bus Operator profile.
            </p>
            <div className="action-row">
              <Link to="/operator/apply" className="primary-button small">
                View Application Status
              </Link>
              <button
                type="button"
                className="secondary-button small"
                onClick={handleRefreshAll}
                disabled={refreshing}
              >
                Retry
              </button>
            </div>
          </section>
        )}

        {!loading && !error && operator && activeTab === 'overview' && (
          <>
            <section className="stats-grid">
              <div className="metric-card">
                <span className="eyebrow">Total Buses</span>
                <strong className="metric-value">{stats.totalBuses}</strong>
                <span className="muted-text">{stats.activeBuses} active</span>
              </div>
              <div className="metric-card">
                <span className="eyebrow">Active Buses</span>
                <strong className="metric-value">{stats.activeBuses}</strong>
                <span className="muted-text">Ready for scheduling</span>
              </div>
              <div className="metric-card">
                <span className="eyebrow">Total Routes</span>
                <strong className="metric-value">{stats.totalRoutes}</strong>
                <span className="muted-text">{stats.activeRoutes} active</span>
              </div>
              <div className="metric-card">
                <span className="eyebrow">Schedules</span>
                <strong className="metric-value">{stats.activeSchedules ?? 0}</strong>
                <span className="muted-text">{stats.totalSchedules} total trips</span>
              </div>
            </section>

            <OperatorPerformanceSection />

            <section className="panel">
              <h2>Operator Business Profile</h2>
              <dl className="status-details">
                <div>
                  <dt>Company Name</dt>
                  <dd>{operator.companyName}</dd>
                </div>
                <div>
                  <dt>Licence Number</dt>
                  <dd>{operator.licenseNumberMasked}</dd>
                </div>
                <div>
                  <dt>Contact Phone</dt>
                  <dd>{operator.contactPhone}</dd>
                </div>
                <div>
                  <dt>Contact Email</dt>
                  <dd>{operator.contactEmail}</dd>
                </div>
                <div>
                  <dt>Verification Status</dt>
                  <dd>{operator.verificationStatus}</dd>
                </div>
                <div>
                  <dt>Profile Status</dt>
                  <dd>{operator.isActive ? 'Active' : 'Inactive'}</dd>
                </div>
              </dl>

              {(stats.totalBuses === 0 || stats.totalRoutes === 0) && (
                <div className="status-box">
                  <strong>Next Setup Steps</strong>
                  <p className="muted-text">
                    {stats.totalBuses === 0 &&
                      'You have not registered any buses yet. '}
                    {stats.totalRoutes === 0 &&
                      'You have not created any bus routes yet.'}
                  </p>
                  <div className="action-row">
                    {stats.totalBuses === 0 && (
                      <button
                        type="button"
                        className="primary-button small"
                        onClick={() => setActiveTab('buses')}
                      >
                        Add Your First Bus
                      </button>
                    )}
                    {stats.totalRoutes === 0 && (
                      <button
                        type="button"
                        className="secondary-button small"
                        onClick={() => setActiveTab('routes')}
                      >
                        Create Your First Route
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        {!loading && !error && operator && activeTab === 'buses' && (
          <BusManagementSection onDataChanged={() => loadDashboard()} />
        )}

        {!loading && !error && operator && activeTab === 'routes' && (
          <RouteManagementSection onDataChanged={() => loadDashboard()} />
        )}

        {!loading && !error && operator && activeTab === 'schedules' && (
          <ScheduleManagementSection onDataChanged={() => loadDashboard()} />
        )}
      </div>
    </main>
  );
}
