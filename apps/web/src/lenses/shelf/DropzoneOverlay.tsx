import { AnimatePresence, motion } from 'motion/react';
import { Inbox } from 'lucide-react';
import { SPRING_SNAPPY } from '@/design/motion';

export interface DropzoneOverlayProps {
  visible: boolean;
}

export function DropzoneOverlay({ visible }: DropzoneOverlayProps) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="global-dropzone-overlay"
          initial={{ opacity: 0, transform: 'scale(0.98)' }}
          animate={{
            opacity: 1,
            transform: 'scale(1)',
            transition: SPRING_SNAPPY,
          }}
          exit={{
            opacity: 0,
            transform: 'scale(0.98)',
            transition: { duration: 0.12, ease: 'easeOut' },
          }}
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-canvas)]/90 p-8"
        >
          <div className="flex h-full w-full max-w-2xl max-h-96 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[var(--accent-primary)] bg-[var(--bg-subtle)] p-8 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-[18px] border border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <Inbox className="h-6 w-6" />
            </div>
            <p className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              Drop to capture on The Shelf
            </p>
            <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
              Images, links, code snippets, or text — captured instantly offline
            </p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
