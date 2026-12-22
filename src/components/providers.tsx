'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { I18nProvider, type Lang } from '@/lib/i18n';
import { ThemeProvider, type Theme } from '@/lib/theme';
import { ApiProvider } from '@/lib/api/provider';

const DemoContext = createContext(false);

/** True on a demo deployment (DEMO_MODE=on): sign-in uses one shared code and pages say so. */
export const useDemo = () => useContext(DemoContext);

export function Providers({ lang, theme, demo = false, children }: { lang: Lang; theme: Theme; demo?: boolean; children: ReactNode }) {
  return (
    <DemoContext.Provider value={demo}>
      <ThemeProvider initialTheme={theme}>
        <I18nProvider initialLang={lang}>
          <ApiProvider>{children}</ApiProvider>
        </I18nProvider>
      </ThemeProvider>
    </DemoContext.Provider>
  );
}
