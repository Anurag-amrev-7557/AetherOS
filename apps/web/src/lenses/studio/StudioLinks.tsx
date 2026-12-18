import { insertStudioBlock } from './insertStudioBlock';
import { getMarkRange, type Editor } from '@tiptap/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { action, panel, WebReference } from './ReferenceView';
import { safeLink } from './references';

type Request = {
  from: number;
  to: number;
  href: string;
  mode: 'inspect' | 'edit' | 'bookmark';
};

export function requestLink(editor: Editor, bookmark = false) {
  editor.view.dom.dispatchEvent(new Event(bookmark ? 'studio-bookmark' : 'studio-link'));
}

export function StudioLinks({ editor, locked }: { editor: Editor; locked: boolean }) {
  const [request, setRequest] = useState<Request | null>(null);
  useEffect(() => {
    setRequest(null);
    const dom = editor.view.dom;
    function show(mode: Request['mode'], anchor?: HTMLAnchorElement) {
      const { selection, doc, schema } = editor.state;
      if ((locked && mode !== 'inspect') || selection.$from.parent.type.spec.code) return;
      const pos = anchor ? editor.view.posAtDOM(anchor, 0) : selection.from;
      const mark =
        mode !== 'bookmark' &&
        schema.marks.link &&
        getMarkRange(doc.resolve(pos), schema.marks.link);
      const range = mark && (anchor || selection.to <= mark.to) ? mark : selection;
      const href =
        range === mark
          ? doc.nodeAt(range.from)?.marks.find((m) => m.type.name === 'link')?.attrs.href
          : '';
      setRequest({ from: range.from, to: range.to, href: href || '', mode });
    }
    const edit = () => show('edit');
    const bookmark = () => show('bookmark');
    const click = (event: MouseEvent) => {
      const anchor =
        event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[href]');
      if (!anchor || anchor.closest('[contenteditable=false]')) return;
      event.preventDefault();
      if (event.detail <= 1 && editor.state.selection.empty) show('inspect', anchor);
    };
    const keydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        event.stopPropagation();
        edit();
      } else setRequest(null);
    };
    const dismiss = () => setRequest(null);
    dom.addEventListener('studio-link', edit);
    dom.addEventListener('studio-bookmark', bookmark);
    dom.addEventListener('click', click);
    dom.addEventListener('keydown', keydown, true);
    editor.on('update', dismiss);
    return () => {
      dom.removeEventListener('studio-link', edit);
      dom.removeEventListener('studio-bookmark', bookmark);
      dom.removeEventListener('click', click);
      dom.removeEventListener('keydown', keydown, true);
      editor.off('update', dismiss);
    };
  }, [editor, locked]);
  return (
    request &&
    createPortal(
      <LinkPanel editor={editor} request={request} close={() => setRequest(null)} />,
      document.body,
    )
  );
}

function LinkPanel({
  editor,
  request,
  close,
}: {
  editor: Editor;
  request: Request;
  close: () => void;
}) {
  const { from, to, href, mode } = request;
  const [editing, setEditing] = useState(mode !== 'inspect');
  const [draft, setDraft] = useState(href);
  const [originalLabel] = useState(() => (href ? editor.state.doc.textBetween(from, to) : ''));
  const [label, setLabel] = useState(originalLabel);
  const [error, setError] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const urlInput = useRef<HTMLInputElement>(null);
  const bookmark = mode === 'bookmark';

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      if (editor.isDestroyed || from > editor.state.doc.content.size) return;
      const rect = editor.view.coordsAtPos(from);
      const top = rect.bottom + 6;
      el.style.left = Math.max(8, Math.min(rect.left, innerWidth - el.offsetWidth - 8)) + 'px';
      el.style.top =
        Math.max(
          8,
          top + el.offsetHeight < innerHeight - 8 ? top : rect.top - el.offsetHeight - 6,
        ) + 'px';
    };
    const outside = (e: Event) => {
      if (!el.contains(e.target as Node)) close();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        editor.commands.focus();
        close();
      }
    };
    const observer = new ResizeObserver(place);
    observer.observe(el);
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape, true);
    };
  }, [editor, from, close]);

  useEffect(() => {
    if (editing) urlInput.current?.select();
  }, [editing]);

  const input =
    'w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 py-1.5 text-sm';
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={bookmark ? 'Web bookmark' : 'Link'}
      className={
        panel + ' fixed z-[105] max-h-[80vh] w-[min(360px,95vw)] overflow-auto shadow-xl'
      }
    >
      {editing ? (
        <form
          className="grid gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const url = safeLink(draft);
            if (!url || (bookmark && !/^https?:/i.test(url))) return setError(true);
            if (bookmark) {
              insertStudioBlock(editor, 'referenceCard', {
                href: url,
                title: label.trim() || new URL(url).hostname,
              });
              close();
              return;
            }
            const chain = editor.chain().focus().setTextSelection({ from, to });
            const display = label === href ? url : label.trim() || url;
            if (from === to || (href && display !== originalLabel)) {
              const marks =
                editor.state.doc
                  .nodeAt(from)
                  ?.marks.filter((mark) => mark.type.name !== 'link')
                  .map((mark) => mark.toJSON()) ?? [];
              chain.insertContent({
                type: 'text',
                text: display,
                marks: [...marks, { type: 'link', attrs: { href: url } }],
              });
            } else {
              chain.setLink({ href: url }).setTextSelection(to);
            }
            chain.run();
            close();
          }}
        >
          <input
            ref={urlInput}
            className={input}
            aria-label="Link URL"
            placeholder="https://…"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              setError(false);
            }}
          />
          {(bookmark || from === to || !!href) && (
            <input
              className={input}
              aria-label="Display text"
              placeholder="Display text (optional)"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          )}
          {error && (
            <span role="alert" className="text-xs">
              Enter a valid {bookmark ? 'web address' : 'URL, mailto: or tel: link'}.
            </span>
          )}
          <div className="flex justify-end gap-1">
            <button
              type="button"
              className={action}
              onClick={() => {
                close();
                editor.commands.focus();
              }}
            >
              Cancel
            </button>
            <button type="submit" className={action + ' bg-[var(--bg-active)]'}>
              {bookmark ? 'Add bookmark' : 'Apply'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <div
            dir="ltr"
            className="mb-1 max-h-28 select-text overflow-auto break-all text-[13px]"
          >
            {href}
          </div>
          <WebReference href={href} title={href} />
          {editor.isEditable && <div className="mt-1 flex flex-wrap border-t border-[var(--border-hairline)] pt-1">
            <button className={action} onClick={() => setEditing(true)}>
              Edit
            </button>
            <button
              className={action}
              onClick={() => {
                editor
                  .chain()
                  .focus()
                  .setTextSelection({ from, to })
                  .unsetLink()
                  .setTextSelection(to)
                  .run();
                close();
              }}
            >
              Remove link
            </button>
            {/^https?:/i.test(href) && (
              <button
                className={action}
                onClick={() => {
                  insertStudioBlock(editor, 'referenceCard', {
                    href,
                    title: editor.state.doc.textBetween(from, to),
                  });
                  close();
                }}
              >
                Add card
              </button>
            )}
          </div>}
        </>
      )}
    </div>
  );
}
