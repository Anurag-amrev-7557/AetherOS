import { useState, type FormEvent } from 'react';
import { Cloud, LogOut, Mail, X } from 'lucide-react';
import { useDatabase } from '@/core/db';
import { Badge, IconButton } from '@/design/primitives';
import { useDialogFocus } from '@/core/ui/useDialogFocus';

export interface CloudSyncPopoverProps {
  open: boolean;
  onClose: () => void;
}

export function CloudSyncPopover({ open, onClose }: CloudSyncPopoverProps) {
  const dialogRef = useDialogFocus(open, onClose);
  const { cloudConfigured, connector, session, syncStatus } = useDatabase();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMode, setAuthMode] = useState<'magic' | 'password'>('magic');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!connector || !email.trim()) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      if (authMode === 'magic') {
        const { error } = await connector.client.auth.signInWithOtp({
          email: email.trim(),
        });
        if (error) throw error;
        setStatusMsg('Magic link sent — check your inbox.');
      } else {
        const { error } = await connector.client.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        setStatusMsg('Signed in.');
        onClose();
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (!connector) return;
    await connector.client.auth.signOut();
    onClose();
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Account and Cloud Sync"
      className="fixed top-12 right-4 z-50 w-80"
    >
      <div
        className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-[var(--text-primary)]"
        style={{ boxShadow: 'var(--shadow-popover)' }}
      >
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Cloud className="h-4 w-4 text-[var(--accent-primary)]" />
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              Account & Cloud Sync
            </span>
          </div>
          <IconButton label="Close cloud sync popover" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
          </IconButton>
        </div>

        {!cloudConfigured ? (
          <div className="flex flex-col gap-2 text-xs text-[var(--text-secondary)]">
            <Badge tone="neutral" className="self-start">
              Local-Only OPFS Mode
            </Badge>
            <p className="leading-relaxed">
              Cloud environment variables (<code>VITE_SUPABASE_URL</code>,{' '}
              <code>VITE_POWERSYNC_URL</code>) are unset. All data persists locally in OPFS SQLite.
            </p>
          </div>
        ) : session ? (
          <div className="flex flex-col gap-3">
            <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 text-xs">
              <div className="text-[var(--text-secondary)]">Signed in as</div>
              <div className="mt-0.5 truncate font-medium text-[var(--text-primary)]">
                {session.user.email ?? session.user.id}
              </div>
              <div className="mt-2 flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Status</span>
                <Badge tone="success">{syncStatus}</Badge>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
              Your local-only workspace stays separate and is not copied into
              this account automatically.
            </p>
            <button
              type="button"
              onClick={() => {
                void handleSignOut();
              }}
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              void handleSubmit(e);
            }}
            className="flex flex-col gap-2.5"
          >
            <div className="grid grid-cols-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 text-[13px]">
              <button
                type="button"
                onClick={() => setAuthMode('magic')}
                className={`rounded-[10px] py-1 font-medium ${
                  authMode === 'magic'
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Magic Link
              </button>
              <button
                type="button"
                onClick={() => setAuthMode('password')}
                className={`rounded-[10px] py-1 font-medium ${
                  authMode === 'password'
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                Password
              </button>
            </div>

            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.com"
              aria-label="Email address"
              className="h-8 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[var(--accent-primary)] focus:outline-none"
            />

            {authMode === 'password' && (
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                aria-label="Password"
                className="h-8 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
            )}

            {statusMsg && (
              <p className="text-[13px] text-[var(--text-secondary)]">{statusMsg}</p>
            )}

            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[10px] bg-[var(--accent-action-bg)] text-xs font-medium text-white hover:bg-[var(--accent-action-hover)] disabled:opacity-40"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>
                {busy
                  ? 'Sending…'
                  : authMode === 'magic'
                    ? 'Send Magic Link'
                    : 'Sign In'}
              </span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
