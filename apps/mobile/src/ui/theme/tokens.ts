// Design tokens (spec docs/mobile/ui-ux-yeniden-tasarim-2026-11-22.md §7).
// Plain TypeScript, no React Native imports: scripts/lib/contrast.ts loads this in Node.

export const color = {
  paper: '#EEF4EA',
  card: '#FFFFFF',
  cardLine: '#EEF3EC',
  ink: '#142E24',
  muted: '#58675D',
  faint: '#7C8C80',
  faintSoft: '#9AB394',
  forest: '#174B36',
  forestDeep: '#0B2419',
  forestDeeper: '#0E2E21',
  boardTop: '#1C543D',
  boardBottom: '#123A2A',
  boardLabel: '#8FBF8A',
  boardInk: '#E6F5DF',
  lime: '#D1EB9B',
  limeEdge: '#9DBD63',
  field: '#307449',
  fieldDeep: '#1F5534',
  continueTop: '#4C9867',
  continueBottom: '#327A4C',
  mint: '#E9F2E5',
  mintEdge: '#C9DBC3',
  mintEdgeSoft: '#D3E2CE',
  cellLine: '#B9CDB4',
  activeSoft: '#F4FBEF',
  hint: '#E2F0F2',
  hintInk: '#1F5F73',
  // How to play demo: result marks (= W L) pencilled into a box before its score is known.
  markSoft: '#FFF7D6',
  markInk: '#8A6A00',
  danger: '#9B382F',
  dangerSoft: '#FBF1EF',
} as const

export const gradient = {
  board: ['#1C543D', '#123A2A'],
  continue: ['#4C9867', '#327A4C'],
} as const

export type FontWeight = 400 | 500 | 600 | 700 | 800

const familyByWeight: Record<FontWeight, string> = {
  400: 'Figtree',
  500: 'FigtreeMedium',
  600: 'FigtreeSemiBold',
  700: 'FigtreeBold',
  800: 'FigtreeExtraBold',
}

export const font = {
  family: (weight: FontWeight): string => familyByWeight[weight],
}

export const type = {
  title: { fontSize: 19, fontWeight: 800 },
  cardTitle: { fontSize: 15, fontWeight: 700 },
  body: { fontSize: 13, fontWeight: 500 },
  label: { fontSize: 10, fontWeight: 700, letterSpacing: 0.8 },
  cell: { fontSize: 21, fontWeight: 800 },
  stat: { fontSize: 20, fontWeight: 800 },
} as const

export const radius = { cell: 11, key: 12, tile: 13, card: 18, button: 16, sheet: 22 } as const

export const space = (n: number): number => n * 4
export const edge = 12

export const shadow = {
  card: '0 4px 14px rgba(23,75,54,0.08)',
} as const

export const motion = {
  easeOut: [0.23, 1, 0.32, 1],
  press: 110,
  digit: 140,
  sheet: { duration: 300, dampingRatio: 0.8 },
  entrance: { item: 220, tableStart: 60, tableStep: 40, fixtureStart: 300, fixtureStep: 50, offset: 8 },
} as const
