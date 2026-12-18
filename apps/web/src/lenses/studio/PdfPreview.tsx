import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';

export function PdfPreview({ file }: { file: Blob | string }) {
  const [doc, setDoc] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let stopped = false;
    let destroy: (() => void) | undefined;
    async function load() {
      const [pdf, worker] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
      ]);
      pdf.GlobalWorkerOptions.workerSrc = worker.default;
      const input =
        typeof file === 'string' ? { url: file } : { data: await file.arrayBuffer() };
      if (stopped) return;
      const task = pdf.getDocument({ ...input, useWasm: false });
      destroy = () => void task.destroy();
      const result = await task.promise;
      if (!stopped) setDoc(result);
    }
    void load().catch(() => {
      if (!stopped) setFailed(true);
    });
    return () => {
      stopped = true;
      destroy?.();
    };
  }, [file]);

  useEffect(() => {
    if (!doc) return;
    let stopped = false;
    let cancel: (() => void) | undefined;
    void doc
      .getPage(page)
      .then(async (sheet) => {
        const target = canvas.current;
        if (stopped || !target) return;
        const size = sheet.getViewport({ scale: 1 });
        const viewport = sheet.getViewport({ scale: 1800 / Math.max(size.width, size.height) });
        target.width = viewport.width;
        target.height = viewport.height;
        const job = sheet.render({ canvas: target, viewport });
        cancel = () => job.cancel();
        await job.promise;
      })
      .catch(() => {
        if (!stopped) setFailed(true);
      });
    return () => {
      stopped = true;
      cancel?.();
    };
  }, [doc, page]);

  if (failed) return <p role="status">PDF preview unavailable. Open or download the source.</p>;
  if (!doc) return <span role="status">Loading PDF…</span>;
  return (
    <>
      <div className="flex items-center justify-center gap-4 py-2 text-xs">
        <button disabled={page === 1} onClick={() => setPage(page - 1)}>
          Previous
        </button>
        {page} / {doc.numPages}
        <button disabled={page === doc.numPages} onClick={() => setPage(page + 1)}>
          Next
        </button>
      </div>
      <div className="max-h-[60vh] overflow-auto">
        <canvas className="w-full" ref={canvas} aria-label={'Page ' + page} />
      </div>
    </>
  );
}
