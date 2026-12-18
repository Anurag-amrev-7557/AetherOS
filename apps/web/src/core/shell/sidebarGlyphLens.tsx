import { motion, useReducedMotion } from 'motion/react';
import type { AnimatedIconProps } from './SidebarIconTypes';

export function CockpitGlyph({
  active = false,
  hovered = false,
  className = '',
}: AnimatedIconProps) {
  const reduce = useReducedMotion();
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"
      className={`h-[22px] w-[22px] ${className}`.trim()}>
      <circle cx="12" cy="12" r="9" fill="currentColor"
        fillOpacity={active ? 0.14 : hovered ? 0.1 : 0.04}
        stroke="currentColor" strokeWidth="1.7" />
      {[-60, -30, 0, 30, 60].map((angle) => (
        <line key={angle} x1="12" y1="4.8" x2="12" y2="6.1"
          stroke="currentColor" strokeWidth="1.45" strokeLinecap="round"
          strokeOpacity={hovered ? 0.88 : active ? 0.65 : 0.35}
          transform={`rotate(${angle} 12 12)`} />
      ))}
      <motion.g initial={false}
        animate={{ rotate: hovered ? 60 : -60 }}
        transition={reduce ? { duration: 0 } : SPRING_TRANSITION}
        style={{ transformOrigin: '12px 12px', transformBox: 'view-box' }}>
        <path d="M12 12V5.6" stroke="currentColor"
          strokeWidth="1.9" strokeLinecap="round" />
      </motion.g>
      <motion.circle cx="12" cy="12" r="1.65" fill="currentColor"
        initial={false} animate={{ scale: hovered ? 1.22 : 1 }}
        transition={reduce ? { duration: 0 } : SPRING_TRANSITION}
        style={{ transformOrigin: '12px 12px', transformBox: 'view-box' }} />
    </svg>
  );
}

const SPRING_TRANSITION = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 24,
};

export function ShelfGlyph({
  active = false,
  hovered = false,
  className = '',
}: AnimatedIconProps) {
  const reduce = useReducedMotion();
  const transition = reduce ? { duration: 0 } : SPRING_TRANSITION;
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"
      className={`h-[22px] w-[22px] ${className}`.trim()}>
      <motion.g initial={false}
        animate={{ x: hovered ? 1.4 : 0, y: hovered ? -4.4 : 0, rotate: hovered ? -24 : 0 }}
        transition={transition}
        style={{ transformOrigin: '6px 12.1px', transformBox: 'view-box' }}>
        <rect x="6" y="7.8" width="12" height="4.3" rx="1.35"
          fill="currentColor" fillOpacity={hovered || active ? 0.22 : 0.08}
          stroke="currentColor" strokeWidth="1.6" />
      </motion.g>
      <motion.g initial={false}
        animate={{ x: hovered ? 0.6 : 0, y: hovered ? -2.2 : 0, rotate: hovered ? -12 : 0 }}
        transition={transition}
        style={{ transformOrigin: '4.5px 16.4px', transformBox: 'view-box' }}>
        <rect x="4.5" y="12.1" width="15" height="4.3" rx="1.35"
          fill="currentColor" fillOpacity={hovered || active ? 0.18 : 0.06}
          stroke="currentColor" strokeWidth="1.6" />
      </motion.g>
      <rect x="3" y="16.4" width="18" height="4.3" rx="1.35"
        fill="currentColor" fillOpacity={active ? 0.16 : hovered ? 0.12 : 0.05}
        stroke="currentColor" strokeWidth="1.65" />
    </svg>
  );
}

export function VaultGlyph({
  active = false,
  hovered = false,
  className = '',
}: AnimatedIconProps) {
  const reduce = useReducedMotion();
  const transition = reduce ? { duration: 0 } : SPRING_TRANSITION;
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"
      className={`h-[22px] w-[22px] ${className}`.trim()}>
      <rect x="3.8" y="4" width="4.3" height="16" rx="1.25"
        fill="currentColor" fillOpacity={active ? 0.16 : 0.05}
        stroke="currentColor" strokeWidth="1.6" />
      <motion.g initial={false} animate={{ y: hovered ? -1.2 : 0 }} transition={transition}>
        <rect x="9.7" y="5.8" width="4.3" height="14.2" rx="1.25"
          fill="currentColor" fillOpacity={active ? 0.16 : hovered ? 0.1 : 0.05}
          stroke="currentColor" strokeWidth="1.6" />
      </motion.g>
      <motion.g initial={false}
        animate={{ x: hovered ? 1.2 : 0, y: hovered ? -1.4 : 0, rotate: hovered ? 14 : 0 }}
        transition={transition}
        style={{ transformOrigin: '16.2px 20px', transformBox: 'view-box' }}>
        <rect x="15.6" y="4.6" width="4.3" height="15.4" rx="1.25"
          fill="currentColor" fillOpacity={hovered || active ? 0.22 : 0.08}
          stroke="currentColor" strokeWidth="1.6" />
      </motion.g>
    </svg>
  );
}
