import type { Feedback } from '../../../core/types.ts'

/** Toast after a wrong Check: the server message when it has one, else short copy for the disclosure mode. */
export function checkToast(feedback: Feedback): string {
  if (feedback.message.trim()) return feedback.message
  switch (feedback.mode) {
    case 'EXACT_WRONG_CELLS': return `${feedback.wrongCells.length} scores need another look`
    case 'WRONG_MATCH': return `${feedback.wrongMatchIds.length} matches need another look`
    case 'EXACT_WRONG_OUTCOMES': return `${feedback.wrongOutcomeMatchIds.length} matches need another look`
    case 'ERROR_COUNT': return `${feedback.errorCount ?? 0} scores are off`
    case 'CORRECTNESS_ONLY': return 'Not quite yet'
    case 'CONSTRAINT_VIOLATIONS': return "Some teams don't add up yet"
  }
}
