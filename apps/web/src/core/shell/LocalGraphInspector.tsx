import { useState } from 'react';
import { Database, Sparkles, Trash2, X } from 'lucide-react';
import { useDatabase, useObjectMutations, useObjects, useTableCounts } from '@/core/db';
import { Badge, IconButton, KbdShortcut, Surface } from '@/design/primitives';

export interface LocalGraphInspectorProps {
  open: boolean;
  activeCanvasId: string | null;
  onClose: () => void;
}

export function LocalGraphInspector({
  open,
  activeCanvasId,
  onClose,
}: LocalGraphInspectorProps) {
  const { db, userId, isReady, syncStatus, vfsName, error } = useDatabase();
  const counts = useTableCounts();
  const { data: objects } = useObjects(undefined, { includeArchived: true });
  const { createObject, deleteObject } = useObjectMutations();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  if (!open) return null;

  const selectedObject =
    objects.find((obj) => obj.id === selectedId) ?? objects[0] ?? null;

  const handleSeed200Nodes = async () => {
    if (seeding) return;
    setSeeding(true);
    try {
      let targetCanvasId =
        activeCanvasId ??
        objects.find((obj) => obj.type === 'canvas')?.id ??
        null;

      if (!targetCanvasId) {
        const createdCanvas = await createObject({
          type: 'canvas',
          title: 'Benchmark Canvas (200 Nodes)',
          properties: { viewportX: 0, viewportY: 0, zoom: 1 },
        });
        targetCanvasId = createdCanvas.id;
      }

      const now = new Date().toISOString();
      const cols = 20;
      const spacingX = 340;
      const spacingY = 240;
      const createdNoteIds: string[] = [];

      await db.writeTransaction(async (tx) => {
        for (let i = 0; i < 200; i++) {
          const noteId = crypto.randomUUID();
          const edgeId = crypto.randomUUID();
          const col = i % cols;
          const row = Math.floor(i / cols);
          const x = col * spacingX;
          const y = row * spacingY;

          createdNoteIds.push(noteId);

          await tx.execute(
            `INSERT INTO objects (id, user_id, type, title, content, properties, pinned, archived, created_at, updated_at, deleted_at)
             VALUES (?, ?, 'note', ?, ?, ?, 0, 0, ?, ?, NULL)`,
            [
              noteId,
              userId,
              `Node #${i + 1}`,
              `Spatial benchmark node at (${x}, ${y})`,
              JSON.stringify({ icon: 'file-text', wordCount: 6 }),
              now,
              now,
            ],
          );

          await tx.execute(
            `INSERT INTO edges (id, user_id, source_id, target_id, relation_type, metadata, created_at)
             VALUES (?, ?, ?, ?, 'canvas_node', ?, ?)`,
            [
              edgeId,
              userId,
              targetCanvasId,
              noteId,
              JSON.stringify({ x, y, width: 280, height: 180, zIndex: i + 1 }),
              now,
            ],
          );

          if (col > 0) {
            const prevNoteId = createdNoteIds[i - 1];
            if (prevNoteId) {
              await tx.execute(
                `INSERT INTO edges (id, user_id, source_id, target_id, relation_type, metadata, created_at)
                 VALUES (?, ?, ?, ?, 'canvas_link', ?, ?)`,
                [
                  crypto.randomUUID(),
                  userId,
                  prevNoteId,
                  noteId,
                  JSON.stringify({
                    canvasId: targetCanvasId,
                    sourceAnchor: 'right',
                    targetAnchor: 'left',
                  }),
                  now,
                ],
              );
            }
          }
        }
      });
    } finally {
      setSeeding(false);
    }
  };

  return (
    <aside
      aria-label="Local Graph Inspector"
      className="flex h-full w-96 shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-sidebar)]"
    >
      <div className="flex h-[44px] items-center justify-between border-b border-[var(--border-hairline)] px-3.5">
        <div className="flex items-center gap-2">
          <Database className="h-4 w-4 text-[var(--accent-primary)]" aria-hidden="true" />
          <span className="text-xs font-semibold tracking-tight text-[var(--text-primary)]">
            Local Graph Inspector
          </span>
          <KbdShortcut keys={['⌘', '⇧', 'D']} />
        </div>
        <IconButton label="Close Local Graph Inspector" onClick={onClose}>
          <X className="h-4 w-4" />
        </IconButton>
      </div>

      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3.5">
        <Surface variant="interactive" className="rounded-[10px] p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">Engine</span>
            <Badge tone={isReady ? 'success' : 'warning'}>
              {isReady ? 'SQLite Ready' : 'Booting'}
            </Badge>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">VFS</span>
            <span className="font-mono text-[13px] text-[var(--text-primary)]">{vfsName}</span>
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">Sync State</span>
            <span className="font-mono text-[13px] text-[var(--text-primary)]">{syncStatus}</span>
          </div>
          {error && (
            <p className="mt-2 rounded-[10px] bg-[var(--pill-yellow-bg)] p-2 text-[13px] text-[var(--pill-yellow-fg)]">
              {error.message}
            </p>
          )}
        </Surface>

        <div className="grid grid-cols-3 gap-2">
          <Surface variant="interactive" className="rounded-[10px] p-2.5 text-center">
            <div className="font-mono text-base font-semibold text-[var(--text-primary)]">
              {counts.objects}
            </div>
            <div className="text-[13px] text-[var(--text-secondary)]">objects</div>
          </Surface>
          <Surface variant="interactive" className="rounded-[10px] p-2.5 text-center">
            <div className="font-mono text-base font-semibold text-[var(--text-primary)]">
              {counts.edges}
            </div>
            <div className="text-[13px] text-[var(--text-secondary)]">edges</div>
          </Surface>
          <Surface variant="interactive" className="rounded-[10px] p-2.5 text-center">
            <div className="font-mono text-base font-semibold text-[var(--text-primary)]">
              {counts.timeBlocks}
            </div>
            <div className="text-[13px] text-[var(--text-secondary)]">time_blocks</div>
          </Surface>
        </div>

        <button
          type="button"
          disabled={!isReady || seeding}
          onClick={() => {
            void handleSeed200Nodes();
          }}
          className="inline-flex h-8 items-center justify-center gap-2 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:pointer-events-none disabled:opacity-40"
        >
          <Sparkles className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          <span>{seeding ? 'Seeding 200 Nodes…' : 'Seed 200 Canvas Nodes'}</span>
        </button>

        <div className="flex flex-col gap-1.5">
          <div className="text-[13px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
            Persisted Objects ({objects.length})
          </div>
          {objects.length === 0 ? (
            <p className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--text-secondary)]">
              No rows in SQLite yet. Create one via ⌘K.
            </p>
          ) : (
            <div className="flex max-h-44 flex-col gap-1 overflow-y-auto">
              {objects.map((obj) => {
                const isSelected = selectedObject?.id === obj.id;
                return (
                  <div
                    key={obj.id}
                    className={`flex items-center justify-between rounded-[10px] border px-2.5 py-1.5 text-xs ${
                      isSelected
                        ? 'border-[var(--accent-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedId(obj.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <Badge tone="accent" className="shrink-0 px-1.5 py-0 text-[13px]">
                        {obj.type}
                      </Badge>
                      <span className="truncate font-medium text-[var(--text-primary)]">
                        {obj.title || 'Untitled'}
                      </span>
                    </button>
                    <IconButton
                      label={`Delete ${obj.title}`}
                      onClick={() => void deleteObject(obj.id, 'hard')}
                      className="h-6 w-6 shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconButton>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {selectedObject && (
          <div className="flex flex-col gap-1.5">
            <div className="text-[13px] font-medium uppercase tracking-wider text-[var(--text-secondary)]">
              Validated Object JSON
            </div>
            <pre className="max-h-64 overflow-auto rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 font-mono text-[13px] leading-relaxed text-[var(--text-secondary)]">
              {JSON.stringify(selectedObject, null, 2)}
            </pre>
          </div>
        )}
      </div>
    </aside>
  );
}
