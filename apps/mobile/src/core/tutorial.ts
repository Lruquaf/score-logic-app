import type { DraftStore } from './types.ts'

/** Owner-scoped resource that says this player has seen How to play; account deletion clears it with the rest. */
const SEEN = '@howto-seen'

/**
 * True once this player (or a guest merged into them) closed or finished How to play.
 * A store failure counts as seen: the first-run tutorial is optional and must never block Home.
 */
export async function tutorialSeen(store: DraftStore, owner: string): Promise<boolean> {
  try {
    if (await store.getResource<boolean>(owner, SEEN) === true) return true
    const merged = await store.getResource<unknown>(owner, '@merged-owners')
    if (!Array.isArray(merged)) return false
    for (const source of merged) if (typeof source === 'string' && await store.getResource<boolean>(source, SEEN) === true) return true
    return false
  } catch { return true }
}

export async function markTutorialSeen(store: DraftStore, owner: string): Promise<void> {
  await store.saveResource(owner, SEEN, true)
}
