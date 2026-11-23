import type { Metadata, Viewport } from 'next'
import { connection } from 'next/server'

import { Analytics } from '@/components/Analytics'
import { QueryProvider } from '@/components/providers/QueryProvider'
import { resolveMetadataBase } from '@/lib/share-preview/metadata'

import '@/app/globals.css'

export function generateMetadata(): Metadata {
  return {
    // Read per request so the canonical origin follows the deployed AUTH_URL.
    metadataBase: resolveMetadataBase(process.env.AUTH_URL ?? process.env.NEXTAUTH_URL),
    title: {
      default: 'ScoreLogic',
      template: '%s | ScoreLogic'
    },
    description: 'Football deduction puzzles built from final standings and hidden scorelines.',
    applicationName: 'ScoreLogic',
    // The default share image comes from app/opengraph-image.tsx.
    openGraph: {
      title: 'ScoreLogic',
      description: 'Football deduction puzzles built from final standings and hidden scorelines.',
      type: 'website',
      siteName: 'ScoreLogic'
    },
    twitter: {
      card: 'summary_large_image'
    }
  }
}

export const viewport: Viewport = {
  themeColor: '#2F6F45'
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The strict CSP nonce comes from this request. Prerendered HTML cannot
  // carry it, so its scripts would be blocked before the game hydrates.
  await connection()
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body className="scorelogic-shell min-h-screen text-[var(--ink)] antialiased">
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-[var(--radius-md)] focus:bg-[var(--field)] focus:px-4 focus:py-3 focus:text-sm focus:font-bold focus:text-white"
        >
          Skip to content
        </a>
        <QueryProvider>
          <div id="main-content">{children}</div>
        </QueryProvider>
        <Analytics />
      </body>
    </html>
  )
}
