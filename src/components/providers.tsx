'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { I18nProvider, type Lang } from '@/lib/i18n';
import { ThemeProvider, type Theme } from '@/lib/theme';
import { ApiProvider } from '@/lib/api/provider';

const DemoContext = createContext(false);

/** "Continue with Google": `on`, `setup` (in development without the Google keys: shown, but says what is missing) or `off`. */
export type GoogleButtonState = 'on' | 'setup' | 'off';
const GoogleContext = createContext<GoogleButtonState>('off');
export const useGoogleButton = () => useContext(GoogleContext);

/** True on a demo deployment (DEMO_MODE=on): sign-in uses one shared code and pages say so. */
export const useDemo = () => useContext(DemoContext);

export function Providers({ lang, theme, demo = false, google = 'off', children }: { lang: Lang; theme: Theme; demo?: boolean; google?: GoogleButtonState; children: ReactNode }) {
  return (
    <DemoContext.Provider value={demo}>
      <GoogleContext.Provider value={google}>
        <ThemeProvider initialTheme={theme}>
          <I18nProvider initialLang={lang}>
            <ApiProvider>{children}</ApiProvider>
          </I18nProvider>
        </ThemeProvider>
      </GoogleContext.Provider>
    </DemoContext.Provider>
  );
}
