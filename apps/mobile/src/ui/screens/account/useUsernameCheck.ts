import { useEffect, useState } from 'react'
import { usernameSchema } from '@scorelogic/contracts'
import type { Services } from '../../services.ts'

export type UsernameStatus = 'idle' | 'invalid' | 'checking' | 'available' | 'taken' | 'reserved' | 'unknown'
export const USERNAME_CHECK_DELAY_MS = 400

/** Tone of the status line: refusals read as errors, a free name as good news. */
export const usernameTone = (status: UsernameStatus): 'muted' | 'good' | 'bad' =>
  status === 'available' ? 'good' : status === 'taken' || status === 'reserved' || status === 'invalid' ? 'bad' : 'muted'

/** Copy shown under a username field for each status; null shows nothing. */
export const usernameHint: Record<UsernameStatus, string | null> = {
  idle: null, invalid: 'Use 3–20 letters, numbers or _.', checking: 'Checking…', available: 'Available',
  taken: 'This username is taken.', reserved: 'This username is not allowed.', unknown: null,
}

/**
 * Live username check for the sign-up and username forms. The format is checked at once on the device; whether the
 * name is free (or allowed) is asked from the server 400 ms after typing stops. `current` (the player's own name) is
 * available without a request. Offline or failed checks report `unknown`; the server decides on save anyway.
 */
export function useUsernameCheck(services: Services, name: string, current: string | null = null): UsernameStatus {
  const trimmed = name.trim()
  const valid = usernameSchema.safeParse(trimmed).success
  const own = current !== null && trimmed.toLowerCase() === current.toLowerCase()
  const [result, setResult] = useState<{ name: string; status: UsernameStatus } | null>(null)
  useEffect(() => {
    if (!valid || own) return
    let live = true
    const timer = setTimeout(() => {
      void services.client.checkUsername(trimmed)
        .then(answer => { if (live) setResult({ name: trimmed, status: answer.available ? 'available' : answer.reason === 'TAKEN' ? 'taken' : answer.reason === 'RESERVED' ? 'reserved' : 'invalid' }) })
        .catch(() => { if (live) setResult({ name: trimmed, status: 'unknown' }) })
    }, USERNAME_CHECK_DELAY_MS)
    return () => { live = false; clearTimeout(timer) }
  }, [services, trimmed, valid, own])
  if (!trimmed) return 'idle'
  if (!valid) return 'invalid'
  if (own) return 'available'
  return result?.name === trimmed ? result.status : 'checking'
}
