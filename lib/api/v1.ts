import { AsyncLocalStorage } from 'node:async_hooks'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { ZodError } from 'zod'

import { InvalidJsonBodyError, RequestBodyTooLargeError } from '@/lib/api/body'
import { NativeAuthError } from '@/lib/auth/native/errors'
import { requireNativeRequest } from '@/lib/auth/native/request'
import { captureServerError } from '@/lib/observability/server'
import { PuzzleMutationConflict } from '@/lib/services/puzzle-mutations'
import { addBusinessDateDays, resolveBusinessDate } from '@/lib/time/businessDate'

const timeZone = 'Europe/Istanbul' as const
let nextDateCache: { date: string; next: string } | undefined
export function apiMeta(now = new Date()) {
  const businessDate = resolveBusinessDate(now, timeZone)
  if (nextDateCache?.date !== businessDate) {
    // Resolve the timezone boundary through Intl, without assuming a UTC offset.
    const target = addBusinessDateDays(businessDate, 1)
    let low = now.getTime(), high = low + 30 * 3_600_000
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2)
      if (resolveBusinessDate(new Date(middle), timeZone) < target) low = middle
      else high = middle
    }
    nextDateCache = { date: businessDate, next: new Date(high).toISOString() }
  }
  return { apiVersion: '1' as const, serverTime: now.toISOString(), businessDate, timeZone, nextDailyAt: nextDateCache.next }
}
// Client contract capability. Installed apps parse attempt summaries and progress strictly, so every field
// added after their contract is removed from v1 responses unless the request declares
// `X-ScoreLogic-Contract` at or above the version that introduced it:
//   1.3: attempt `timingMode`, `activeSince` (server-measured active play time)
//   1.4: attempt `stars`, progress / progress item `bestStars` (stars-v1), native user `username`
// Stored command receipts keep the full shape; stripping happens when serializing.
export const CONTRACT_HEADER = 'x-scorelogic-contract'
export const ACTIVE_TIMING_CONTRACT = '1.3'
export const STARS_CONTRACT = '1.4'
const contractScope = new AsyncLocalStorage<{ minor: number }>()
/** Declared contract minor for major 1; a missing or malformed header counts as 1.2, a later major as newest. */
export function clientContractMinor(request: Request): number {
  const match = /^(\d+)\.(\d+)(?:\.\d+)?$/.exec(request.headers.get(CONTRACT_HEADER)?.trim() ?? '')
  if (!match) return 2
  const major = Number(match[1]), minor = Number(match[2])
  return major > 1 ? Infinity : major === 1 ? minor : 2
}
export function supportsActiveTiming(request: Request) {
  return clientContractMinor(request) >= 3
}
export function withClientContract<T>(request: Request, operation: () => T): T {
  return contractScope.run({ minor: clientContractMinor(request) }, operation)
}
function isAttemptSummary(value: Record<string, unknown>) {
  return typeof value.id === 'string' && 'submissionCount' in value && 'kind' in value && 'status' in value
}
/** The native session user: `id`, `email` and `isAnonymous`. */
function isNativeUser(value: Record<string, unknown>) {
  return typeof value.id === 'string' && 'email' in value && 'isAnonymous' in value
}
/** A progress envelope or a user progress item: both carry `puzzleId` and `status`. */
function isProgressRecord(value: Record<string, unknown>) {
  return typeof value.puzzleId === 'string' && 'status' in value
}
/** Removes fields newer than the client's declared contract anywhere in a v1 payload. */
export function shapeForClientContract<T>(value: T): T {
  const minor = contractScope.getStore()?.minor ?? 2
  if (minor >= 4) return value
  const strip = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(strip)
    if (!item || typeof item !== 'object' || Object.getPrototypeOf(item) !== Object.prototype) return item
    const record = item as Record<string, unknown>
    const attempt = isAttemptSummary(record), progress = isProgressRecord(record), user = isNativeUser(record)
    return Object.fromEntries(Object.entries(record)
      .filter(([key]) => !(attempt && minor < 3 && (key === 'timingMode' || key === 'activeSince')))
      .filter(([key]) => !(attempt && key === 'stars') && !(progress && key === 'bestStars') && !(user && key === 'username'))
      .map(([key, entry]) => [key, strip(entry)]))
  }
  return strip(value) as T
}
function headersFor(response: NextResponse) {
  response.headers.set('Cache-Control', 'private, no-store')
  response.headers.set('Vary', 'Authorization, Cookie')
  response.headers.set('X-ScoreLogic-API-Version', '1')
  return response
}
export function v1Success<T>(data: T, status = 200) {
  return headersFor(NextResponse.json({ data: shapeForClientContract(data), meta: apiMeta() }, { status }))
}
export function v1Error(status: number, code: string, message: string, details?: Record<string, unknown>) {
  // Conflict details carry canonical progress, so they are shaped too.
  return headersFor(NextResponse.json({ error: { code, message, ...(details ? { details: shapeForClientContract(details) } : {}) }, meta: apiMeta() }, { status }))
}
export function v1Caught(error: unknown, context: string) {
  if (error instanceof NativeAuthError) return v1Error(error.status, error.code, error.message, error.details)
  if (error instanceof PuzzleMutationConflict) return v1Error(409, 'CONFLICT', error.message, { reason: error.reason, ...error.details })
  if (error instanceof RequestBodyTooLargeError) return v1Error(413, 'PAYLOAD_TOO_LARGE', 'The request is too large.')
  if (error instanceof InvalidJsonBodyError) return v1Error(400, 'BAD_REQUEST', 'A valid JSON request is required.')
  if (error instanceof ZodError) return v1Error(400, 'BAD_REQUEST', 'The request does not match the API contract.', { issues: error.flatten() })
  captureServerError(error, context)
  return v1Error(500, 'INTERNAL_ERROR', 'Unexpected server error.')
}
export async function adaptLegacyResponse(response: Response) {
  const body = await response.json()
  const converted = response.ok ? v1Success(body, response.status)
    : v1Error(response.status, body.error?.code ?? 'INTERNAL_ERROR', body.error?.message ?? 'Unexpected server error.', body.error?.details)
  for (const [key, value] of response.headers) {
    if (/^(?:ratelimit|x-ratelimit|retry-after|x-scorelogic-revision)/i.test(key)) converted.headers.set(key, value)
  }
  return converted
}
export async function v1Read<Args extends unknown[]>(request: NextRequest, handler: (request: NextRequest, ...args: Args) => Promise<Response>, ...args: Args) {
  return withClientContract(request, async () => {
    try {
      await requireNativeRequest(request)
      return await adaptLegacyResponse(await handler(request, ...args))
    } catch (error) { return v1Caught(error, 'Native API read') }
  })
}
