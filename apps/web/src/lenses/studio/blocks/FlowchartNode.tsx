import { Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { lazy, Suspense, useState } from 'react';
import { action, panel } from '../ReferenceView';

const Diagram = lazy(() => import('./Diagram'));
const example = 'Read -> Recall -> Review\nRecall -> Practice -> Review';

function Flowchart({ node, updateAttributes, deleteNode }: NodeViewProps) {
  const { source, direction } = node.attrs;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  return (
    <NodeViewWrapper contentEditable={false} className={panel + ' my-3'}>
      <div className="flex flex-wrap items-center gap-1">
        <strong data-drag-handle className="mr-auto cursor-grab">
          Flowchart
        </strong>
        <button
          className={action}
          onClick={() => updateAttributes({ direction: direction === 'LR' ? 'TB' : 'LR' })}
        >
          {direction === 'LR' ? 'Stack vertically' : 'Arrange horizontally'}
        </button>
        <button
          className={action}
          onClick={() => {
            setDraft(source);
            setEditing(!editing);
          }}
        >
          {editing ? 'Cancel' : 'Edit steps'}
        </button>
        <button className={action} onClick={deleteNode}>
          Remove
        </button>
      </div>
      {editing && (
        <>
          <label className="my-2 block text-xs">
            One path per line. Connect steps with -&gt; and repeat a step to branch or merge.
            <textarea
              autoFocus
              aria-label="Flowchart steps"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="mt-2 block w-full rounded-lg bg-[var(--bg-input)] p-2 font-mono text-sm"
              rows={4}
            />
          </label>
          <button
            className={action + ' bg-[var(--bg-active)]'}
            disabled={
              !draft.trim() || draft.length > 4000 || draft.split(/-+>|→|\n/).length > 100
            }
            onClick={() => {
              updateAttributes({ source: draft.trim() });
              setEditing(false);
            }}
          >
            Save chart
          </button>
        </>
      )}
      <Suspense fallback="Drawing…">
        <Diagram source={editing ? draft : source} direction={direction} />
      </Suspense>
    </NodeViewWrapper>
  );
}

export const FlowchartNode = Node.create({
  name: 'flowchart',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ source: { default: example }, direction: { default: 'TB' } }),
  parseHTML: () => [{ tag: 'div[data-studio-flowchart]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div',
    { ...HTMLAttributes, 'data-studio-flowchart': '' },
    node.attrs.source,
  ],
  renderText: ({ node }) => node.attrs.source,
  addNodeView: () => ReactNodeViewRenderer(Flowchart),
});
