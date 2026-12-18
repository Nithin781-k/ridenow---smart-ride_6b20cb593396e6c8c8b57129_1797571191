import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { getDashboardPathForRole } from '../../utils/constants';

export function UnauthorizedPage() {
  const { user, isAuthenticated } = useAuth();

  return (
    <main className="page-center">
      <section className="panel auth-panel">
        <span className="eyebrow">403 • Access Restricted</span>
        <h1>Unauthorized</h1>
        <p className="muted-text">
          Your account role does not have permission to view this page.
        </p>
        <div className="action-row">
          <Link
            to={isAuthenticated && user ? getDashboardPathForRole(user.role) : '/'}
            className="primary-button"
          >
            Go to My Dashboard
          </Link>
        </div>
      </section>
    </main>
  );
}
