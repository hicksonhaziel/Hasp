'use client';

import { createContext, useContext, useEffect } from 'react';
import { getThemeStyleVars, type ThemeMode } from '@hasp/ui';

interface ThemeContextValue {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  toggle: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: 'light',
  setMode: () => undefined,
  toggle: () => undefined,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const mode: ThemeMode = 'light';

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = 'light';
    root.classList.remove('dark');
    const vars = getThemeStyleVars('light');
    for (const [k, v] of Object.entries(vars)) {
      root.style.setProperty(k, v);
    }
    try {
      window.localStorage.setItem('hasp-theme', 'light');
    } catch {
      // ignore storage errors
    }
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        mode,
        setMode: () => undefined,
        toggle: () => undefined,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
