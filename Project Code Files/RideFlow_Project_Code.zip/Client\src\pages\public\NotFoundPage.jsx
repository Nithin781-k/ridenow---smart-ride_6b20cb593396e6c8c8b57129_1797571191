import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <main className="page-center">
      <section className="panel auth-panel">
        <span className="eyebrow">404 • Not Found</span>
        <h1>Page Not Found</h1>
        <p className="muted-text">The page you requested does not exist.</p>
        <div className="action-row">
          <Link to="/" className="primary-button">
            Back to Home
          </Link>
        </div>
      </section>
    </main>
  );
}
