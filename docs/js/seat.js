// What a seat number says by itself. The file holds no cabin layouts, so anything uncertain stays unknown.

const SMALL = /CRJ|ERJ|EMB|Dash|DHC|ATR|Saab|Beech|Cessna/i; // B or C can be either side of the aisle
const SINGLE_AISLE = /A2[12]0|A31[89]|A32[01]|\b7[0-3]7|\b757|\bE-?1[79][05]|Embraer (1[79][05]|E)|MD-?[89]|\bC919/i;
const TWIN_AISLE = /A3[03]0|A3[1458]0|\b7[4678]7|MD-?11/i;

/** { row, letter, side } for a seat like 23K, or null. Side is 'left', 'centre', 'right' or null. */
export function readSeat(seat, aircraft = '', seatType = '') {
  const m = /^0*([1-9]\d{0,2})\s*-?\s*([A-L])$/i.exec((seat ?? '').trim());
  if (!m) return null;
  const letter = m[2].toUpperCase();
  return { row: +m[1], letter, side: sideOf(letter, aircraft ?? '', seatType ?? '') };
}

function sideOf(letter, aircraft, seatType) {
  if (letter === 'A') return 'left';
  if (letter >= 'H') return 'right';
  if (SMALL.test(aircraft)) return letter <= 'C' ? null : 'right';
  if (letter <= 'C') return 'left';
  // D to G: right of a single aisle, between the aisles on a wider aircraft.
  if (SINGLE_AISLE.test(aircraft)) return 'right';
  if (TWIN_AISLE.test(aircraft)) return 'centre';
  return /window/i.test(seatType) ? 'right' : null;
}
