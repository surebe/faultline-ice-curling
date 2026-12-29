// FAULTLINE ICE — content data. Every count shown in the ledger is computed
// from these arrays at runtime; nothing is claimed that is not in here.
'use strict';
const FI_DATA = (() => {
  // 12 rinks: each changes ice speed, curl and how brittle the sheet is.
  const RINKS = [
    ['Kestrel Dome',        1.00, 1.00, 1.00, '#bfe6f2', 'home sheet, honest ice'],
    ['Sable Quarry Rink',   0.94, 1.12, 1.25, '#a8d4e8', 'cold granite bed, cracks run far'],
    ['Marrow Bay Arena',    1.06, 0.88, 0.80, '#cdeef5', 'sea-air sheet, soft and forgiving'],
    ['Vantaa Glasshouse',   1.02, 1.05, 1.10, '#b9e2f0', 'bright glass roof, keen edges'],
    ['Old Mill Curling Co', 0.90, 1.18, 1.35, '#9fcadd', 'timber hall, the ice talks back'],
    ['Aurora Borealis Hall',1.04, 0.95, 0.90, '#c4e9f7', 'green light over clean ice'],
    ['Cinder Peak Lodge',   0.96, 1.08, 1.20, '#aed9ea', 'altitude sheet, lively stones'],
    ['Harbourlight Rink',   1.08, 0.82, 0.70, '#d6f2f8', 'fast harbour ice, gentle faults'],
    ['Thistledown Arena',   0.98, 1.02, 1.05, '#b5dfef', 'balanced championship sheet'],
    ['Ironbark Pavilion',   0.92, 1.15, 1.30, '#a2cfe4', 'hard frost, long fracture lines'],
    ['Solstice Iceworks',   1.01, 0.98, 0.95, '#c9ecf6', 'midwinter plant, true running'],
    ['The Faultline Final', 0.95, 1.10, 1.45, '#98c8e0', 'the brittle sheet of the final'],
  ].map((r, i) => ({ id: i, name: r[0], speed: r[1], curl: r[2], brittle: r[3], tint: r[4], note: r[5] }));

  // 16 ice conditions drawn per match: friction / curl / crack multipliers.
  const ICE = [
    ['Fresh Pebble', 1.00, 1.00, 1.00], ['Keen Frost', 0.92, 1.10, 1.15],
    ['Heavy Hoar', 1.14, 0.85, 0.80],   ['Glass Morning', 0.88, 0.95, 1.25],
    ['Soft Afternoon', 1.10, 1.05, 0.70], ['Brittle Dawn', 0.95, 1.00, 1.40],
    ['Damp Sheet', 1.18, 0.80, 0.60],   ['True Running', 0.97, 1.02, 0.95],
    ['Curly Ice', 1.00, 1.30, 1.00],    ['Straight Ice', 0.99, 0.65, 1.05],
    ['Cracked Season', 1.02, 1.00, 1.55], ['New Flood', 0.90, 0.90, 0.75],
    ['Old Flood', 1.06, 1.08, 1.20],    ['Tournament Pebble', 0.94, 1.06, 1.10],
    ['Playoff Frost', 0.93, 1.12, 1.30], ['Final Sheet', 0.96, 1.08, 1.45],
  ].map((r, i) => ({ id: i, name: r[0], friction: r[1], curl: r[2], crack: r[3] }));

  // 24 rival skips on the ladder: skill = aim error (lower is deadlier),
  // style 0 = draw artist, 1 = balanced, 2 = takeout hunter.
  const RIVALS = [
    ['Pippa Lark', 2.60, 0], ['Old Tomas Reed', 2.45, 1], ['June Calloway', 2.30, 0],
    ['Marek Voss', 2.18, 2], ['Sanna Lindqvist', 2.05, 0], ['Bram Okafor', 1.95, 2],
    ['Elsie Hart', 1.86, 1], ['Yuki Tanabe', 1.78, 0], ['Rory McAllister', 1.70, 2],
    ['Ingrid Halvorsen', 1.62, 1], ['Casper Lindt', 1.55, 0], ['Nadia Rahal', 1.48, 1],
    ['Felix Moreau', 1.42, 2], ['Greta Nilsen', 1.36, 0], ['Hugo Almeida', 1.30, 1],
    ['Mira Kovac', 1.24, 2], ['Sten Bergstrom', 1.18, 0], ['Ada Whitlock', 1.12, 1],
    ['Kaito Mori', 1.06, 0], ['Vera Sokolova', 1.00, 2], ['Lars Eriksen', 0.94, 1],
    ['Odette Marchand', 0.88, 0], ['Silas Thorne', 0.80, 2], ['The Faultkeeper', 0.70, 1],
  ].map((r, i) => ({ id: i, name: r[0], err: r[1], style: r[2],
    title: ['Club Regular', 'League Skip', 'Regional Seed', 'National Seed', 'Tour Pro', 'World Ranked'][Math.min(5, (i / 4) | 0)] }));

  // 18 collectible stone sets (granite + handle), 12 brushes (sweep power).
  const STONES = [
    ['Kestrel Red', '#e2483d', '#8f8f96'], ['Harbour Teal', '#1f9e9a', '#7d838c'],
    ['Sable Black', '#2b2f36', '#5c6169'], ['Marrow Coral', '#ff7a59', '#9aa0a8'],
    ['Vantaa Blue', '#2e6fd8', '#868d96'], ['Millstone Grey', '#6b7280', '#a7adb6'],
    ['Aurora Green', '#2fae5f', '#7d838c'], ['Cinder Amber', '#e8912d', '#8f8f96'],
    ['Thistle Violet', '#7c4dff', '#9aa0a8'], ['Ironbark Brown', '#8a5a33', '#6e747d'],
    ['Solstice Gold', '#d9a514', '#8f8f96'], ['Faultline White', '#f2f4f6', '#7d838c'],
    ['Quarry Rose', '#d9577b', '#868d96'], ['Baywater Navy', '#1d3f7a', '#7d838c'],
    ['Peak Magenta', '#c2188f', '#9aa0a8'], ['Lodge Cream', '#e8dcc0', '#8f8f96'],
    ['Glacier Cyan', '#37b6e0', '#868d96'], ['Champion Onyx', '#14171c', '#c9a227'],
  ].map((r, i) => ({ id: i, name: r[0], handle: r[1], granite: r[2] }));

  const BRUSHES = [
    ['Club Broom', 0.85], ['Horsehair Classic', 0.92], ['Synthetic Pad', 1.00],
    ['Carbon Shaft', 1.06], ['Oval Head Pro', 1.10], ['Directional Pad', 1.14],
    ['Tour Issue', 1.18], ['Featherweight', 1.22], ['Gripmaster X', 1.26],
    ['Iceworks Elite', 1.30], ['Faultmelt Brush', 1.38], ['The Mender', 1.48],
  ].map((r, i) => ({ id: i, name: r[0], power: r[1] }));

  // 10 ends of a championship match; the tour is 24 ladder matches.
  const ENDS = 10, STONES_PER_TEAM = 8;
  const counts = {
    rinks: RINKS.length, ice: ICE.length, rivals: RIVALS.length,
    stones: STONES.length, brushes: BRUSHES.length,
    matchups: RINKS.length * ICE.length * RIVALS.length,
    kitCombos: STONES.length * BRUSHES.length,
    ends: ENDS, stonesPerTeam: STONES_PER_TEAM,
    throwsPerMatch: ENDS * STONES_PER_TEAM * 2,
  };
  counts.total = counts.matchups + counts.kitCombos + counts.throwsPerMatch;
  return { RINKS, ICE, RIVALS, STONES, BRUSHES, ENDS, STONES_PER_TEAM, counts };
})();
