import type { Transition, Variants } from 'motion/react';

/**
 * Notion-grade spring token mandated by .antigravity/rules.md.
 */
export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 34,
};

/**
 * Shared-element layoutId morph transition using Notion's spring token.
 */
export const SPRING_MORPH: Transition = {
  layout: {
    type: 'spring',
    stiffness: 260,
    damping: 28,
    mass: 1,
  },
};

/**
 * Fast Notion menu transition (0.14s ease-out).
 */
export const MENU_TRANSITION: Transition = {
  duration: 0.14,
  ease: 'easeOut',
};

/**
 * GPU-composited opacity + subtle transform entrance.
 */
export const FADE_IN_FAST: Variants = {
  initial: { opacity: 0, transform: 'translateY(4px)' },
  animate: {
    opacity: 1,
    transform: 'translateY(0px)',
    transition: { duration: 0.14, ease: 'easeOut' },
  },
  exit: {
    opacity: 0,
    transform: 'translateY(-4px)',
    transition: { duration: 0.1, ease: 'easeOut' },
  },
};
