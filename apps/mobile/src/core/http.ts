import type { Envelope, Meta } from './types.ts'
import { apiMetaSchema } from '@scorelogic/contracts'

export class ApiError extends Error {
  status: number
  code: string
  details?: Record<string, unknown>
  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.details = details
  }
}

/**
 * Every v1 request declares the public contract it parses. 1.3 accepts the optional attempt timing fields
 * (timingMode/activeSince) and the resume/pause commands; 1.4 adds attempt `stars` and progress `bestStars`;
 * 1.5 parses every response tolerantly (unknown fields stripped, unknown enum values kept).
 * Without it the server strips the newer fields and refuses those commands.
 */
export const CONTRACT_HEADER = 'X-ScoreLogic-Contract'
export const CONTRACT_VERSION = '1.5'

export type Transport = (input: string, init?: RequestInit) => Promise<Response>
export interface Parser<T> { parse(value: unknown): T }

export function clientIdentity(platform: 'ios' | 'android' | 'web', appVersion: string, contractsVersion: string) {
  return `${platform}/${appVersion}/${contractsVersion}`
}
export function withClientHeader(transport: Transport, value: string): Transport {
  return (input, init) => transport(input, { ...init, headers: { ...(init?.headers as Record<string, string> | undefined), 'X-ScoreLogic-Client': value } })
}

export function assertApiOrigin(value: string, allowLocal = false) {
  const url = new URL(value)
  const local = ['localhost', '127.0.0.1', '10.0.2.2'].includes(url.hostname)
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/' || (url.protocol !== 'https:' && !(allowLocal && local && url.protocol === 'http:'))) {
    throw new Error('Use an HTTPS API origin. Local HTTP is only allowed in a development build.')
  }
  return value.replace(/\/$/, '')
}

export function readEnvelope<T>(input: unknown, parser?: Parser<T>): Envelope<T> {
  if (!input || typeof input !== 'object') throw new ApiError(0, 'INVALID_RESPONSE', 'The server returned an unreadable response.')
  const { data, meta } = input as { data?: unknown; meta?: Meta }
  const checkedMeta = apiMetaSchema.safeParse(meta)
  if (!checkedMeta.success) {
    throw new ApiError(0, 'INVALID_RESPONSE', 'The server API version or time information is invalid.')
  }
  try { return { data: parser ? parser.parse(data) : data as T, meta: checkedMeta.data } }
  catch { throw new ApiError(0, 'INVALID_RESPONSE', 'The server returned incompatible data. Update the app or try again later.') }
}

/** Caller headers are kept; the contract header always wins over a caller value. */
function contractHeaders(extra: RequestInit['headers']): Record<string, string> {
  const own = Object.fromEntries(Object.entries((extra ?? {}) as Record<string, string>).filter(([name]) => name.toLowerCase() !== CONTRACT_HEADER.toLowerCase()))
  return { Accept: 'application/json', 'Content-Type': 'application/json', ...own, [CONTRACT_HEADER]: CONTRACT_VERSION }
}

export async function request<T>(transport: Transport, origin: string, path: string, options: RequestInit = {}, parser?: Parser<T>): Promise<Envelope<T>> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 15_000)
  try {
    const response = await transport(`${origin}/api/v1${path}`, { ...options, signal: controller.signal, headers: contractHeaders(options.headers) })
    let body: unknown
    try { body = await response.json() }
    catch { throw new ApiError(response.status, 'INVALID_RESPONSE', 'The server response could not be read. Your draft is still saved.') }
    if (!response.ok) {
      const error = (body as { error?: { code?: string; message?: string; details?: Record<string, unknown> } }).error
      throw new ApiError(response.status, error?.code ?? 'REQUEST_FAILED', error?.message ?? 'The request failed. Your draft is still saved.', error?.details)
    }
    return readEnvelope(body, parser)
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(0, 'CONNECTION_LOST', 'Could not confirm the request. Reconnect and retry the same operation; your draft is saved on this device.')
  } finally { clearTimeout(timeout) }
}
