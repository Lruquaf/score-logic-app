import type { MetadataRoute } from 'next'

import { getSiteMetadataBase } from '@/lib/share-preview/metadata'

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getSiteMetadataBase()?.origin ?? 'https://scorelogic.app'
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/api/']
    },
    sitemap: `${baseUrl}/sitemap.xml`
  }
}
