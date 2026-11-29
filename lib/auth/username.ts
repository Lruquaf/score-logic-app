import { usernameSchema } from '@/packages/contracts/src/auth'

/**
 * Username rules (docs/superpowers/specs/2026-11-29-username-design.md). Server-only lists so they can change without
 * an app release; clients only check the format and ask the server for the rest.
 * Uniqueness is case-insensitive through `User.usernameKey` (the lower-case key), enforced by a unique index.
 */
export type UsernameRejection = 'INVALID' | 'RESERVED' | 'TAKEN'

export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  'admin', 'administrator', 'root', 'system', 'support', 'help', 'moderator', 'mod', 'staff', 'official',
  'scorelogic', 'score_logic', 'team', 'security', 'null', 'undefined', 'anonymous', 'guest', 'me', 'you', 'api'
])

/**
 * Plainly offensive fragments (EN + TR), matched inside the lower-case key. Kept short on purpose: fragments that occur
 * inside ordinary words (e.g. Turkish "eksik") would block honest names.
 */
export const BLOCKED_FRAGMENTS: readonly string[] = [
  'fuck', 'shit', 'cunt', 'bitch', 'whore', 'nigger', 'faggot',
  'orospu', 'amcik', 'yarrak', 'pezevenk', 'siktir', 'gotveren'
]

/**
 * Real words and places that contain a blocked fragment by accident (the "Scunthorpe problem"). They are removed from
 * the key before the fragment check, so `Scunthorpe_Fan` passes while `scunthorpe_<fragment>` is still caught.
 */
export const INNOCENT_WORDS: readonly string[] = ['scunthorpe', 'shiitake', 'shitake']

export function checkUsernameFormat(raw: string): { ok: true; username: string; key: string } | { ok: false; reason: 'INVALID' | 'RESERVED' } {
  const parsed = usernameSchema.safeParse(raw)
  if (!parsed.success) return { ok: false, reason: 'INVALID' }
  const username = parsed.data, key = username.toLowerCase()
  const scanned = INNOCENT_WORDS.reduce((text, word) => text.split(word).join('_'), key)
  if (RESERVED_USERNAMES.has(key) || BLOCKED_FRAGMENTS.some(fragment => scanned.includes(fragment))) return { ok: false, reason: 'RESERVED' }
  return { ok: true, username, key }
}
