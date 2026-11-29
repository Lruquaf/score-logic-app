import { useCallback, useEffect, useState } from 'react'
import { nextEditableCell, type CellRef } from '../../../core/game-view.ts'
import { source } from '../../../core/puzzle.ts'
import type { PuzzleController } from '../../../core/controller.ts'
import type { Draft, Puzzle, Side } from '../../../core/types.ts'
import { parseCandidates } from '../../../core/notes.ts'
import { haptic } from '../../motion/haptics.ts'

/** Active score cell plus keypad entry. A filled cell hands focus to the next empty entry cell (fixture order, home then away). */
export function useBoardSelection(controller: PuzzleController, puzzle: Puzzle, draft: Draft) {
  const [active, setActive] = useState<CellRef | null>(null)
  const [notes, setNotes] = useState(false)
  // A new attempt starts with nothing selected.
  useEffect(() => { setActive(null) }, [puzzle.id, draft.attemptId])
  // A cell that stopped being editable (hint, revealed answer) cannot stay active.
  const stale = active !== null && source(puzzle, draft.snapshot, active.matchId, active.side) !== 'entry'
  useEffect(() => { if (stale) setActive(null) }, [stale])
  const current = stale ? null : active

  const select = useCallback((matchId: string, side: Side) => { setActive({ matchId, side }) }, [])
  const sideNote = current ? draft.snapshot.notes[current.matchId]?.[current.side] ?? '' : ''
  // A legacy free-text note is never edited: keypad toggles stay off until "Clear note".
  const legacyNote = parseCandidates(sideNote) === null
  const write = useCallback((value: string) => {
    if (!current) return
    if (notes) {
      const candidates = parseCandidates(sideNote)
      if (candidates === null || value === '') return
      const picked = Number(value)
      const next = candidates.includes(picked) ? candidates.filter(n => n !== picked) : [...candidates, picked]
      if (controller.setCandidates(current.matchId, current.side, next)) haptic('select')
      return
    }
    if (!controller.setScore(current.matchId, current.side, value)) return
    haptic('select')
    if (value === '') return
    const snapshot = controller.getSnapshot().draft?.snapshot
    setActive((snapshot && nextEditableCell(puzzle, snapshot, current)) ?? current)
  }, [controller, puzzle, current, notes, sideNote])
  // The backspace key only clears the value, in either mode.
  const clear = useCallback(() => {
    if (current && controller.setScore(current.matchId, current.side, '')) haptic('select')
  }, [controller, current])
  // Erase drops the value and the candidates (a legacy note stays until "Clear note").
  const erase = useCallback(() => {
    if (!current) return
    const cleared = controller.setScore(current.matchId, current.side, '')
    const noted = controller.setCandidates(current.matchId, current.side, [])
    if (cleared || noted) haptic('select')
  }, [controller, current])
  const clearNote = useCallback(() => {
    if (current && controller.clearSideNote(current.matchId, current.side)) haptic('select')
  }, [controller, current])
  const toggleNotes = useCallback(() => { setNotes(on => !on); haptic('select') }, [])
  return { active: current, select, write, clear, erase, notes, toggleNotes, legacyNote: current !== null && legacyNote, clearNote }
}
