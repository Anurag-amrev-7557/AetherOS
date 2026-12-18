import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export type AetherTheme = 'dark' | 'light';
export type AetherDensity = 'editorial' | 'command';

interface ThemeContextValue {
  theme: AetherTheme;
  setTheme: (theme: AetherTheme) => void;
  toggleTheme: () => void;
  density: AetherDensity;
  setDensity: (density: AetherDensity) => void;
  toggleDensity: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const STORAGE_KEY = 'aether-notion-theme';
const DENSITY_STORAGE_KEY = 'aether-notion-density';

function readInitialTheme(): AetherTheme {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage read errors
  }
  return 'dark';
}

function readInitialDensity(): AetherDensity {
  if (typeof window === 'undefined') return 'editorial';
  try {
    const saved = localStorage.getItem(DENSITY_STORAGE_KEY);
    if (saved === 'editorial' || saved === 'command') return saved;
  } catch {
    // Ignore storage read errors
  }
  return 'editorial';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<AetherTheme>(readInitialTheme);
  const [density, setDensityState] = useState<AetherDensity>(readInitialDensity);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage write errors
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.density = density;
    try {
      localStorage.setItem(DENSITY_STORAGE_KEY, density);
    } catch {
      // Ignore storage write errors
    }
  }, [density]);

  const setTheme = useCallback((next: AetherTheme) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setDensity = useCallback((next: AetherDensity) => {
    setDensityState(next);
  }, []);

  const toggleDensity = useCallback(() => {
    setDensityState((prev) => (prev === 'editorial' ? 'command' : 'editorial'));
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === 'l'
      ) {
        event.preventDefault();
        toggleTheme();
        return;
      }
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key === '.') {
        event.preventDefault();
        toggleDensity();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleTheme, toggleDensity]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme,
      toggleTheme,
      density,
      setDensity,
      toggleDensity,
    }),
    [theme, setTheme, toggleTheme, density, setDensity, toggleDensity],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}
