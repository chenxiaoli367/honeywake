// Honeywake configuration tables.
//
// Everything that varies between gardens and modes lives here as data, so
// the engine code never branches on a garden or mode name. Adding a sixth
// garden is one more row; tuning difficulty is editing numbers, not logic.

// The five night gardens of the Journey. Each grows wider, gains a flower,
// and shifts its palette and signature plant so progress is visible at a
// glance: dewdrops, clover, violets, embers, then the midnight vale.
export const GARDENS = [
  {
    id: 'dewdrop', name: 'Dewdrop Lane', blurb: 'a gentle first flight', cols: 13, rows: 9, flowers: 2, nectar: 3,
    plant: 'dewdrop', braid: 0.10,
    palette: { sky: '#0b1e3a', deep: '#071426', floorA: '#17351f', floorB: '#14301c',
      hedge: '#1f5c33', hedgeHi: '#3f9e57', hedgeLo: '#123d20', accent: '#9fd8ff' },
  },
  {
    id: 'clover', name: 'Clover Bend', blurb: 'clover and quiet corners', cols: 16, rows: 11, flowers: 3, nectar: 4,
    plant: 'clover', braid: 0.12,
    palette: { sky: '#0a2432', deep: '#06161f', floorA: '#1a3a20', floorB: '#16331c',
      hedge: '#256b35', hedgeHi: '#4cb364', hedgeLo: '#14401f', accent: '#b8f0a0' },
  },
  {
    id: 'violet', name: 'Violet Hollow', blurb: 'violets under a violet sky', cols: 19, rows: 13, flowers: 4, nectar: 5,
    plant: 'violet', braid: 0.13,
    palette: { sky: '#1b1440', deep: '#0e0a28', floorA: '#232040', floorB: '#1e1b38',
      hedge: '#2c4a3a', hedgeHi: '#4f8a63', hedgeLo: '#18301f', accent: '#c9a7ff' },
  },
  {
    id: 'ember', name: 'Ember Grove', blurb: 'warm embers, two wardens', cols: 22, rows: 15, flowers: 5, nectar: 6,
    plant: 'ember', braid: 0.14,
    palette: { sky: '#2a1430', deep: '#180a1e', floorA: '#33231f', floorB: '#2c1e1b',
      hedge: '#3d5a2e', hedgeHi: '#6d9a45', hedgeLo: '#223a17', accent: '#ffb26b' },
  },
  {
    id: 'midnight', name: 'Midnight Vale', blurb: 'the widest, darkest garden', cols: 25, rows: 17, flowers: 5, nectar: 7,
    plant: 'moonflower', braid: 0.15,
    palette: { sky: '#0a1030', deep: '#05071c', floorA: '#1b2340', floorB: '#161d36',
      hedge: '#274a44', hedgeHi: '#478a76', hedgeLo: '#122e28', accent: '#ffe9a3' },
  },
  {
    // The dawn garden: after five moonlit gardens, first light. Bright on
    // purpose — the one sunlit maze in a field of lanterns.
    id: 'dawnbreak', name: 'Dawnbreak Meadow', blurb: 'first light after the long night', cols: 24, rows: 16, flowers: 5, nectar: 7,
    plant: 'dawnflower', braid: 0.15, dawn: true,
    palette: { sky: '#ffd9a0', deep: '#ffb37a', floorA: '#8fce6e', floorB: '#7cc25e',
      hedge: '#2e7d46', hedgeHi: '#57b96e', hedgeLo: '#1d5c30', accent: '#ff7a59' },
  },
];

// The four ways to play. `garden` picks a starting garden index, `fog` turns
// on the mist, `ghost` races a translucent bee along the optimal route, and
// `daily` derives the seed from the UTC date so everyone shares one maze.
export const MODES = [
  { id: 'journey', name: 'Journey', blurb: 'Six gardens, night into dawn',
    garden: 0, fog: 0, ghost: false, daily: false, sequential: true },
  { id: 'sprint', name: 'Sprint', blurb: 'Race the ghost bee home',
    garden: 2, fog: 0, ghost: true, daily: false, sequential: false },
  { id: 'mist', name: 'Mist', blurb: 'The garden hides beyond your glow',
    garden: 2, fog: 4.1, ghost: false, daily: false, sequential: false },
  { id: 'daily', name: 'Daily', blurb: 'One shared maze, fresh each UTC day',
    garden: 3, fog: 0, ghost: false, daily: true, sequential: false },
  { id: 'campaign', name: 'Campaign', blurb: '25 seeded levels, dawn at the end',
    garden: 0, fog: 0, ghost: false, daily: false, sequential: false, campaign: true },
];

// The 25-level campaign: level n is a seeded garden that grows with n,
// cycling the six palettes and ending at Dawnbreak. Every level is a real
// generated maze (seed `campaign-n`), playable in any order from select.
export const CAMPAIGN_LEVELS = 25;
export function campaignGarden(level) {
  const base = GARDENS[level % GARDENS.length];
  const grow = Math.floor(level / GARDENS.length);
  return {
    ...base,
    name: 'Level ' + (level + 1) + ' · ' + base.name,
    cols: Math.min(28, base.cols + grow * 2),
    rows: Math.min(19, base.rows + grow),
    flowers: Math.min(6, base.flowers + (grow > 1 ? 1 : 0)),
  };
}

// Run rules shared by every mode.
export const RULES = {
  hintsPerRun: 3,          // H reveals the next stretch of the optimal route
  hintSteps: 7,            // how many steps of that route one hint shows
  jumpCost: 1,             // a violet jump ring hop costs exactly one step
  ghostPace: 0.42,         // seconds per ghost step in Sprint
  ratingBands: [           // honey efficiency = optimal steps / your steps
    { grade: 'S', at: 0.92, word: 'Flawless honey' },
    { grade: 'A', at: 0.75, word: 'Golden route' },
    { grade: 'B', at: 0.55, word: 'Sweet wandering' },
    { grade: 'C', at: 0.0, word: 'Home at last' },
  ],
};

// Canvas layout: the maze fills the left, the flight panel the right.
export const LAYOUT = {
  width: 1280, height: 800,
  mazeX: 24, mazeY: 24, mazeW: 932, mazeH: 752,
  panelX: 976, panelW: 272,
};
