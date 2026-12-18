import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { ROLE_LABELS } from '../../utils/constants';
import { AdminAnalyticsSection } from '../../components/admin/AdminAnalyticsSection';
import { AdminUsersSection } from '../../components/admin/AdminUsersSection';
import { AdminDriversSection } from '../../components/admin/AdminDriversSection';
import { AdminOperatorsSection } from '../../components/admin/AdminOperatorsSection';
import { AdminFleetSection } from '../../components/admin/AdminFleetSection';
import { AdminRidesSection } from '../../components/admin/AdminRidesSection';
import { AdminBusBookingsSection } from '../../components/admin/AdminBusBookingsSection';
import { AdminPaymentsSection } from '../../components/admin/AdminPaymentsSection';
import { AdminSupportSection } from '../../components/admin/AdminSupportSection';

const ADMIN_TABS = [
  { id: 'analytics', label: 'Analytics' },
  { id: 'users', label: 'Users' },
  { id: 'drivers', label: 'Drivers' },
  { id: 'operators', label: 'Bus Operators' },
  { id: 'fleet', label: 'Fleet Oversight' },
  { id: 'rides', label: 'Ride Monitoring' },
  { id: 'bus_bookings', label: 'Bus Bookings' },
  { id: 'payments', label: 'Payments' },
  { id: 'support', label: 'Support' },
];

export function AdminDashboardPage() {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('analytics');
  const [busy, setBusy] = useState(false);

  const handleLogout = async () => {
    setBusy(true);
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="dashboard-page">
      <div className="dashboard-container">
        <section className="panel">
          <div className="dashboard-header">
            <div>
              <span className="eyebrow">{ROLE_LABELS[user?.role] || user?.role} Portal</span>
              <h1>Administrator Dashboard</h1>
              <p className="muted-text">
                Signed in as <strong>{user?.name}</strong> ({user?.email})
              </p>
            </div>
            <div className="action-row">
              <button
                type="button"
                className="secondary-button small"
                onClick={async () => {
                  setBusy(true);
                  await refreshUser();
                  setBusy(false);
                }}
                disabled={busy}
              >
                Verify Session
              </button>
              <button
                type="button"
                className="dark-button small"
                onClick={handleLogout}
                disabled={busy}
              >
                {busy ? 'Signing out...' : 'Logout'}
              </button>
            </div>
          </div>

          <div className="preset-row" role="tablist" aria-label="Administrator Management Sections">
            {ADMIN_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                className={
                  activeTab === tab.id ? 'primary-button small' : 'secondary-button small'
                }
                onClick={() => setActiveTab(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </section>

        {activeTab === 'analytics' && <AdminAnalyticsSection />}
        {activeTab === 'users' && <AdminUsersSection currentAdminId={user?._id} />}
        {activeTab === 'drivers' && <AdminDriversSection currentAdminId={user?._id} />}
        {activeTab === 'operators' && <AdminOperatorsSection currentAdminId={user?._id} />}
        {activeTab === 'fleet' && <AdminFleetSection />}
        {activeTab === 'rides' && <AdminRidesSection />}
        {activeTab === 'bus_bookings' && <AdminBusBookingsSection />}
        {activeTab === 'payments' && <AdminPaymentsSection />}
        {activeTab === 'support' && <AdminSupportSection />}
      </div>
    </main>
  );
}
