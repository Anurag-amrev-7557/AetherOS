import { motion, useReducedMotion } from 'motion/react';
import { SPRING_SNAPPY } from '@/design/motion';
import type { AnimatedIconProps } from './SidebarIconTypes';

export function AetherBrandMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"
      className={`h-[22px] w-[22px] ${className}`.trim()}>
      <rect x="2.5" y="2.5" width="19" height="19" rx="5.5"
        fill="currentColor" fillOpacity="0.1" stroke="currentColor" strokeWidth="1.7" />
      <path d="M12 6.8L16.8 16.8H7.2L12 6.8Z"
        stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <circle cx="12" cy="13.8" r="1.1" fill="currentColor" />
    </svg>
  );
}

export function SearchGlyph({ hovered = false, className = '' }: AnimatedIconProps) {
  const reduce = useReducedMotion();
  const transition = reduce ? { duration: 0 } : SPRING_SNAPPY;
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"
      className={`h-[21px] w-[21px] ${className}`.trim()}>
      <motion.g initial={false}
        animate={{ scale: hovered ? 1.1 : 1, rotate: hovered ? -12 : 0 }}
        transition={transition}
        style={{ transformOrigin: '10.5px 10.5px', transformBox: 'view-box' }}>
        <circle cx="10.5" cy="10.5" r="6.5" fill="currentColor"
          fillOpacity={hovered ? 0.14 : 0.05} stroke="currentColor" strokeWidth="1.7" />
        <path d="M15.4 15.4L20 20" stroke="currentColor"
          strokeWidth="1.8" strokeLinecap="round" />
      </motion.g>
    </svg>
  );
}
