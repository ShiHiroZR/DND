/**
 * Rules Engine — Fase 1
 *
 * Semua hasil dadu dihitung di sini oleh kode biasa.
 * AI tidak pernah menentukan hasil roll; AI hanya menarasikan angka
 * yang sudah dihasilkan engine ini.
 */

/**
 * Roll a single die with the given number of sides.
 * @param {number} sides - Number of sides (e.g. 6, 8, 20).
 * @returns {number} Random integer between 1 and sides (inclusive).
 */
function rollDie(sides) {
  return Math.floor(Math.random() * sides) + 1;
}

/**
 * Roll a d20 and add a modifier.
 * @param {number} [modifier=0] - The modifier to add (e.g. +3 STR mod).
 * @returns {{ roll: number, modifier: number, total: number }}
 */
function rollD20(modifier = 0) {
  const roll = rollDie(20);
  return {
    roll,
    modifier,
    total: roll + modifier,
  };
}

/**
 * Parse standard dice notation and roll damage (or any dice expression).
 *
 * Supported formats:
 *   "1d6"      → roll 1 six-sided die
 *   "2d8+3"    → roll 2 eight-sided dice, add 3
 *   "1d12-1"   → roll 1 twelve-sided die, subtract 1
 *   "3d6"      → roll 3 six-sided dice
 *
 * @param {string} diceNotation - e.g. "2d8+3"
 * @returns {{ rolls: number[], modifier: number, total: number }}
 */
function rollDamage(diceNotation) {
  const pattern = /^(\d+)d(\d+)([+-]\d+)?$/i;
  const match = diceNotation.trim().match(pattern);

  if (!match) {
    throw new Error(`Invalid dice notation: "${diceNotation}". Expected format like "2d8+3".`);
  }

  const count = parseInt(match[1], 10);
  const sides = parseInt(match[2], 10);
  const modifier = match[3] ? parseInt(match[3], 10) : 0;

  if (count < 1 || count > 100) {
    throw new Error(`Dice count must be between 1 and 100, got ${count}.`);
  }
  if (sides < 2 || sides > 100) {
    throw new Error(`Dice sides must be between 2 and 100, got ${sides}.`);
  }

  const rolls = [];
  for (let i = 0; i < count; i++) {
    rolls.push(rollDie(sides));
  }

  const sum = rolls.reduce((a, b) => a + b, 0);

  return {
    rolls,
    modifier,
    total: sum + modifier,
  };
}

/**
 * Check whether a roll result meets or exceeds a Difficulty Class (DC).
 * @param {number} rollTotal - The total result of the roll (die + modifier).
 * @param {number} dc - The Difficulty Class to beat.
 * @returns {{ success: boolean, rollTotal: number, dc: number, margin: number }}
 */
function checkDC(rollTotal, dc) {
  return {
    success: rollTotal >= dc,
    rollTotal,
    dc,
    margin: rollTotal - dc,
  };
}

module.exports = { rollDie, rollD20, rollDamage, checkDC };
