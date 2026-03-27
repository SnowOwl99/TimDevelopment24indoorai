import type { Metadata } from 'next'
import '../styles/globals.css'
import { MsalProvider } from '@/components/auth/MsalProvider'
import { ThemeProvider } from '@/components/theme/ThemeProvider'
import { I18nProvider } from '@/components/providers/I18nProvider'
import { QueryProvider } from '@/components/providers/QueryProvider'

export const metadata: Metadata = {
  title: '24Indoor.AI',
  description: '24Indoor.AI Platform',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <MsalProvider>
          <QueryProvider>
            <ThemeProvider defaultTheme="system">
              <I18nProvider>
                {children}
              </I18nProvider>
            </ThemeProvider>
          </QueryProvider>
        </MsalProvider>
      </body>
    </html>
  )
}
