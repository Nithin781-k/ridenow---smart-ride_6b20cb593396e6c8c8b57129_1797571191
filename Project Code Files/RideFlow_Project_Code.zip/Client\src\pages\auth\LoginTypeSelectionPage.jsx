import { Link } from 'react-router-dom';
import { RideFlowLogo } from '../../components/common/RideFlowLogo';
import { IndiaMobilityMap } from '../../components/common/IndiaMobilityMap';

export function LoginTypeSelectionPage() {
  return (
    <main className="rf-auth-page">
      <div className="rf-auth-shell">
        <aside className="rf-auth-showcase" aria-label="RideFlow portal information">
          <div className="rf-auth-showcase-head">
            <RideFlowLogo variant="full" size="md" />
            <h2>Every ride. One account.</h2>
            <p className="muted-text">
              Sign in to book rides, manage trips, or operate bus routes.
            </p>
          </div>

          <IndiaMobilityMap compact />

          <ul className="rf-auth-highlights">
            <li>
              <span className="rf-check-badge" aria-hidden="true">
                &#10003;
              </span>
              <span>Role-verified access for Riders, Drivers, and Bus Operators</span>
            </li>
            <li>
              <span className="rf-check-badge" aria-hidden="true">
                &#10003;
              </span>
              <span>Dedicated portal for platform Administrators</span>
            </li>
          </ul>
        </aside>

        <section className="rf-auth-card" aria-labelledby="login-select-heading">
          <div className="rf-back-row">
            <Link to="/" className="secondary-button small">
              &larr; Back to Home
            </Link>
          </div>

          <div>
            <span className="eyebrow">Sign In</span>
            <h1 id="login-select-heading">How would you like to log in?</h1>
          </div>

          <div className="rf-login-options" role="group" aria-label="Login type options">
            <Link to="/login/user" className="rf-login-option rf-login-option--user">
              <div className="rf-login-option-top">
                <span className="rf-mode-pill rf-mode-pill--bike">Rider &bull; Driver &bull; Operator</span>
                <span className="rf-login-option-arrow" aria-hidden="true">
                  &rarr;
                </span>
              </div>
              <h2>User Login</h2>
              <p className="muted-text">For Rider, Driver, and Bus Operator accounts.</p>
              <span className="rf-login-option-cta">Continue to User Login</span>
            </Link>

            <Link to="/login/admin" className="rf-login-option rf-login-option--admin">
              <div className="rf-login-option-top">
                <span className="rf-mode-pill rf-mode-pill--cab">Restricted</span>
                <span className="rf-login-option-arrow" aria-hidden="true">
                  &rarr;
                </span>
              </div>
              <h2>Admin Login</h2>
              <p className="muted-text">For existing Admin accounts only.</p>
              <span className="rf-login-option-cta">Continue to Admin Login</span>
            </Link>
          </div>

          <div className="rf-role-note">
            Public registration creates a Rider account only. Want to drive or operate buses? Apply
            after signing up.
          </div>

          <div className="rf-auth-links">
            <p className="auth-footer">
              New to RideFlow? <Link to="/register">Create a rider account</Link>
            </p>
            <p className="auth-footer">
              Looking for bus routes? <Link to="/buses">Browse public schedules</Link>
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
