import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth';
import { ROLES } from '../../utils/constants';
import {
  cancelBusBooking,
  getMyBusBookings,
  getPublicScheduleDetails,
  holdBusSeats,
  searchBusSchedules,
} from '../../services/busBookingService';
import {
  createRazorpayOrder,
  recordRazorpayFailure,
  verifyRazorpayPayment,
} from '../../services/paymentService';
import { openRazorpayCheckout } from '../../utils/razorpayCheckout';
import { InteractiveSeatMap } from './InteractiveSeatMap';
import { HoldCountdownTimer } from './HoldCountdownTimer';

const BOOKING_STATUS_FILTERS = ['', 'pending_payment', 'confirmed', 'expired', 'cancelled'];

function formatInr(amount) {
  if (typeof amount !== 'number' || Number.isNaN(amount)) return '—';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

function getTodayDateString() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function BusBookingWorkflow() {
  const { user, isAuthenticated } = useAuth();
  const isRider = isAuthenticated && user?.role === ROLES.RIDER;

  // Search state
  const [searchForm, setSearchForm] = useState({
    origin: '',
    destination: '',
    date: getTodayDateString(),
  });
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [schedules, setSchedules] = useState([]);

  // Selected schedule + seat selection state
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [selectedSchedule, setSelectedSchedule] = useState(null);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [passengersBySeat, setPassengersBySeat] = useState({});
  const [boardingPoint, setBoardingPoint] = useState('');
  const [droppingPoint, setDroppingPoint] = useState('');

  // Active hold / confirmation / errors
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [bookingSuccess, setBookingSuccess] = useState('');
  const [activeBooking, setActiveBooking] = useState(null);

  // My Bus Bookings state (for authenticated Riders)
  const [historyFilter, setHistoryFilter] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [historyState, setHistoryState] = useState({
    loading: false,
    bookings: [],
    pagination: { page: 1, limit: 5, total: 0, totalPages: 1 },
    error: '',
  });
  const [historyActionId, setHistoryActionId] = useState('');

  const loadBookings = useCallback(
    async (pageVal, statusVal, signal) => {
      if (!isRider) return;
      try {
        const res = await getMyBusBookings({
          status: statusVal,
          page: pageVal,
          limit: 5,
          signal,
        });
        if (signal?.aborted) return;
        setHistoryState({
          loading: false,
          bookings: res?.data?.bookings || [],
          pagination: res?.data?.pagination || {
            page: pageVal,
            limit: 5,
            total: 0,
            totalPages: 1,
          },
          error: '',
        });
      } catch (err) {
        if (err.name === 'AbortError' || signal?.aborted) return;
        setHistoryState((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Failed to load bus bookings.',
        }));
      }
    },
    [isRider]
  );

  useEffect(() => {
    if (!isRider) return undefined;
    const controller = new AbortController();
    getMyBusBookings({
      status: historyFilter,
      page: historyPage,
      limit: 5,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setHistoryState({
          loading: false,
          bookings: res?.data?.bookings || [],
          pagination: res?.data?.pagination || {
            page: historyPage,
            limit: 5,
            total: 0,
            totalPages: 1,
          },
          error: '',
        });
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        setHistoryState((prev) => ({
          ...prev,
          loading: false,
          error: err.message || 'Failed to load bus bookings.',
        }));
      });

    return () => controller.abort();
  }, [isRider, historyFilter, historyPage]);

  const handleSearchSubmit = async (event) => {
    event.preventDefault();
    if (searching) return;

    setSearchError('');
    const origin = searchForm.origin.trim();
    const destination = searchForm.destination.trim();

    if (origin.length < 2 || destination.length < 2) {
      setSearchError('Enter both origin and destination cities (at least 2 characters).');
      return;
    }
    if (origin.toLowerCase() === destination.toLowerCase()) {
      setSearchError('Destination city must differ from origin city.');
      return;
    }
    if (!searchForm.date) {
      setSearchError('Please select a travel date.');
      return;
    }

    setSearching(true);
    try {
      const response = await searchBusSchedules({
        origin,
        destination,
        date: searchForm.date,
      });
      setSchedules(response?.data?.schedules || []);
      setHasSearched(true);
      setSelectedSchedule(null);
      setSelectedSeats([]);
    } catch (err) {
      setSearchError(err.message || 'Failed to search buses.');
    } finally {
      setSearching(false);
    }
  };

  const openScheduleSeats = async (scheduleId) => {
    setLoadingDetails(true);
    setBookingError('');
    setBookingSuccess('');
    try {
      const response = await getPublicScheduleDetails(scheduleId);
      const details = response?.data?.schedule || null;
      setSelectedSchedule(details);
      setSelectedSeats([]);
      setPassengersBySeat({});

      const firstBoarding =
        details?.route?.boardingPoints?.[0]?.name || details?.route?.originCity || '';
      const firstDropping =
        details?.route?.droppingPoints?.[0]?.name || details?.route?.destinationCity || '';
      setBoardingPoint(firstBoarding);
      setDroppingPoint(firstDropping);
    } catch (err) {
      setBookingError(err.message || 'Failed to load schedule seat map.');
    } finally {
      setLoadingDetails(false);
    }
  };

  const handleToggleSeat = (seatNumber) => {
    setBookingError('');
    setSelectedSeats((prev) => {
      if (prev.includes(seatNumber)) {
        return prev.filter((s) => s !== seatNumber);
      }
      if (prev.length >= 6) {
        setBookingError('You can select at most 6 seats per booking.');
        return prev;
      }
      return [...prev, seatNumber];
    });

    setPassengersBySeat((prev) => {
      if (prev[seatNumber]) return prev;
      return {
        ...prev,
        [seatNumber]: { name: '', age: '', gender: 'male' },
      };
    });
  };

  const updatePassengerField = (seatNumber, field, value) => {
    setBookingError('');
    setPassengersBySeat((prev) => ({
      ...prev,
      [seatNumber]: {
        ...(prev[seatNumber] || { name: '', age: '', gender: 'male' }),
        [field]: value,
      },
    }));
  };

  const handleHoldSeats = async (event) => {
    event.preventDefault();
    if (bookingBusy || !selectedSchedule || !isRider) return;

    setBookingError('');
    setBookingSuccess('');

    if (selectedSeats.length === 0) {
      setBookingError('Please select at least 1 available seat.');
      return;
    }

    const passengers = [];
    for (const seatNumber of selectedSeats) {
      const p = passengersBySeat[seatNumber] || {};
      const cleanName = (p.name || '').trim();
      const ageNum = Number(p.age);
      if (cleanName.length < 2) {
        setBookingError(`Enter full name (at least 2 characters) for seat ${seatNumber}.`);
        return;
      }
      if (!Number.isInteger(ageNum) || ageNum < 1 || ageNum > 120) {
        setBookingError(`Enter a valid age (1–120) for seat ${seatNumber}.`);
        return;
      }
      passengers.push({
        name: cleanName,
        age: ageNum,
        gender: p.gender || 'male',
        seatNumber,
      });
    }

    if (!boardingPoint || !droppingPoint) {
      setBookingError('Please select valid boarding and dropping points.');
      return;
    }

    setBookingBusy(true);
    try {
      const response = await holdBusSeats({
        scheduleId: selectedSchedule.id,
        seatNumbers: selectedSeats,
        passengers,
        boardingPoint,
        droppingPoint,
      });
      const heldBooking = response?.data?.booking || null;
      setActiveBooking(heldBooking);
      setSelectedSeats([]);
      setBookingSuccess(
        response?.message || 'Seats reserved for 5 minutes! Confirm below to issue your ticket.'
      );
      await Promise.all([
        openScheduleSeats(selectedSchedule.id),
        loadBookings(1, historyFilter),
      ]);
      setHistoryPage(1);
    } catch (err) {
      setBookingError(err.message || 'Unable to hold selected seats.');
      if (err.status === 409 && selectedSchedule?.id) {
        await openScheduleSeats(selectedSchedule.id);
      }
    } finally {
      setBookingBusy(false);
    }
  };

  const handlePayWithRazorpay = async (bookingId) => {
    if (bookingBusy) return;
    setBookingBusy(true);
    setBookingError('');
    setBookingSuccess('');

    try {
      const orderRes = await createRazorpayOrder({
        bookingType: 'bus_booking',
        bookingId,
      });
      const order = orderRes?.data?.order;
      if (!order) {
        throw new Error('Unable to initialize Razorpay payment order.');
      }

      setBookingSuccess('Opening Razorpay checkout. Complete payment to confirm your seats...');

      await openRazorpayCheckout({
        order,
        prefill: {
          name: user?.name || '',
          email: user?.email || '',
          contact: user?.phone || '',
        },
        onVerifiedPayload: async (payload) => {
          try {
            setBookingSuccess('Verifying payment signature with server...');
            const verifyRes = await verifyRazorpayPayment(payload);
            const verifiedPayment = verifyRes?.data?.payment;
            const confirmedBooking = verifyRes?.data?.booking;
            if (confirmedBooking && activeBooking?.id === bookingId) {
              setActiveBooking({
                ...activeBooking,
                status: confirmedBooking.status,
                holdExpiresAt: confirmedBooking.holdExpiresAt,
                payment: verifiedPayment || null,
              });
            }
            setBookingSuccess(
              `Payment verified (${verifiedPayment?.razorpayPaymentId || ''}) and ticket confirmed!`
            );
          } catch (verifyErr) {
            setBookingError(verifyErr.message || 'Payment verification failed.');
            setBookingSuccess('');
          } finally {
            await Promise.all([
              loadBookings(historyPage, historyFilter),
              selectedSchedule?.id ? openScheduleSeats(selectedSchedule.id) : Promise.resolve(),
            ]);
            setBookingBusy(false);
          }
        },
        onFailed: async (failure) => {
          try {
            await recordRazorpayFailure(failure);
          } catch {
            // Keep UI responsive even if failure log call fails
          }
          setBookingSuccess('');
          setBookingError(failure.reason || 'Payment failed. You can retry while your hold is active.');
          await loadBookings(historyPage, historyFilter);
          setBookingBusy(false);
        },
        onDismiss: () => {
          setBookingSuccess('');
          setBookingError(
            'Checkout closed before payment completion. Your seats remain held until the 5-minute timer expires.'
          );
          setBookingBusy(false);
        },
      });
    } catch (err) {
      setBookingSuccess('');
      setBookingError(err.message || 'Could not start Razorpay checkout.');
      await loadBookings(historyPage, historyFilter);
      if (activeBooking?.id === bookingId && err.status === 410) {
        setActiveBooking((prev) =>
          prev ? { ...prev, status: 'expired', holdExpiresAt: null } : prev
        );
      }
      setBookingBusy(false);
    }
  };

  const handleCancelBooking = async (booking) => {
    if (
      !window.confirm(
        `Cancel bus booking ${booking.bookingCode} (${booking.seatNumbers.join(', ')}) and release seats?`
      )
    ) {
      return;
    }

    setHistoryActionId(booking.id);
    setBookingError('');
    setBookingSuccess('');

    try {
      const response = await cancelBusBooking(booking.id);
      const updated = response?.data?.booking || null;
      if (activeBooking?.id === booking.id && updated) {
        setActiveBooking(updated);
      }
      setBookingSuccess(response?.message || 'Booking cancelled and seats released.');
      await Promise.all([
        loadBookings(historyPage, historyFilter),
        selectedSchedule?.id ? openScheduleSeats(selectedSchedule.id) : Promise.resolve(),
      ]);
    } catch (err) {
      setBookingError(err.message || 'Could not cancel bus booking.');
      await loadBookings(historyPage, historyFilter);
    } finally {
      setHistoryActionId('');
    }
  };

  const boardingOptions =
    selectedSchedule?.route?.boardingPoints?.length > 0
      ? selectedSchedule.route.boardingPoints.map((s) => s.name)
      : selectedSchedule?.route?.originCity
        ? [selectedSchedule.route.originCity]
        : [];

  const droppingOptions =
    selectedSchedule?.route?.droppingPoints?.length > 0
      ? selectedSchedule.route.droppingPoints.map((s) => s.name)
      : selectedSchedule?.route?.destinationCity
        ? [selectedSchedule.route.destinationCity]
        : [];

  return (
    <div className="dashboard-container">
      {/* BUS SEARCH */}
      <section className="panel">
        <span className="eyebrow">Intercity Bus</span>
        <h2>Search Available Buses</h2>
        <p className="muted-text">
          Search verified operator schedules by city and travel date.
        </p>

        {searchError && (
          <div className="alert alert-error" role="alert">
            {searchError}
          </div>
        )}

        <form className="auth-form" onSubmit={handleSearchSubmit} noValidate>
          <div className="search-bar-grid">
            <div className="field">
              <label htmlFor="bus-search-origin">Origin City</label>
              <input
                id="bus-search-origin"
                type="text"
                placeholder="Bengaluru"
                value={searchForm.origin}
                onChange={(e) => setSearchForm((p) => ({ ...p, origin: e.target.value }))}
                disabled={searching}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="bus-search-dest">Destination City</label>
              <input
                id="bus-search-dest"
                type="text"
                placeholder="Mysuru"
                value={searchForm.destination}
                onChange={(e) => setSearchForm((p) => ({ ...p, destination: e.target.value }))}
                disabled={searching}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="bus-search-date">Travel Date</label>
              <input
                id="bus-search-date"
                type="date"
                min={getTodayDateString()}
                value={searchForm.date}
                onChange={(e) => setSearchForm((p) => ({ ...p, date: e.target.value }))}
                disabled={searching}
                required
              />
            </div>

            <button type="submit" className="primary-button" disabled={searching}>
              {searching ? 'Searching...' : 'Search Buses'}
            </button>
          </div>
        </form>

        {hasSearched && !searching && schedules.length === 0 && (
          <div className="status-box">
            <strong>No buses found</strong>
            <p className="muted-text">
              No scheduled buses match {searchForm.origin} &rarr; {searchForm.destination} on{' '}
              {searchForm.date}.
            </p>
          </div>
        )}

        {schedules.length > 0 && (
          <ul className="ride-list">
            {schedules.map((sched) => (
              <li key={sched.id} className="ride-item">
                <div className="ride-item-top">
                  <strong>
                    {sched.operator?.companyName || 'Bus Operator'} — {sched.bus?.busName} (
                    <code>{sched.bus?.busNumber}</code>)
                  </strong>
                  <span className="vehicle-pill">{sched.bus?.busType}</span>
                </div>
                <p className="ride-route">
                  {sched.route?.originCity} &rarr; {sched.route?.destinationCity} •{' '}
                  {sched.route?.distanceKm} km ({sched.route?.estimatedDurationMinutes} min)
                </p>
                <div className="ride-meta">
                  <span>Departs: {new Date(sched.departureTime).toLocaleString()}</span>
                  <span>Arrives: {new Date(sched.arrivalTime).toLocaleString()}</span>
                  <strong>{formatInr(sched.baseFare)} / seat</strong>
                  <span>
                    {sched.availableSeatsCount} / {sched.totalSeats} seats left
                  </span>
                </div>
                <div className="action-row">
                  <button
                    type="button"
                    className="primary-button small"
                    onClick={() => openScheduleSeats(sched.id)}
                    disabled={loadingDetails || sched.availableSeatsCount === 0}
                  >
                    {sched.availableSeatsCount === 0
                      ? 'Sold Out'
                      : selectedSchedule?.id === sched.id
                        ? 'Refresh Seat Map'
                        : 'Select Seats'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {bookingError && (
        <div className="alert alert-error" role="alert">
          {bookingError}
        </div>
      )}
      {bookingSuccess && (
        <div className="alert alert-success" role="status">
          {bookingSuccess}
        </div>
      )}

      {/* ACTIVE HOLD / CONFIRMATION BANNER */}
      {activeBooking && (
        <section className="panel">
          <div className="ride-item-top">
            <div>
              <span className="eyebrow">Reservation Details</span>
              <h2>Ticket {activeBooking.bookingCode}</h2>
            </div>
            <div className="action-row">
              {activeBooking.status === 'pending_payment' && activeBooking.holdExpiresAt && (
                <HoldCountdownTimer
                  expiresAt={activeBooking.holdExpiresAt}
                  onExpire={() => {
                    loadBookings(historyPage, historyFilter);
                    if (selectedSchedule?.id) openScheduleSeats(selectedSchedule.id);
                  }}
                />
              )}
              <span className={`status-pill status-${activeBooking.status}`}>
                {activeBooking.status}
              </span>
            </div>
          </div>

          <dl className="status-details">
            <div>
              <dt>Seats</dt>
              <dd>{activeBooking.seatNumbers?.join(', ')}</dd>
            </div>
            <div>
              <dt>Total Amount</dt>
              <dd>{formatInr(activeBooking.totalAmount)}</dd>
            </div>
            <div>
              <dt>Boarding Point</dt>
              <dd>{activeBooking.boardingPoint}</dd>
            </div>
            <div>
              <dt>Dropping Point</dt>
              <dd>{activeBooking.droppingPoint}</dd>
            </div>
          </dl>

          {activeBooking.status === 'pending_payment' && (
            <div className="action-row">
              <button
                type="button"
                className="primary-button"
                onClick={() => handlePayWithRazorpay(activeBooking.id)}
                disabled={bookingBusy}
              >
                {bookingBusy ? 'Processing Payment...' : 'Pay & Confirm with Razorpay'}
              </button>
              <button
                type="button"
                className="secondary-button"
                onClick={() => handleCancelBooking(activeBooking)}
                disabled={bookingBusy || historyActionId === activeBooking.id}
              >
                Cancel Hold
              </button>
            </div>
          )}
        </section>
      )}

      {/* SEAT SELECTION & PASSENGER DETAILS */}
      {loadingDetails && (
        <section className="panel">
          <p className="muted-text">Loading bus seat layout...</p>
        </section>
      )}

      {!loadingDetails && selectedSchedule && (
        <section className="panel">
          <div className="health-header">
            <div>
              <span className="eyebrow">Seat Selection</span>
              <h2>
                {selectedSchedule.route?.originCity} &rarr;{' '}
                {selectedSchedule.route?.destinationCity}
              </h2>
              <p className="muted-text">
                {selectedSchedule.bus?.busName} ({selectedSchedule.bus?.busNumber}) •{' '}
                {formatInr(selectedSchedule.baseFare)} per seat •{' '}
                {selectedSchedule.availableSeatsCount} seats available
              </p>
            </div>
            <button
              type="button"
              className="secondary-button small"
              onClick={() => openScheduleSeats(selectedSchedule.id)}
            >
              Refresh Seats
            </button>
          </div>

          <InteractiveSeatMap
            seats={selectedSchedule.seats}
            selectedSeats={selectedSeats}
            onToggleSeat={handleToggleSeat}
            disabled={bookingBusy}
          />

          {!isAuthenticated && (
            <div className="status-box">
              <strong>Sign in to reserve seats</strong>
              <p className="muted-text">
                Sign in with a Rider account to hold seats for 5 minutes and confirm tickets.
              </p>
              <div className="action-row">
                <Link to="/login" className="primary-button small">
                  Sign In to Book
                </Link>
              </div>
            </div>
          )}

          {isAuthenticated && !isRider && (
            <div className="alert alert-error">
              Only Rider accounts can create bus bookings.
            </div>
          )}

          {isRider && selectedSeats.length > 0 && (
            <form className="auth-form" onSubmit={handleHoldSeats} noValidate>
              <h3>
                Selected Seats ({selectedSeats.join(', ')}) — Total:{' '}
                {formatInr(selectedSchedule.baseFare * selectedSeats.length)}
              </h3>

              <div className="coord-row">
                <div className="field">
                  <label htmlFor="bk-boarding">Boarding Point</label>
                  <select
                    id="bk-boarding"
                    value={boardingPoint}
                    onChange={(e) => setBoardingPoint(e.target.value)}
                    disabled={bookingBusy}
                  >
                    {boardingOptions.map((stop) => (
                      <option key={stop} value={stop}>
                        {stop}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="field">
                  <label htmlFor="bk-dropping">Dropping Point</label>
                  <select
                    id="bk-dropping"
                    value={droppingPoint}
                    onChange={(e) => setDroppingPoint(e.target.value)}
                    disabled={bookingBusy}
                  >
                    {droppingOptions.map((stop) => (
                      <option key={stop} value={stop}>
                        {stop}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedSeats.map((seat) => {
                const pax = passengersBySeat[seat] || { name: '', age: '', gender: 'male' };
                return (
                  <div key={seat} className="status-box">
                    <strong>Passenger for Seat {seat}</strong>
                    <div className="passenger-row">
                      <input
                        type="text"
                        placeholder="Passenger full name"
                        value={pax.name}
                        onChange={(e) => updatePassengerField(seat, 'name', e.target.value)}
                        disabled={bookingBusy}
                        required
                      />
                      <input
                        type="number"
                        min="1"
                        max="120"
                        placeholder="Age"
                        value={pax.age}
                        onChange={(e) => updatePassengerField(seat, 'age', e.target.value)}
                        disabled={bookingBusy}
                        required
                      />
                      <select
                        value={pax.gender}
                        onChange={(e) => updatePassengerField(seat, 'gender', e.target.value)}
                        disabled={bookingBusy}
                      >
                        <option value="male">Male</option>
                        <option value="female">Female</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                  </div>
                );
              })}

              <div className="action-row">
                <button type="submit" className="primary-button" disabled={bookingBusy}>
                  {bookingBusy ? 'Reserving Seats...' : 'Hold Seats for 5 Minutes'}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* MY BUS BOOKINGS */}
      {isRider && (
        <section className="panel">
          <div className="health-header">
            <div>
              <span className="eyebrow">Ticket History</span>
              <h2>My Bus Bookings</h2>
            </div>
            <div className="action-row">
              <div className="preset-row">
                {BOOKING_STATUS_FILTERS.map((st) => (
                  <button
                    key={st || 'all'}
                    type="button"
                    className={
                      historyFilter === st ? 'primary-button small' : 'secondary-button small'
                    }
                    onClick={() => {
                      setHistoryState((prev) => ({ ...prev, loading: true }));
                      setHistoryPage(1);
                      setHistoryFilter(st);
                    }}
                  >
                    {st ? st.replace('_', ' ').toUpperCase() : 'ALL'}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="secondary-button small"
                onClick={() => {
                  setHistoryState((prev) => ({ ...prev, loading: true }));
                  loadBookings(historyPage, historyFilter);
                }}
                disabled={historyState.loading}
              >
                Refresh
              </button>
            </div>
          </div>

          {historyState.loading && <p className="muted-text">Loading bus bookings...</p>}

          {!historyState.loading && historyState.error && (
            <div className="alert alert-error">{historyState.error}</div>
          )}

          {!historyState.loading && !historyState.error && historyState.bookings.length === 0 && (
            <div className="status-box">
              <strong>No bus bookings yet</strong>
              <p className="muted-text">
                Search a route above and reserve seats to see tickets here.
              </p>
            </div>
          )}

          {!historyState.loading && historyState.bookings.length > 0 && (
            <ul className="ride-list">
              {historyState.bookings.map((bk) => {
                const canConfirm = bk.status === 'pending_payment';
                const canCancel = ['pending_payment', 'confirmed'].includes(bk.status);

                return (
                  <li key={bk.id} className="ride-item">
                    <div className="ride-item-top">
                      <strong>
                        <code>{bk.bookingCode}</code> — {bk.operator?.companyName || 'Bus Operator'}
                      </strong>
                      <div className="action-row">
                        {canConfirm && bk.holdExpiresAt && (
                          <HoldCountdownTimer
                            expiresAt={bk.holdExpiresAt}
                            onExpire={() => loadBookings(historyPage, historyFilter)}
                          />
                        )}
                        <span className={`status-pill status-${bk.status}`}>{bk.status}</span>
                      </div>
                    </div>

                    {bk.schedule?.route && (
                      <p className="ride-route">
                        {bk.schedule.route.originCity} &rarr; {bk.schedule.route.destinationCity} •{' '}
                        {bk.schedule.bus?.busName} (<code>{bk.schedule.bus?.busNumber}</code>)
                      </p>
                    )}

                    <div className="ride-meta">
                      <span>Seats: {bk.seatNumbers?.join(', ')}</span>
                      <strong>{formatInr(bk.totalAmount)}</strong>
                      <span>
                        Stops: {bk.boardingPoint} &rarr; {bk.droppingPoint}
                      </span>
                      {bk.schedule?.departureTime && (
                        <span>Departs: {new Date(bk.schedule.departureTime).toLocaleString()}</span>
                      )}
                      {bk.payment && (
                        <span>
                          Payment: <strong>{bk.payment.status}</strong>
                          {bk.payment.razorpayPaymentId ? ` (${bk.payment.razorpayPaymentId})` : ''}
                          {bk.payment.refundStatus && bk.payment.refundStatus !== 'none'
                            ? ` • Refund: ${bk.payment.refundStatus}`
                            : ''}
                        </span>
                      )}
                    </div>

                    {(canConfirm || canCancel) && (
                      <div className="action-row">
                        {canConfirm && (
                          <button
                            type="button"
                            className="primary-button small"
                            onClick={() => handlePayWithRazorpay(bk.id)}
                            disabled={bookingBusy || historyActionId === bk.id}
                          >
                            {bookingBusy ? 'Processing...' : 'Pay with Razorpay'}
                          </button>
                        )}
                        {canCancel && (
                          <button
                            type="button"
                            className="secondary-button small"
                            onClick={() => handleCancelBooking(bk)}
                            disabled={bookingBusy || historyActionId === bk.id}
                          >
                            {historyActionId === bk.id ? 'Cancelling...' : 'Cancel Booking'}
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {historyState.pagination.totalPages > 1 && (
            <div className="pagination-row">
              <button
                type="button"
                className="secondary-button small"
                disabled={historyPage <= 1 || historyState.loading}
                onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <span className="muted-text">
                Page {historyState.pagination.page} of {historyState.pagination.totalPages}
              </span>
              <button
                type="button"
                className="secondary-button small"
                disabled={
                  historyPage >= historyState.pagination.totalPages || historyState.loading
                }
                onClick={() => setHistoryPage((p) => p + 1)}
              >
                Next
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
