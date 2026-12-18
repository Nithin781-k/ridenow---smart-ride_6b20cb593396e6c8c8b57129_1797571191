import { Link } from 'react-router-dom';
import { RideFlowLogo } from './RideFlowLogo';
import { useAuth } from '../../hooks/useAuth';
import { getDashboardPathForRole } from '../../utils/constants';

export function Footer() {
  const { user, isAuthenticated } = useAuth();

  return (
    <footer className="rf-footer">
      <div className="rf-container rf-footer-inner">
        <RideFlowLogo variant="compact" size="sm" />
        <p className="rf-footer-copy">
          Bike &middot; Cab &middot; Bus mobility across India.
        </p>
        <nav className="rf-footer-links" aria-label="Footer navigation">
          <Link to="/buses">Search Buses</Link>
          {isAuthenticated && user ? (
            <>
              <Link to={getDashboardPathForRole(user.role)}>My Dashboard</Link>
              <Link to="/support">Support</Link>
              <Link to="/settings">Settings</Link>
            </>
          ) : (
            <>
              <Link to="/login">Sign In</Link>
              <Link to="/register">Create Account</Link>
            </>
          )}
        </nav>
      </div>
    </footer>
  );
}
