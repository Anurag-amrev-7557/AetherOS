import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  CheckCircle2,
  Download,
  FileArchive,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import { useDatabase, useObjects } from '@/core/db';
import { Badge, IconButton } from '@/design/primitives';
import { NotionMarkdownImporter } from './NotionMarkdownImporter';
import {
  exportFullWorkspaceZip,
  triggerBrowserDownload,
  type BackupManifest,
} from './workspaceExporter';
import {
  inspectBackupZip,
  restoreWorkspaceFromZip,
  type RestoreMode,
} from './workspaceRestorer';
import { useDialogFocus } from '@/core/ui/useDialogFocus';

export interface ExportRestoreModalProps {
  open: boolean;
  initialTab?: 'export' | 'import' | 'restore';
  initialImportFiles?: File[] | null;
  onConsumeInitialImportFiles?: () => void;
  onClose: () => void;
  onNotify: (message: string) => void;
}

export function ExportRestoreModal({
  open,
  initialTab = 'export',
  initialImportFiles,
  onConsumeInitialImportFiles,
  onClose,
  onNotify,
}: ExportRestoreModalProps) {
  const dialogRef = useDialogFocus(open, onClose);
  const { db, userId } = useDatabase();
  const { data: allObjects } = useObjects(undefined, { includeArchived: true });
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<'export' | 'import' | 'restore'>(initialTab);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
    }
  }, [open, initialTab]);
  const [progressStage, setProgressStage] = useState<string | null>(null);
  const [lastManifest, setLastManifest] = useState<BackupManifest | null>(null);

  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [inspectedManifest, setInspectedManifest] =
    useState<BackupManifest | null>(null);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  if (!open) return null;

  const notesCount = allObjects.filter((o) => o.type === 'note').length;
  const vaultCount = allObjects.filter((o) => o.type === 'bookmark').length;
  const peopleCount = allObjects.filter((o) => o.type === 'person').length;
  const tasksCount = allObjects.filter((o) => o.type === 'task').length;

  const handleExport = async () => {
    setErrorMsg(null);
    setProgressStage('Preparing backup…');
    try {
      const { blob, filename, manifest } = await exportFullWorkspaceZip(
        db,
        setProgressStage,
        userId,
      );
      setLastManifest(manifest);
      triggerBrowserDownload(blob, filename);
      onNotify(`Exported ${filename}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setProgressStage(null);
    }
  };

  const handleInspectFile = async (file: File) => {
    setErrorMsg(null);
    setInspectedManifest(null);
    setPendingFile(file);
    try {
      const manifest = await inspectBackupZip(file);
      setInspectedManifest(manifest);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid backup file');
      setPendingFile(null);
    }
  };

  const handleRestore = async () => {
    if (!pendingFile) return;
    setErrorMsg(null);
    setProgressStage('Restoring backup…');
    try {
      const manifest = await restoreWorkspaceFromZip({
        file: pendingFile,
        db,
        defaultUserId: userId,
        mode: restoreMode,
        onProgress: setProgressStage,
      });
      onNotify(
        `Restored ${manifest.counts.objects} objects (${restoreMode} mode)`,
      );
      setPendingFile(null);
      setInspectedManifest(null);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Restore failed');
    } finally {
      setProgressStage(null);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) {
      void handleInspectFile(file);
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Settings and Portable Backup"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="notion-popover-shadow w-full max-w-lg overflow-hidden rounded-[18px] border border-[var(--aether-border-hairline)] bg-[var(--aether-bg-popover)]">
        <div className="flex h-12 items-center justify-between border-b border-[var(--aether-border-hairline)] px-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[var(--aether-text-primary)]">
            <FileArchive className="h-4 w-4 text-[var(--accent-text)]" />
            <span>Settings & Portable Backup</span>
          </div>
          <IconButton label="Close backup modal" onClick={onClose}>
            <X className="h-4 w-4" />
          </IconButton>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-[var(--aether-border-hairline)] px-4">
          {(['export', 'import', 'restore'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setTab(t);
                setErrorMsg(null);
              }}
              className={`border-b-2 px-3 py-2.5 text-xs font-medium transition-colors ${
                tab === t
                  ? 'border-[var(--accent-primary)] text-[var(--aether-text-primary)]'
                  : 'border-transparent text-[var(--aether-text-secondary)] hover:text-[var(--aether-text-primary)]'
              }`}
            >
              {t === 'export'
                ? 'Export (.aether.zip)'
                : t === 'import'
                  ? 'Import (Notion / Obsidian)'
                  : 'Restore Backup'}
            </button>
          ))}
        </div>

        <div className="p-5">
          {tab === 'import' ? (
            <NotionMarkdownImporter
              initialFiles={initialImportFiles}
              onConsumeInitialFiles={onConsumeInitialImportFiles}
              onImportComplete={({ importedNotes, importedBookmarks }) => {
                onNotify(
                  `Imported ${importedNotes} notes & ${importedBookmarks} Vault articles`,
                );
              }}
            />
          ) : tab === 'export' ? (
            <div className="flex flex-col gap-4">
              <p className="text-xs leading-relaxed text-[var(--aether-text-secondary)]">
                Download a complete, self-contained archive containing your SQLite Object Graph, binary Yjs CRDT histories, OPFS media/HTML blobs, and human-readable Markdown files.
              </p>

              <div className="grid grid-cols-4 gap-2">
                {[
                  { label: 'Notes', value: notesCount },
                  { label: 'Vault', value: vaultCount },
                  { label: 'People', value: peopleCount },
                  { label: 'Tasks', value: tasksCount },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-[14px] border border-[var(--aether-border-hairline)] bg-[var(--aether-bg-canvas)] p-2.5 text-center"
                  >
                    <div className="tabular-nums text-base font-semibold text-[var(--aether-text-primary)]">
                      {stat.value}
                    </div>
                    <div className="text-[13px] text-[var(--aether-text-secondary)]">
                      {stat.label}
                    </div>
                  </div>
                ))}
              </div>

              {lastManifest && (
                <div className="flex items-center justify-between rounded-[14px] border border-[var(--aether-border-hairline)] bg-[var(--aether-bg-canvas)] px-3 py-2 text-xs">
                  <span className="flex items-center gap-1.5 text-[var(--aether-success)]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Last export verified ({lastManifest.counts.objects} objects,{' '}
                    {lastManifest.counts.crdtDocs} CRDTs)
                  </span>
                  <span className="tabular-nums text-[13px] text-[var(--aether-text-secondary)]">
                    SHA-256: {lastManifest.workspaceSha256.slice(0, 8)}
                  </span>
                </div>
              )}

              {progressStage && (
                <div className="text-xs text-[var(--accent-text)]">{progressStage}</div>
              )}

              {errorMsg && (
                <div className="text-xs text-[var(--aether-rose)]">{errorMsg}</div>
              )}

              <button
                type="button"
                disabled={Boolean(progressStage)}
                onClick={() => {
                  void handleExport();
                }}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-[14px] bg-[var(--accent-action-bg)] px-4 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-action-hover)] disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Full Portable Backup (.aether.zip)</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-[18px] border-2 border-dashed p-6 text-center transition-colors ${
                  dragging
                    ? 'border-[var(--accent-primary)] bg-[var(--aether-accent-muted)]'
                    : 'border-[var(--aether-border-hairline)] bg-[var(--aether-bg-canvas)] hover:border-[var(--accent-primary)]'
                }`}
              >
                <Upload className="mb-2 h-6 w-6 text-[var(--accent-text)]" />
                <p className="text-xs font-medium text-[var(--aether-text-primary)]">
                  {pendingFile
                    ? pendingFile.name
                    : 'Drop .aether.zip here or click to browse'}
                </p>
                <p className="mt-1 text-[13px] text-[var(--aether-text-secondary)]">
                  SHA-256 integrity is verified before modifying local storage
                </p>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".zip"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleInspectFile(file);
                  }}
                />
              </div>

              {inspectedManifest && (
                <div className="flex flex-col gap-3 rounded-[14px] border border-[var(--aether-border-hairline)] bg-[var(--aether-bg-canvas)] p-3">
                  <div className="flex items-center justify-between">
                    <Badge tone="success">
                      <ShieldCheck className="h-3 w-3" />
                      SHA-256 Verified
                    </Badge>
                    <span className="tabular-nums text-[13px] text-[var(--aether-text-secondary)]">
                      {inspectedManifest.exportedAt.slice(0, 10)}
                    </span>
                  </div>

                  <div className="text-xs text-[var(--aether-text-secondary)]">
                    {inspectedManifest.counts.objects} objects ·{' '}
                    {inspectedManifest.counts.edges} edges ·{' '}
                    {inspectedManifest.counts.crdtDocs} CRDTs ·{' '}
                    {inspectedManifest.counts.blobs} blobs
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {(
                      [
                        { id: 'merge', label: 'Merge with Current' },
                        { id: 'replace', label: 'Clean Replace' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setRestoreMode(m.id)}
                        className={`rounded-[10px] border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                          restoreMode === m.id
                            ? 'border-[var(--accent-primary)] bg-[var(--aether-accent-muted)] text-[var(--aether-text-primary)]'
                            : 'border-[var(--aether-border-hairline)] bg-[var(--aether-bg-surface)] text-[var(--aether-text-secondary)]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {progressStage && (
                <div className="text-xs text-[var(--accent-text)]">{progressStage}</div>
              )}

              {errorMsg && (
                <div className="text-xs text-[var(--aether-rose)]">{errorMsg}</div>
              )}

              <button
                type="button"
                disabled={!inspectedManifest || Boolean(progressStage)}
                onClick={() => {
                  void handleRestore();
                }}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-[14px] bg-[var(--accent-action-bg)] px-4 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-action-hover)] disabled:opacity-40"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Restore Workspace</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
