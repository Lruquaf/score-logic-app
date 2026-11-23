import { color } from '../../src/ui/theme/tokens.ts'
function luminance(hex: string) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error('Use opaque six-digit colors for contrast checks.')
  const rgb = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722
}
export function contrastRatio(a: string, b: string) { const pair = [luminance(a), luminance(b)].sort((x, y) => y - x); return (pair[0] + 0.05) / (pair[1] + 0.05) }
export const contrastPairs: ReadonlyArray<readonly [string, string, string, number]> = [
  ['ink on paper', color.ink, color.paper, 4.5],
  ['muted on paper', color.muted, color.paper, 4.5],
  ['ink on card', color.ink, color.card, 4.5],
  ['muted on card', color.muted, color.card, 4.5],
  ['white on forest', '#FFFFFF', color.forest, 4.5],
  ['lime on boardBottom', color.lime, color.boardBottom, 4.5],
  ['boardLabel on boardBottom', color.boardLabel, color.boardBottom, 3],
  ['hintInk on hint', color.hintInk, color.hint, 4.5],
  ['danger on card', color.danger, color.card, 4.5],
  ['danger on dangerSoft', color.danger, color.dangerSoft, 4.5],
  ['field border on card', color.field, color.card, 3],
  ['forest on lime (Daily Play)', color.forest, color.lime, 4.5],
  ['white on continueBottom', '#FFFFFF', color.continueBottom, 4.5],
  ['white fill on fieldDeep track (Continue progress)', color.card, color.fieldDeep, 3],
  ['ink on mint', color.ink, color.mint, 4.5],
  ['forest on mint (Analyze status)', color.forest, color.mint, 4.5],
  ['field on mint (Analyze done)', color.field, color.mint, 4.5],
  ['boardInk on boardBottom (How to play demo table)', color.boardInk, color.boardBottom, 4.5],
  ['markInk on markSoft (How to play result marks)', color.markInk, color.markSoft, 4.5],
  ['ink on lime (How to play highlighted goals)', color.ink, color.lime, 4.5],
]
export function checkContrast() { return contrastPairs.map(([name, foreground, background, minimum]) => ({ name, ratio: contrastRatio(foreground, background), minimum })) }
