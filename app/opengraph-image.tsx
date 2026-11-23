import { BrandCard, renderShareImage } from '@/lib/share-preview/image'
import { SHARE_IMAGE_SIZE } from '@/lib/share-preview/metadata'
import { SHARE_TAGLINE } from '@/lib/share-preview/model'

export const runtime = 'nodejs'
export const alt = `ScoreLogic: ${SHARE_TAGLINE}`
export const size = SHARE_IMAGE_SIZE
export const contentType = 'image/png'

export default function Image() {
  return renderShareImage(<BrandCard />, {
    cacheControl: 'public, max-age=86400, stale-while-revalidate=604800'
  })
}
