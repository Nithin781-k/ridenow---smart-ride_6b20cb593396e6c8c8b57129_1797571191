export function InteractiveSeatMap({
  seats = [],
  selectedSeats = [],
  onToggleSeat,
  disabled = false,
}) {
  if (!seats.length) {
    return (
      <div className="status-box">
        <p className="muted-text">No seats configured for this bus.</p>
      </div>
    );
  }

  const selectedSet = new Set(selectedSeats);
  const decks = ['lower', 'upper'].filter((deck) => seats.some((s) => s.deck === deck));

  return (
    <div className="seat-grid-wrap">
      <div className="seat-legend">
        <span><i className="legend-dot available" /> Available</span>
        <span><i className="legend-dot selected" /> Selected</span>
        <span><i className="legend-dot held" /> Held</span>
        <span><i className="legend-dot booked" /> Booked</span>
      </div>

      {decks.map((deck) => {
        const deckSeats = seats
          .filter((s) => s.deck === deck)
          .slice()
          .sort((a, b) => (a.row !== b.row ? a.row - b.row : a.col - b.col));

        const maxCols = deckSeats.reduce((max, s) => Math.max(max, s.col || 1), 1);

        return (
          <div key={deck} className="seat-deck">
            <span className="eyebrow">{deck} deck</span>
            <div
              className="seat-grid"
              style={{ gridTemplateColumns: `repeat(${maxCols}, minmax(48px, 1fr))` }}
            >
              {deckSeats.map((seat) => {
                const isUnavailable = seat.availability !== 'available';
                const isSelected = selectedSet.has(seat.seatNumber);
                const stateClass = isSelected ? 'selected' : seat.availability;

                return (
                  <button
                    key={`${deck}-${seat.seatNumber}`}
                    type="button"
                    className={`seat-btn seat-${stateClass}`}
                    style={{ gridRow: seat.row, gridColumn: seat.col }}
                    disabled={disabled || isUnavailable}
                    aria-pressed={isSelected}
                    title={`Seat ${seat.seatNumber} • ${seat.seatType} • ${isSelected ? 'selected' : seat.availability}`}
                    onClick={() => onToggleSeat(seat.seatNumber)}
                  >
                    <span>{seat.seatNumber}</span>
                    <small>{seat.seatType === 'sleeper' ? 'SLP' : 'SEAT'}</small>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
