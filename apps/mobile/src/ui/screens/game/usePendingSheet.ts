import { useCallback, useEffect, useRef, useState } from 'react'
import type { GameState, PuzzleController } from '../../../core/controller.ts'

export type GameSheet = 'hint' | 'more' | 'reveal' | 'replay'
export type SheetAction = 'hint' | 'reveal' | 'replay'

const commandFor = { hint: 'hint', reveal: 'reveal', replay: 'attempt' } as const

/**
 * Which game sheet is open, plus the old GameScreen waitingSheet/ticket rules:
 * - every open/close bumps a ticket, so a late reply never closes a sheet the player opened since;
 * - a lost reply keeps its sheet open, and its button retries the same command (`retryPending`);
 * - when the pending command settles elsewhere (foreground reconciliation, reload), the sheet that
 *   was waiting for it closes without another tap, unless the settle came with an error.
 */
export function usePendingSheet(controller: PuzzleController, state: GameState, puzzleId: string, attemptId: string | null) {
  const [sheet, setSheet] = useState<GameSheet | null>(null)
  const ticket = useRef(0)
  const waiting = useRef<{ sheet: GameSheet; puzzleId: string; ticket: number } | null>(null)
  const open = useCallback((next: GameSheet) => { ticket.current++; setSheet(next) }, [])
  const close = useCallback(() => { ticket.current++; setSheet(null) }, [])

  // A different puzzle or a new attempt starts with no sheet.
  useEffect(() => { ticket.current++; setSheet(null) }, [puzzleId, attemptId])

  useEffect(() => {
    if (state.pending && sheet && sheet !== 'more' && state.pendingType === commandFor[sheet]) {
      waiting.current = { sheet, puzzleId, ticket: ticket.current }
    } else if (!state.pending && waiting.current) {
      const was = waiting.current
      waiting.current = null
      if (!state.error && was.sheet === sheet && was.puzzleId === puzzleId && was.ticket === ticket.current) close()
    }
  }, [state.pending, state.pendingType, state.error, sheet, puzzleId, close])

  /** Sends the sheet's command, or retries the one that is already pending. */
  const run = useCallback(async (kind: SheetAction) => {
    const ownTicket = ticket.current
    const before = controller.getSnapshot()
    try {
      if (before.pending) await controller.retryPending()
      else if (kind === 'hint') await controller.hint()
      else if (kind === 'reveal') await controller.reveal()
      else await controller.replay()
      const same = !before.pendingType || before.pendingType === commandFor[kind]
      if (same && ticket.current === ownTicket && controller.getSnapshot().data?.data.puzzle.id === puzzleId) close()
    } catch { /* The controller keeps the immutable command and its retry state. */ }
  }, [controller, puzzleId, close])

  return { sheet, open, close, run }
}
