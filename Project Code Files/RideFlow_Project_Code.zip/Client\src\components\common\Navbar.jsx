import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { getDashboardPathForRole, ROLE_LABELS, ROLES } from '../../utils/constants';
import { NotificationBell } from './NotificationBell';
import { RideFlowLogo } from './RideFlowLogo';

export function Navbar() {
  const { user, isAuthenticated, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  const closeMenu = () => setMenuOpen(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    closeMenu();
    try {
      await logout();
      navigate('/login', { replace: true });
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <header className="navbar">
      <div className="navbar-inner">
        <Link to="/" className="brand" aria-label="RideFlow Home" onClick={closeMenu}>
          <RideFlowLogo variant="compact" size="md" />
        </Link>

        <button
          type="button"
          className="nav-toggle"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-controls="primary-navigation"
          aria-label="Toggle navigation menu"
        >
          {menuOpen ? '✕' : '☰'}
        </button>

        <nav
          id="primary-navigation"
          className={`nav-links ${menuOpen ? 'is-open' : ''}`}
          aria-label="Main navigation"
        >
          {!isAuthenticated && (
            <>
              <NavLink to="/buses" className="nav-link" onClick={closeMenu}>
                Search Buses
              </NavLink>
              <NavLink to="/login" className="nav-link" onClick={closeMenu}>
                Sign In
              </NavLink>
              <Link to="/register" className="nav-button" onClick={closeMenu}>
                Create Account
              </Link>
            </>
          )}

          {isAuthenticated && user && (
            <>
              <NavLink
                to={getDashboardPathForRole(user.role)}
                className="nav-link"
                onClick={closeMenu}
              >
                {ROLE_LABELS[user.role] || user.role} Dashboard
              </NavLink>
              {user.role === ROLES.RIDER && (
                <>
                  <NavLink to="/buses" className="nav-link" onClick={closeMenu}>
                    Buses
                  </NavLink>
                  <NavLink to="/driver/apply" className="nav-link" onClick={closeMenu}>
                    Drive
                  </NavLink>
                  <NavLink to="/operator/apply" className="nav-link" onClick={closeMenu}>
                    Bus Operator
                  </NavLink>
                </>
              )}
              <NavLink to="/support" className="nav-link" onClick={closeMenu}>
                Support
              </NavLink>
              <NavLink to="/settings" className="nav-link" onClick={closeMenu}>
                Settings
              </NavLink>
              <NotificationBell />
              <span className="nav-user" title={user.name}>
                {user.name}
              </span>
              <button
                type="button"
                className="nav-button secondary"
                onClick={handleLogout}
                disabled={loggingOut}
              >
                {loggingOut ? 'Signing out...' : 'Logout'}
              </button>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
