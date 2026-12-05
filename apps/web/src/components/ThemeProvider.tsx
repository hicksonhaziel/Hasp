'use client';

import { createContext, useContext, useEffect, useState } from 'react';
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
  const [mode, setModeState] = useState<ThemeMode>('light');

  useEffect(() => {
    const saved = window.localStorage.getItem('hasp-theme');
    const preferred: ThemeMode =
      saved === 'dark' || saved === 'light'
        ? saved
        : window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light';
    setModeState(preferred);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = mode;
    const vars = getThemeStyleVars(mode);
    for (const [k, v] of Object.entries(vars)) {
      root.style.setProperty(k, v);
    }
    window.localStorage.setItem('hasp-theme', mode);
  }, [mode]);

  return (
    <ThemeContext.Provider
      value={{
        mode,
        setMode: setModeState,
        toggle: () => setModeState((m) => (m === 'light' ? 'dark' : 'light')),
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
