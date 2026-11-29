/** Pencil candidates live in `notes[matchId].home|away` as "2,3": sorted, unique, 0–19. Anything else is a legacy free-text note. */
const pattern = /^\d{1,2}(,\d{1,2})*$/

export function parseCandidates(value: string): number[] | null {
  if (value === '') return []
  if (!pattern.test(value)) return null
  const numbers = value.split(',').map(Number)
  if (numbers.some(n => n > 19)) return null
  return [...new Set(numbers)].sort((a, b) => a - b)
}

export function formatCandidates(values: number[]): string {
  return [...new Set(values)].sort((a, b) => a - b).join(',')
}

/** Marks for the 3x3 cell grid: candidates of 10 and above collapse into one "10+" (digits then cap at 8). */
export function candidateMarks(values: number[]): string[] {
  const digits = [...new Set(values.filter(n => n < 10))].sort((a, b) => a - b).map(String)
  return values.some(n => n >= 10) ? [...digits.slice(0, 8), '10+'] : digits.slice(0, 9)
}
