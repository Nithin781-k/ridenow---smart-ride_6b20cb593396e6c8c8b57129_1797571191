import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import {
  changeMyPassword,
  getMyAccount,
  updateMyProfile,
} from '../../services/accountService';
import { getDashboardPathForRole, ROLE_LABELS, ROLES } from '../../utils/constants';

const DEFAULT_PREFS = {
  defaultPaymentMethod: 'cash',
  inAppNotifications: true,
  emailNotifications: false,
  preferredSeatType: 'any',
};

export function AccountSettingsPage() {
  const { user, refreshUser, bumpSession } = useAuth();

  const [accountState, setAccountState] = useState({
    loading: true,
    error: '',
    roleSummary: null,
  });

  const [profileForm, setProfileForm] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
  });
  const [prefsForm, setPrefsForm] = useState({
    ...DEFAULT_PREFS,
    ...(user?.preferences || {}),
  });

  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileMessage, setProfileMessage] = useState('');

  const [prefsBusy, setPrefsBusy] = useState(false);
  const [prefsError, setPrefsError] = useState('');
  const [prefsMessage, setPrefsMessage] = useState('');

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordMessage, setPasswordMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getMyAccount(controller.signal)
      .then((res) => {
        if (!active) return;
        const acctUser = res?.data?.user;
        setAccountState({
          loading: false,
          error: '',
          roleSummary: res?.data?.roleSummary || null,
        });
    if (acctUser) {
          setProfileForm({
            name: acctUser.name || '',
            phone: acctUser.phone || '',
          });
          const rawPrefs = acctUser.preferences || {};
          setPrefsForm({
            ...DEFAULT_PREFS,
            ...rawPrefs,
            defaultPaymentMethod:
              rawPrefs.defaultPaymentMethod === 'razorpay' ? 'razorpay' : 'cash',
          });
        }
      })
      .catch((err) => {
        if (!active || err.name === 'AbortError') return;
        setAccountState({
          loading: false,
          error: err.message || 'Failed to load account details.',
          roleSummary: null,
        });
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const handleProfileSubmit = async (e) => {
    e.preventDefault();
    setProfileError('');
    setProfileMessage('');

    const name = profileForm.name.trim();
    const phone = profileForm.phone.trim();

    if (name.length < 2 || name.length > 80) {
      setProfileError('Name must be between 2 and 80 characters.');
      return;
    }
    if (!/^\+?[0-9]{10,15}$/.test(phone)) {
      setProfileError('Phone number must be 10 to 15 digits (optional leading +).');
      return;
    }

    setProfileBusy(true);
    try {
      const res = await updateMyProfile({ name, phone });
      await refreshUser();
      setProfileMessage(res?.message || 'Profile updated successfully.');
    } catch (err) {
      setProfileError(err.message || 'Failed to update profile.');
    } finally {
      setProfileBusy(false);
    }
  };

  const handlePrefsSubmit = async (e) => {
    e.preventDefault();
    setPrefsError('');
    setPrefsMessage('');
    setPrefsBusy(true);

    try {
      const payload = {
        preferences: {
          defaultPaymentMethod: prefsForm.defaultPaymentMethod,
          inAppNotifications: Boolean(prefsForm.inAppNotifications),
          emailNotifications: Boolean(prefsForm.emailNotifications),
          preferredSeatType: prefsForm.preferredSeatType,
        },
      };
      const res = await updateMyProfile(payload);
      await refreshUser();
      setPrefsMessage(res?.message || 'Preferences saved successfully.');
    } catch (err) {
      setPrefsError(err.message || 'Failed to update preferences.');
    } finally {
      setPrefsBusy(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordMessage('');

    if (!passwordForm.currentPassword) {
      setPasswordError('Please enter your current password.');
      return;
    }
    if (passwordForm.newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters long.');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    if (passwordForm.newPassword === passwordForm.currentPassword) {
      setPasswordError('New password must differ from your current password.');
      return;
    }

    setPasswordBusy(true);
    try {
      const res = await changeMyPassword({
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      await refreshUser();
      bumpSession();
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPasswordMessage(res?.message || 'Password updated successfully.');
    } catch (err) {
      setPasswordError(err.message || 'Failed to change password.');
    } finally {
      setPasswordBusy(false);
    }
  };

  const roleSummary = accountState.roleSummary;

  return (
    <main className="page-container">
      <div className="dashboard-stack">
        <section className="panel">
          <div className="health-header">
            <div>
              <span className="eyebrow">Account</span>
              <h1>Settings</h1>
              <p className="muted-text">
                Manage your profile, password, and preferences.
              </p>
            </div>
            <Link to={getDashboardPathForRole(user?.role)} className="secondary-button small">
              Back to Dashboard
            </Link>
          </div>

          {accountState.loading && (
            <div className="status-box status-loading">
              <strong>Loading account information...</strong>
            </div>
          )}

          {!accountState.loading && accountState.error && (
            <div className="alert alert-error" role="alert">
              {accountState.error}
            </div>
          )}

          {!accountState.loading && !accountState.error && roleSummary && (
            <div className="profile-card">
              <dl className="status-details">
                <div>
                  <dt>Email (Login ID)</dt>
                  <dd>{user?.email}</dd>
                </div>
                <div>
                  <dt>Account Role</dt>
                  <dd>{ROLE_LABELS[user?.role] || user?.role}</dd>
                </div>
                {user?.role === ROLES.DRIVER && roleSummary.verificationStatus && (
                  <>
                    <div>
                      <dt>Driver Verification</dt>
                      <dd>{roleSummary.verificationStatus}</dd>
                    </div>
                    <div>
                      <dt>Driver Rating</dt>
                      <dd>
                        {roleSummary.ratingCount > 0
                          ? `★ ${Number(roleSummary.ratingAverage).toFixed(2)} (${roleSummary.ratingCount})`
                          : 'No ratings yet'}
                      </dd>
                    </div>
                  </>
                )}
                {user?.role === ROLES.BUS_OPERATOR && roleSummary.companyName && (
                  <>
                    <div>
                      <dt>Company Name</dt>
                      <dd>{roleSummary.companyName}</dd>
                    </div>
                    <div>
                      <dt>Operator Verification</dt>
                      <dd>{roleSummary.verificationStatus}</dd>
                    </div>
                  </>
                )}
              </dl>
            </div>
          )}
        </section>

        <div className="dashboard-columns">
          <section className="panel" aria-labelledby="profile-settings-heading">
            <span className="eyebrow">Profile</span>
            <h2 id="profile-settings-heading">Personal Details</h2>
            <p className="muted-text">Update your display name and phone number.</p>

            {profileError && (
              <div className="alert alert-error" role="alert">
                {profileError}
              </div>
            )}
            {profileMessage && (
              <div className="alert alert-success" role="status">
                {profileMessage}
              </div>
            )}

            <form className="auth-form" onSubmit={handleProfileSubmit} noValidate>
              <div className="field">
                <label htmlFor="settings-name">Full Name</label>
                <input
                  id="settings-name"
                  type="text"
                  value={profileForm.name}
                  onChange={(e) => setProfileForm((p) => ({ ...p, name: e.target.value }))}
                  disabled={profileBusy}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="settings-phone">Phone Number</label>
                <input
                  id="settings-phone"
                  type="tel"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                  disabled={profileBusy}
                  required
                />
              </div>

              <button type="submit" className="primary-button" disabled={profileBusy}>
                {profileBusy ? 'Saving Profile...' : 'Save Profile'}
              </button>
            </form>
          </section>

          <section className="panel" aria-labelledby="password-settings-heading">
            <span className="eyebrow">Security</span>
            <h2 id="password-settings-heading">Change Password</h2>
            <p className="muted-text">Minimum 8 characters.</p>

            {passwordError && (
              <div className="alert alert-error" role="alert">
                {passwordError}
              </div>
            )}
            {passwordMessage && (
              <div className="alert alert-success" role="status">
                {passwordMessage}
              </div>
            )}

            <form className="auth-form" onSubmit={handlePasswordSubmit} noValidate>
              <div className="field">
                <label htmlFor="current-password">Current Password</label>
                <input
                  id="current-password"
                  type="password"
                  autoComplete="current-password"
                  value={passwordForm.currentPassword}
                  onChange={(e) =>
                    setPasswordForm((p) => ({ ...p, currentPassword: e.target.value }))
                  }
                  disabled={passwordBusy}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="new-password">New Password</label>
                <input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  value={passwordForm.newPassword}
                  onChange={(e) => setPasswordForm((p) => ({ ...p, newPassword: e.target.value }))}
                  disabled={passwordBusy}
                  required
                />
              </div>

              <div className="field">
                <label htmlFor="confirm-new-password">Confirm New Password</label>
                <input
                  id="confirm-new-password"
                  type="password"
                  autoComplete="new-password"
                  value={passwordForm.confirmPassword}
                  onChange={(e) =>
                    setPasswordForm((p) => ({ ...p, confirmPassword: e.target.value }))
                  }
                  disabled={passwordBusy}
                  required
                />
              </div>

              <button type="submit" className="primary-button" disabled={passwordBusy}>
                {passwordBusy ? 'Updating Password...' : 'Update Password'}
              </button>
            </form>
          </section>
        </div>

        <section className="panel" aria-labelledby="preferences-settings-heading">
          <span className="eyebrow">Preferences</span>
          <h2 id="preferences-settings-heading">Booking &amp; Alerts</h2>

          {prefsError && (
            <div className="alert alert-error" role="alert">
              {prefsError}
            </div>
          )}
          {prefsMessage && (
            <div className="alert alert-success" role="status">
              {prefsMessage}
            </div>
          )}

          <form className="auth-form" onSubmit={handlePrefsSubmit}>
            <div className="coord-grid">
              {user?.role === ROLES.RIDER && (
                <>
                  <div className="field">
                    <label htmlFor="pref-payment">Default Ride Payment Method</label>
                    <select
                      id="pref-payment"
                      value={prefsForm.defaultPaymentMethod}
                      onChange={(e) =>
                        setPrefsForm((p) => ({ ...p, defaultPaymentMethod: e.target.value }))
                      }
                      disabled={prefsBusy}
                    >
                      <option value="cash">Cash</option>
                      <option value="razorpay">Razorpay (Online)</option>
                    </select>
                  </div>

                  <div className="field">
                    <label htmlFor="pref-seat">Preferred Bus Seat Type</label>
                    <select
                      id="pref-seat"
                      value={prefsForm.preferredSeatType}
                      onChange={(e) =>
                        setPrefsForm((p) => ({ ...p, preferredSeatType: e.target.value }))
                      }
                      disabled={prefsBusy}
                    >
                      <option value="any">No Preference</option>
                      <option value="window">Window</option>
                      <option value="aisle">Aisle</option>
                      <option value="sleeper">Sleeper Berth</option>
                    </select>
                  </div>
                </>
              )}

              <div className="field">
                <label className="checkbox-inline" htmlFor="pref-inapp-notif">
                  <input
                    id="pref-inapp-notif"
                    type="checkbox"
                    checked={Boolean(prefsForm.inAppNotifications)}
                    onChange={(e) =>
                      setPrefsForm((p) => ({ ...p, inAppNotifications: e.target.checked }))
                    }
                    disabled={prefsBusy}
                  />{' '}
                  Enable in-app trip &amp; account alerts
                </label>
              </div>

              <div className="field">
                <label className="checkbox-inline" htmlFor="pref-email-notif">
                  <input
                    id="pref-email-notif"
                    type="checkbox"
                    checked={Boolean(prefsForm.emailNotifications)}
                    onChange={(e) =>
                      setPrefsForm((p) => ({ ...p, emailNotifications: e.target.checked }))
                    }
                    disabled={prefsBusy}
                  />{' '}
                  Enable email booking updates
                </label>
              </div>
            </div>

            <div className="action-row">
              <button type="submit" className="primary-button" disabled={prefsBusy}>
                {prefsBusy ? 'Saving Preferences...' : 'Save Preferences'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
