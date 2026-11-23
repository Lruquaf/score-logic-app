import { NextRequest } from 'next/server'

const mocks = vi.hoisted(() => ({
  loadPuzzleSharePreview: vi.fn(),
  evaluateRateLimit: vi.fn(),
  brandCardResponse: vi.fn((cacheControl: string) =>
    new Response('brand', { headers: { 'Content-Type': 'image/png', 'Cache-Control': cacheControl } })
  ),
  renderPuzzleCard: vi.fn(async () => new Response('puzzle', { headers: { 'Content-Type': 'image/png' } }))
}))

vi.mock('@/lib/share-preview/load', () => ({ loadPuzzleSharePreview: mocks.loadPuzzleSharePreview }))
vi.mock('@/lib/share-preview/image', () => ({
  brandCardResponse: mocks.brandCardResponse,
  renderPuzzleCard: mocks.renderPuzzleCard
}))
vi.mock('@/lib/security/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/security/rate-limit')>()),
  evaluateRateLimit: mocks.evaluateRateLimit
}))

import { GET } from '@/app/og/puzzles/[id]/route'

const ID = 'ckscorepuzzledaily000000001'
const preview = { puzzleId: ID, label: 'Daily · 22 Nov 2026', difficulty: 'Medium', table: null }

function call(search = '') {
  const request = new NextRequest(`https://scorelogic.example/og/puzzles/${ID}${search}`, {
    headers: { 'x-forwarded-for': '203.0.113.7' }
  })
  return GET(request, { params: Promise.resolve({ id: ID }) })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.evaluateRateLimit.mockResolvedValue({ success: true })
  mocks.loadPuzzleSharePreview.mockResolvedValue(preview)
})

describe('GET /og/puzzles/[id]', () => {
  it('renders the puzzle card with the parsed challenge', async () => {
    const response = await call('?t=192&h=0')
    expect(await response.text()).toBe('puzzle')
    expect(mocks.renderPuzzleCard).toHaveBeenCalledWith(preview, { seconds: 192, hints: 0 }, expect.any(String))
  })

  it.each(['?t=192&h=0&x=1', '?v=1', '?h=0&t=192', '?t=192'])(
    'redirects %s to the canonical URL without rendering',
    async (search) => {
      const response = await call(search)
      expect(response.status).toBe(308)
      expect(response.headers.get('location')).toMatch(new RegExp(`^/og/puzzles/${ID}(\\?t=192&h=0)?$`))
      expect(mocks.evaluateRateLimit).not.toHaveBeenCalled()
      expect(mocks.loadPuzzleSharePreview).not.toHaveBeenCalled()
    }
  )

  it('serves the memoized brand card for unknown puzzles', async () => {
    mocks.loadPuzzleSharePreview.mockResolvedValue(null)
    const response = await call()
    expect(await response.text()).toBe('brand')
    expect(mocks.renderPuzzleCard).not.toHaveBeenCalled()
  })

  it('falls back to the brand card without a lookup when rate limited', async () => {
    mocks.evaluateRateLimit.mockResolvedValue({ success: false })
    const response = await call()
    expect(response.status).toBe(200)
    expect(await response.text()).toBe('brand')
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect(mocks.loadPuzzleSharePreview).not.toHaveBeenCalled()
  })

  it('fails open to the brand card when the limiter backend is down', async () => {
    mocks.evaluateRateLimit.mockRejectedValue(new Error('redis down'))
    const response = await call()
    expect(await response.text()).toBe('brand')
    expect(mocks.loadPuzzleSharePreview).not.toHaveBeenCalled()
  })

  it('keys the limiter by client IP under its own rule', async () => {
    await call()
    expect(mocks.evaluateRateLimit).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'share-image' }),
      expect.stringMatching(/ip:/)
    )
  })
})
