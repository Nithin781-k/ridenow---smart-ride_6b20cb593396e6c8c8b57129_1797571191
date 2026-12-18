import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { getDashboardPathForRole, ROLE_LABELS, ROLES } from '../../utils/constants';
import { IndiaMobilityMap } from '../../components/common/IndiaMobilityMap';
import {
  BikeIllustration,
  BusIllustration,
  CabIllustration,
} from '../../components/common/TransportIllustrations';

export function HomePage() {
  const { user, isAuthenticated } = useAuth();

  const canBookRide = isAuthenticated && user?.role === ROLES.RIDER;
  const rideCtaPath = canBookRide
    ? '/rider'
    : isAuthenticated
      ? getDashboardPathForRole(user?.role)
      : '/register';

  return (
    <main className="rf-landing">
      {/* Hero Section with Indian Map Preview */}
      <section className="rf-hero-section">
        <div className="rf-container rf-hero-grid">
          <div className="rf-hero-copy">
            <span className="rf-hero-badge">Indian Mobility Platform</span>
            <h1 className="rf-hero-title">
              Every Journey, <span className="rf-hero-title-highlight">One Flow.</span>
            </h1>
            <p className="rf-hero-desc">
              Book local bikes, autos, and city cabs with upfront fare estimates, or reserve
              intercity bus seats with interactive seat maps from one account.
            </p>

            <div className="rf-mode-pills" aria-label="Available RideFlow modes">
              <span className="rf-mode-pill rf-mode-pill--bike">Bike Rides</span>
              <span className="rf-mode-pill rf-mode-pill--cab">Cab &amp; Auto</span>
              <span className="rf-mode-pill rf-mode-pill--bus">Intercity Bus</span>
            </div>

            <div className="rf-preview-strip" aria-label="Sample intercity corridor">
              <div className="rf-preview-stop">
                <small>Sample Origin</small>
                <strong>Nellore</strong>
              </div>
              <span className="rf-preview-arrow" aria-hidden="true">
                &#8594;
              </span>
              <div className="rf-preview-stop">
                <small>Sample Destination</small>
                <strong>Chennai</strong>
              </div>
            </div>

            <div className="rf-hero-actions">
              {isAuthenticated && user ? (
                <>
                  <Link to={getDashboardPathForRole(user.role)} className="primary-button">
                    Open {ROLE_LABELS[user.role] || user.role} Dashboard
                  </Link>
                  <Link to="/buses" className="secondary-button">
                    Search Buses
                  </Link>
                </>
              ) : (
                <>
                  <Link to="/register" className="primary-button">
                    Create Account
                  </Link>
                  <Link to="/buses" className="dark-button">
                    Search Buses
                  </Link>
                  <Link to="/login" className="secondary-button">
                    Sign In
                  </Link>
                </>
              )}
            </div>
          </div>

          <IndiaMobilityMap />
        </div>
      </section>

      {/* Three Transportation Modes: Bike + Cab + Bus */}
      <section className="rf-section" aria-labelledby="services-heading">
        <div className="rf-container">
          <div className="rf-section-head">
            <span className="eyebrow">Mobility Modes</span>
            <h2 id="services-heading">Bike, Cab &amp; Bus in One Account</h2>
            <p className="muted-text">
              Choose city rides with calculated distance fares or browse scheduled intercity
              buses with live seat availability.
            </p>
          </div>

          <div className="rf-services-grid">
            <article className="rf-service-card rf-service-card--bike">
              <div className="rf-service-card-top">
                <div className="rf-service-icon">
                  <BikeIllustration size={48} />
                </div>
                <span className="rf-service-badge rf-service-badge--bike">Bike</span>
              </div>
              <div className="rf-service-body">
                <h3>City Bike Rides</h3>
                <p className="muted-text">
                  Quick solo city commutes with upfront fare estimates and Cash or Razorpay
                  payment options.
                </p>
              </div>
              <Link to={rideCtaPath} className="rf-service-cta">
                {canBookRide ? 'Book a Bike →' : 'Book Bike →'}
              </Link>
            </article>

            <article className="rf-service-card rf-service-card--cab">
              <div className="rf-service-card-top">
                <div className="rf-service-icon">
                  <CabIllustration size={48} />
                </div>
                <span className="rf-service-badge rf-service-badge--cab">Cab &amp; Auto</span>
              </div>
              <div className="rf-service-body">
                <h3>City Cabs &amp; Autos</h3>
                <p className="muted-text">
                  Point-to-point urban rides with live trip status updates and pickup ETA
                  tracking.
                </p>
              </div>
              <Link to={rideCtaPath} className="rf-service-cta">
                {canBookRide ? 'Book a Cab →' : 'Book Cab →'}
              </Link>
            </article>

            <article className="rf-service-card rf-service-card--bus">
              <div className="rf-service-card-top">
                <div className="rf-service-icon">
                  <BusIllustration size={48} />
                </div>
                <span className="rf-service-badge rf-service-badge--bus">Bus</span>
              </div>
              <div className="rf-service-body">
                <h3>Intercity Buses</h3>
                <p className="muted-text">
                  Browse routes publicly, select seats on interactive layouts with 5-minute
                  holds, and confirm online.
                </p>
              </div>
              <Link to="/buses" className="rf-service-cta">
                Search Buses &#8594;
              </Link>
            </article>
          </div>
        </div>
      </section>

      {/* How RideFlow Works + Clear Next Action */}
      <section className="rf-section rf-section--surface" aria-labelledby="how-it-works-heading">
        <div className="rf-container">
          <div className="rf-section-head">
            <span className="eyebrow">How It Works</span>
            <h2 id="how-it-works-heading">Simple Booking from Start to Arrival</h2>
            <p className="muted-text">
              Every trip follows clear upfront pricing, role-verified partners, and tracked
              booking records.
            </p>
          </div>

          <div className="rf-steps-grid">
            <article className="rf-step-card">
              <span className="rf-step-num" aria-hidden="true">
                01
              </span>
              <h3>Estimate or Search</h3>
              <p className="muted-text">
                Check Bike, Auto, or Cab fare estimates before requesting, or search public
                intercity bus schedules without signing in.
              </p>
            </article>

            <article className="rf-step-card">
              <span className="rf-step-num" aria-hidden="true">
                02
              </span>
              <h3>Confirm Your Trip</h3>
              <p className="muted-text">
                Place a 5-minute hold on preferred bus seats and pay via Razorpay, or book a
                local ride with Cash or online payment.
              </p>
            </article>

            <article className="rf-step-card">
              <span className="rf-step-num" aria-hidden="true">
                03
              </span>
              <h3>Track &amp; Manage</h3>
              <p className="muted-text">
                Monitor active ride progress, view booking codes and receipts, rate completed
                rides, or reach support from your dashboard.
              </p>
            </article>
          </div>

          <div className="rf-cta-band">
            <div className="rf-cta-band-copy">
              <h3>
                {canBookRide
                  ? 'Ready to book your next ride or partner with RideFlow?'
                  : isAuthenticated && user
                    ? `Signed in as ${user.name || ROLE_LABELS[user.role] || user.role}`
                    : 'Ready to get moving with RideFlow?'}
              </h3>
              <p className="muted-text">
                {canBookRide
                  ? 'Open your Rider Dashboard to book a ride, or apply to become a verified Driver or Bus Operator.'
                  : isAuthenticated
                    ? 'Jump straight to your dashboard or explore public intercity bus schedules.'
                    : 'Browse bus schedules right away or create a Rider account to book rides and seats.'}
              </p>
            </div>

            <div className="rf-cta-band-actions">
              {canBookRide ? (
                <>
                  <Link to="/rider" className="primary-button">
                    Rider Dashboard
                  </Link>
                  <Link to="/driver/apply" className="secondary-button">
                    Drive with RideFlow
                  </Link>
                  <Link to="/operator/apply" className="secondary-button">
                    Become Bus Operator
                  </Link>
                </>
              ) : isAuthenticated && user ? (
                <>
                  <Link to={getDashboardPathForRole(user.role)} className="primary-button">
                    Open {ROLE_LABELS[user.role] || user.role} Dashboard
                  </Link>
                  <Link to="/buses" className="secondary-button">
                    Browse Buses
                  </Link>
                </>
              ) : (
                <>
                  <Link to="/register" className="primary-button">
                    Get Started
                  </Link>
                  <Link to="/buses" className="secondary-button">
                    Browse Buses
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
