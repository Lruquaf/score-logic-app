import { useCallback, useEffect, useState } from 'react'
import { nextEditableCell, type CellRef } from '../../../core/game-view.ts'
import { source } from '../../../core/puzzle.ts'
import type { PuzzleController } from '../../../core/controller.ts'
import type { Draft, Puzzle, Side } from '../../../core/types.ts'
import { haptic } from '../../motion/haptics.ts'

/** Active score cell plus keypad entry. A filled cell hands focus to the next empty entry cell (fixture order, home then away). */
export function useBoardSelection(controller: PuzzleController, puzzle: Puzzle, draft: Draft) {
  const [active, setActive] = useState<CellRef | null>(null)
  // A new attempt starts with nothing selected.
  useEffect(() => { setActive(null) }, [puzzle.id, draft.attemptId])
  // A cell that stopped being editable (hint, revealed answer) cannot stay active.
  const stale = active !== null && source(puzzle, draft.snapshot, active.matchId, active.side) !== 'entry'
  useEffect(() => { if (stale) setActive(null) }, [stale])
  const current = stale ? null : active

  const select = useCallback((matchId: string, side: Side) => { setActive({ matchId, side }) }, [])
  const write = useCallback((value: string) => {
    if (!current || !controller.setScore(current.matchId, current.side, value)) return
    haptic('select')
    if (value === '') return
    const snapshot = controller.getSnapshot().draft?.snapshot
    setActive((snapshot && nextEditableCell(puzzle, snapshot, current)) ?? current)
  }, [controller, puzzle, current])
  const clear = useCallback(() => write(''), [write])
  return { active: current, select, write, clear }
}
