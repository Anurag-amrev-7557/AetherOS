import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  FileText,
  FolderArchive,
  Image as ImageIcon,
  Upload,
} from 'lucide-react';
import { useDatabase } from '@/core/db';
import {
  analyzeImportSources,
  executeMarkdownImport,
  type ImportAnalysisPlan,
  type ImportDestination,
} from './markdownImporter';

export interface NotionMarkdownImporterProps {
  initialFiles?: File[] | null;
  onConsumeInitialFiles?: () => void;
  onImportComplete?: (summary: {
    importedNotes: number;
    importedBookmarks: number;
  }) => void;
}

export function NotionMarkdownImporter({
  initialFiles,
  onConsumeInitialFiles,
  onImportComplete,
}: NotionMarkdownImporterProps) {
  const { db, userId } = useDatabase();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [plan, setPlan] = useState<ImportAnalysisPlan | null>(null);
  const [progressText, setProgressText] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultSummary, setResultSummary] = useState<{
    importedNotes: number;
    importedBookmarks: number;
    importedAssets: number;
    createdLinks: number;
  } | null>(null);

  const handleFilesSelected = async (files: File[]) => {
    if (files.length === 0) return;
    setErrorMsg(null);
    setResultSummary(null);
    setProgressText('Scanning Markdown files & archive structure…');

    try {
      const analyzed = await analyzeImportSources(files);
      if (analyzed.documents.length === 0) {
        setErrorMsg('No .md files found in the selected file or ZIP archive.');
        setPlan(null);
      } else {
        setPlan(analyzed);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to inspect archive.',
      );
    } finally {
      setProgressText(null);
    }
  };

  useEffect(() => {
    if (!initialFiles || initialFiles.length === 0) return;
    void handleFilesSelected(initialFiles).then(() => {
      onConsumeInitialFiles?.();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles]);

  const toggleDocumentDestination = (docId: string) => {
    if (!plan) return;
    setPlan({
      ...plan,
      documents: plan.documents.map((d) =>
        d.id === docId
          ? {
              ...d,
              destination: (d.destination === 'studio'
                ? 'vault'
                : 'studio') as ImportDestination,
            }
          : d,
      ),
    });
  };

  const handleRunImport = async () => {
    if (!plan) return;
    setErrorMsg(null);

    try {
      const summary = await executeMarkdownImport({
        plan,
        db,
        userId,
        onProgress: (stage, current, total) => {
          setProgressText(`${stage} (${current}/${total})`);
        },
      });
      setResultSummary(summary);
      setPlan(null);
      onImportComplete?.({
        importedNotes: summary.importedNotes,
        importedBookmarks: summary.importedBookmarks,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Import failed.');
    } finally {
      setProgressText(null);
    }
  };

  return (
    <div className="space-y-4">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          void handleFilesSelected(Array.from(e.dataTransfer.files));
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`cursor-pointer rounded-[10px] border border-dashed p-6 text-center transition-colors ${
          isDragging
            ? 'border-[var(--accent-primary)] bg-[var(--aether-accent-muted)]'
            : 'border-[var(--aether-border-hairline)] bg-[var(--aether-bg-canvas)] hover:bg-[var(--aether-bg-interactive)]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".md,.markdown,.zip"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) {
              void handleFilesSelected(Array.from(e.target.files));
            }
          }}
        />
        <Upload className="mx-auto mb-2 h-5 w-5 text-[var(--aether-text-secondary)]" />
        <p className="text-sm font-medium text-[var(--aether-text-primary)]">
          Drop Notion Export <code className="font-mono text-xs">.zip</code> or Obsidian{' '}
          <code className="font-mono text-xs">.md</code> files here
        </p>
        <p className="mt-1 text-xs text-[var(--aether-text-secondary)]">
          Automatically strips Notion UUID suffixes, resolves [[wikilinks]], and embeds local images
        </p>
      </div>

      {progressText && (
        <div className="rounded-[10px] border border-[var(--aether-border-hairline)] bg-[var(--aether-bg-interactive)] px-3 py-2 text-xs text-[var(--aether-text-primary)]">
          {progressText}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-[10px] border border-[var(--aether-rose)]/40 bg-[var(--aether-rose-bg)] px-3 py-2 text-xs text-[var(--aether-rose)]">
          {errorMsg}
        </div>
      )}

      {resultSummary && (
        <div className="flex items-center gap-2.5 rounded-[10px] border border-[var(--aether-success)]/40 bg-[var(--aether-success-bg)] p-3 text-xs text-[var(--aether-text-primary)]">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--aether-success)]" />
          <span>
            Imported <strong>{resultSummary.importedNotes}</strong> Studio notes,{' '}
            <strong>{resultSummary.importedBookmarks}</strong> Vault articles,{' '}
            <strong>{resultSummary.importedAssets}</strong> images, and{' '}
            <strong>{resultSummary.createdLinks}</strong> graph links.
          </span>
        </div>
      )}

      {plan && (
        <div className="overflow-hidden rounded-[10px] border border-[var(--aether-border-hairline)] bg-[var(--aether-bg-canvas)]">
          <div className="flex items-center justify-between border-b border-[var(--aether-border-hairline)] bg-[var(--aether-bg-sidebar)] px-3 py-2 text-xs">
            <div className="flex items-center gap-2 font-medium text-[var(--aether-text-primary)]">
              <FolderArchive className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              <span>
                {plan.documents.length} pages · {plan.assets.length} media assets
              </span>
              <span className="rounded-[10px] bg-[var(--aether-bg-interactive)] px-1.5 py-0.5 font-mono text-[13px] uppercase text-[var(--aether-text-secondary)]">
                {plan.detectedDialect}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPlan(null)}
              className="text-[var(--aether-text-secondary)] hover:text-[var(--aether-text-primary)]"
            >
              Clear
            </button>
          </div>

          <div className="max-h-56 divide-y divide-[var(--aether-border-hairline)] overflow-y-auto">
            {plan.documents.map((doc) => (
              <div
                key={doc.id}
                className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[var(--aether-bg-interactive)]"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-[var(--aether-text-primary)]">
                    {doc.title}
                  </div>
                  <div className="truncate text-[13px] text-[var(--aether-text-secondary)]">
                    {doc.rawFileName} · ~{doc.wordCountEstimate} words
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => toggleDocumentDestination(doc.id)}
                  disabled={!doc.frontmatter.url && doc.destination === 'studio'}
                  title={
                    doc.frontmatter.url
                      ? 'Click to switch between Studio Note and Vault Article'
                      : 'Add a url: frontmatter field to import as a Vault Article'
                  }
                  className={`flex shrink-0 items-center gap-1.5 rounded-[10px] px-2 py-1 text-[13px] font-medium transition-colors ${
                    doc.destination === 'vault'
                      ? 'bg-[var(--aether-success-bg)] text-[var(--aether-success)]'
                      : 'bg-[var(--aether-accent-muted)] text-[var(--accent-text)]'
                  }`}
                >
                  {doc.destination === 'vault' ? (
                    <>
                      <BookOpen className="h-3 w-3" />
                      Vault
                    </>
                  ) : (
                    <>
                      <FileText className="h-3 w-3" />
                      Studio
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-[var(--aether-border-hairline)] bg-[var(--aether-bg-sidebar)] px-3 py-2.5">
            <span className="flex items-center gap-1.5 text-[13px] text-[var(--aether-text-secondary)]">
              <ImageIcon className="h-3.5 w-3.5" />
              All assets stored offline in OPFS
            </span>
            <button
              type="button"
              onClick={() => {
                void handleRunImport();
              }}
              disabled={progressText !== null}
              className="rounded-[10px] bg-[var(--accent-action-bg)] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[var(--accent-action-hover)] disabled:opacity-50"
            >
              Import {plan.documents.length}{' '}
              {plan.documents.length === 1 ? 'Page' : 'Pages'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
