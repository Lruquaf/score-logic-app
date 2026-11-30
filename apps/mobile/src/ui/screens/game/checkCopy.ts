import type { Feedback } from '../../../core/types.ts'

function plural(n: number, one: string, many: string): string { return `${n} ${n === 1 ? one : many}` }

/** Toast after a wrong Check: the server message when it has one, else short copy for the disclosure mode. */
export function checkToast(feedback: Feedback): string {
  if (feedback.message.trim()) return feedback.message
  switch (feedback.mode) {
    case 'EXACT_WRONG_CELLS': return plural(feedback.wrongCells.length, 'score needs', 'scores need') + ' another look'
    case 'WRONG_MATCH': return plural(feedback.wrongMatchIds.length, 'match needs', 'matches need') + ' another look'
    case 'EXACT_WRONG_OUTCOMES': return plural(feedback.wrongOutcomeMatchIds.length, 'match needs', 'matches need') + ' another look'
    case 'ERROR_COUNT': { const n = feedback.errorCount ?? 0; return n === 1 ? '1 score is off' : `${n} scores are off` }
    case 'CORRECTNESS_ONLY': return 'Not quite yet'
    case 'CONSTRAINT_VIOLATIONS': return "Some teams don't add up yet"
    // A disclosure mode from a newer server: no classification, only the generic result.
    default: return 'Not quite yet'
  }
}
