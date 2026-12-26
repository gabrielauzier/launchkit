import type { ReactNode } from 'react'
import { DesignSystemProvider } from '@launchkit/design-system'

import { useDateLocale, useDisplayLocale } from '@/hooks/use-display-locale'

/**
 * Hands the locales the app resolves (the UI language and the admin-wide
 * number and date formats) to the components of the design system. The app's
 * hooks read the admin formats with react-query, so this sits below the
 * `QueryClientProvider`.
 */
export function DesignSystemBridge({ children }: { children: ReactNode }) {
  const displayLocale = useDisplayLocale()
  const dateLocale = useDateLocale()

  return (
    <DesignSystemProvider displayLocale={displayLocale} dateLocale={dateLocale}>
      {children}
    </DesignSystemProvider>
  )
}
