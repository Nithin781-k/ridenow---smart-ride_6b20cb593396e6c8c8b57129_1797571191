const { BUS_TYPES } = require('../config/constants');
const AppError = require('./AppError');

const SEAT_DECKS = Object.freeze(['lower', 'upper']);
const SEAT_TYPES = Object.freeze(['seater', 'sleeper']);

/**
 * Generates a deterministic, schema-valid seatLayout for a bus capacity (10..60) and type.
 */
function generateSeatLayout(totalSeats, busType) {
  if (!Number.isInteger(totalSeats) || totalSeats < 10 || totalSeats > 60) {
    throw new AppError('Total seats must be a whole number between 10 and 60', 400);
  }

  const layout = [];

  if (busType === BUS_TYPES.SLEEPER) {
    const lowerCount = Math.ceil(totalSeats / 2);
    const upperCount = totalSeats - lowerCount;
    const colsPerRow = 3; // 2+1 sleeper berth layout

    for (let i = 0; i < lowerCount; i += 1) {
      layout.push({
        seatNumber: `L${i + 1}`,
        row: Math.floor(i / colsPerRow) + 1,
        col: (i % colsPerRow) + 1,
        deck: 'lower',
        seatType: 'sleeper',
      });
    }

    for (let i = 0; i < upperCount; i += 1) {
      layout.push({
        seatNumber: `U${i + 1}`,
        row: Math.floor(i / colsPerRow) + 1,
        col: (i % colsPerRow) + 1,
        deck: 'upper',
        seatType: 'sleeper',
      });
    }

    return layout;
  }

  if (busType === BUS_TYPES.SEMI_SLEEPER) {
    const colsPerRow = 4; // 2+2 semi-sleeper layout
    for (let i = 0; i < totalSeats; i += 1) {
      layout.push({
        seatNumber: `S${i + 1}`,
        row: Math.floor(i / colsPerRow) + 1,
        col: (i % colsPerRow) + 1,
        deck: 'lower',
        seatType: 'seater',
      });
    }
    return layout;
  }

  // Standard and AC 2+2 seater coaches
  const colLetters = ['A', 'B', 'C', 'D'];
  for (let i = 0; i < totalSeats; i += 1) {
    const row = Math.floor(i / colLetters.length) + 1;
    const colIndex = i % colLetters.length;
    layout.push({
      seatNumber: `${row}${colLetters[colIndex]}`,
      row,
      col: colIndex + 1,
      deck: 'lower',
      seatType: 'seater',
    });
  }

  return layout;
}

/**
 * Validates seat layout exact count, unique seat numbers, and non-overlapping deck/row/col positions.
 */
function validateSeatLayout(seatLayout, totalSeats) {
  if (!Array.isArray(seatLayout) || seatLayout.length !== totalSeats) {
    throw new AppError(
      `Seat layout must contain exactly ${totalSeats} seats matching totalSeats`,
      400
    );
  }

  const seenNumbers = new Set();
  const seenPositions = new Set();

  return seatLayout.map((seat) => {
    const seatNumber = String(seat.seatNumber || '').trim().toUpperCase();
    const row = Number(seat.row);
    const col = Number(seat.col);
    const deck = seat.deck || 'lower';
    const seatType = seat.seatType || 'seater';

    if (!seatNumber) {
      throw new AppError('Every seat in seatLayout must have a seatNumber', 400);
    }
    if (!Number.isInteger(row) || row < 1 || !Number.isInteger(col) || col < 1) {
      throw new AppError(`Invalid row/col coordinates for seat ${seatNumber}`, 400);
    }
    if (!SEAT_DECKS.includes(deck)) {
      throw new AppError(`Invalid deck "${deck}" for seat ${seatNumber}`, 400);
    }
    if (!SEAT_TYPES.includes(seatType)) {
      throw new AppError(`Invalid seatType "${seatType}" for seat ${seatNumber}`, 400);
    }

    if (seenNumbers.has(seatNumber)) {
      throw new AppError(`Duplicate seat number "${seatNumber}" in seatLayout`, 400);
    }
    seenNumbers.add(seatNumber);

    const posKey = `${deck}:${row}:${col}`;
    if (seenPositions.has(posKey)) {
      throw new AppError(
        `Duplicate seat position on ${deck} deck at row ${row}, column ${col}`,
        400
      );
    }
    seenPositions.add(posKey);

    return { seatNumber, row, col, deck, seatType };
  });
}

module.exports = {
  generateSeatLayout,
  validateSeatLayout,
};
