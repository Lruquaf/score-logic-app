function luminance(hex: string) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) throw new Error('Use opaque six-digit colors for contrast checks.')
  const rgb = [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16) / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722
}
export function contrastRatio(a: string, b: string) { const pair = [luminance(a), luminance(b)].sort((x, y) => y - x); return (pair[0] + 0.05) / (pair[1] + 0.05) }
// Rebound to the new design tokens in Task 2; empty until then.
export const contrastPairs: ReadonlyArray<readonly [string, string, string, number]> = []
export function checkContrast() { return contrastPairs.map(([name, foreground, background, minimum]) => ({ name, ratio: contrastRatio(foreground, background), minimum })) }
