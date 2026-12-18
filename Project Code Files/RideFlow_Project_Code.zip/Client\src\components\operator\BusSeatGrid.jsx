export function BusSeatGrid({ seatLayout = [], title = 'Seat Layout' }) {
  if (!seatLayout.length) {
    return (
      <div className="status-box">
        <p className="muted-text">Enter a seat count between 10 and 60 to preview seats.</p>
      </div>
    );
  }

  const decks = ['lower', 'upper'].filter((deck) =>
    seatLayout.some((seat) => seat.deck === deck)
  );

  return (
    <div className="seat-grid-wrap">
      <div className="ride-item-top">
        <strong>{title}</strong>
        <span className="muted-text">{seatLayout.length} seats</span>
      </div>

      {decks.map((deck) => {
        const deckSeats = seatLayout
          .filter((seat) => seat.deck === deck)
          .slice()
          .sort((a, b) => (a.row !== b.row ? a.row - b.row : a.col - b.col));

        const maxCols = deckSeats.reduce((max, seat) => Math.max(max, seat.col || 1), 1);

        return (
          <div key={deck} className="seat-deck">
            <span className="eyebrow">{deck} deck</span>
            <div
              className="seat-grid"
              style={{ gridTemplateColumns: `repeat(${maxCols}, minmax(44px, 1fr))` }}
            >
              {deckSeats.map((seat) => (
                <div
                  key={`${deck}-${seat.seatNumber}`}
                  className={`seat-chip seat-${seat.seatType}`}
                  style={{ gridRow: seat.row, gridColumn: seat.col }}
                  title={`Seat ${seat.seatNumber} (${seat.seatType}, ${deck} deck)`}
                >
                  <span>{seat.seatNumber}</span>
                  <small>{seat.seatType === 'sleeper' ? 'SLP' : 'SEAT'}</small>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
