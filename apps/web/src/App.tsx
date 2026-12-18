import { DatabaseProvider } from '@/core/db';
import { AppShell } from '@/core/shell';
import { SmoothCaretOverlay } from '@/core/ui/SmoothCaretOverlay';
import { ThemeProvider } from '@/design/ThemeProvider';

export function App() {
  return (
    <ThemeProvider>
      <DatabaseProvider>
        <AppShell />
        <SmoothCaretOverlay />
      </DatabaseProvider>
    </ThemeProvider>
  );
}
