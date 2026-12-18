import { motion, useReducedMotion } from 'motion/react';
import { SPRING_SNAPPY } from '@/design/motion';
export type { AnimatedIconProps } from './SidebarIconTypes';
import type { AnimatedIconProps } from './SidebarIconTypes';
export { AetherBrandMark, SearchGlyph } from './sidebarGlyphPrimitives';

export { CockpitGlyph, ShelfGlyph, VaultGlyph } from './sidebarGlyphLens';

const STRAIGHT_INK_PATH =
  'M4.2 19.6 C7.4 19.6 9.6 19.6 12 19.6 C14.4 19.6 16.6 19.6 19.8 19.6';
const CURVY_INK_PATH =
  'M4.2 19.6 C7.0 16.9 9.4 22.1 12 19.6 C14.6 17.1 17.0 22.1 19.8 19.6';

/**
 * Studio pen: rests cleanly at 0deg above a straight baseline; on hover,
 * the pen glides rightward (-14deg) while the underline morphs into a smooth ink wave.
 */
export function StudioGlyph({
  active = false,
  hovered = false,
  className = '',
}: AnimatedIconProps) {
  const reduce = useReducedMotion();

  const penTransition = reduce
    ? { duration: 0 }
    : hovered
      ? { type: 'spring' as const, stiffness: 320, damping: 20 }
      : { type: 'spring' as const, stiffness: 420, damping: 34 };

  const inkTransition = reduce
    ? { duration: 0 }
    : { duration: 0.36, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`h-[22px] w-[22px] ${className}`.trim()}
    >
      <motion.path
        d={hovered ? CURVY_INK_PATH : STRAIGHT_INK_PATH}
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        initial={false}
        animate={{
          d: hovered ? CURVY_INK_PATH : STRAIGHT_INK_PATH,
          opacity: hovered || active ? 0.95 : 0.52,
        }}
        transition={inkTransition}
      />
      <motion.g
        initial={false}
        animate={{
          x: hovered ? 2.6 : 0,
          y: hovered ? -1.4 : 0,
          rotate: hovered ? -14 : 0,
        }}
        transition={penTransition}
        style={{ transformOrigin: '6px 17.2px', transformBox: 'view-box' }}
      >
        <path
          d="M14.6 4.2L19.1 8.7L9.4 18.4H4.9V13.9L14.6 4.2Z"
          fill="currentColor"
          fillOpacity={active ? 0.14 : hovered ? 0.12 : 0.04}
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path
          d="M12.6 6.2L17.1 10.7"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </motion.g>
    </svg>
  );
}

/**
 * People: dual silhouettes with balanced proportions; on hover, foreground lifts
 * and background person steps out (+2.2px, +6deg) with a 28ms stagger.
 */
export function PeopleGlyph({
  active = false,
  hovered = false,
  className = '',
}: AnimatedIconProps) {
  const reduce = useReducedMotion();

  const frontTransition = reduce
    ? { duration: 0 }
    : hovered
      ? { type: 'spring' as const, stiffness: 360, damping: 22 }
      : { type: 'spring' as const, stiffness: 420, damping: 34 };

  const backTransition = reduce
    ? { duration: 0 }
    : hovered
      ? { type: 'spring' as const, stiffness: 340, damping: 22, delay: 0.028 }
      : { type: 'spring' as const, stiffness: 420, damping: 34, delay: 0 };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`h-[22px] w-[22px] ${className}`.trim()}
    >
      {/* Background person — steps out & tilts slightly with 28ms stagger */}
      <motion.g
        initial={false}
        animate={{
          x: hovered ? 2.2 : 0,
          y: hovered ? -0.6 : 0,
          rotate: hovered ? 6 : 0,
          scale: hovered ? 1.06 : 1,
        }}
        transition={backTransition}
        style={{ transformOrigin: '17px 14px', transformBox: 'view-box' }}
      >
        <circle
          cx="16.2"
          cy="8.6"
          r="2.6"
          fill="currentColor"
          fillOpacity={hovered ? 0.14 : 0.04}
          stroke="currentColor"
          strokeWidth="1.65"
          strokeOpacity={hovered || active ? 0.9 : 0.7}
        />
        <path
          d="M16 14.4C18.5 14.6 20.3 16.2 20.8 19"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeOpacity={hovered || active ? 0.9 : 0.7}
        />
      </motion.g>

      {/* Foreground person — lifts slightly */}
      <motion.g
        initial={false}
        animate={{
          x: hovered ? -0.8 : 0,
          y: hovered ? -1.4 : 0,
          rotate: hovered ? -3 : 0,
          scale: hovered ? 1.04 : 1,
        }}
        transition={frontTransition}
        style={{ transformOrigin: '9.2px 14px', transformBox: 'view-box' }}
      >
        <circle
          cx="9.2"
          cy="8.2"
          r="3.25"
          fill="currentColor"
          fillOpacity={active ? 0.16 : hovered ? 0.14 : 0.05}
          stroke="currentColor"
          strokeWidth="1.7"
        />
        <path
          d="M3.4 19.2C4 15.8 6.4 14 9.2 14C12 14 14.4 15.8 15 19.2"
          fill="currentColor"
          fillOpacity={active ? 0.14 : hovered ? 0.1 : 0.04}
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </motion.g>
    </svg>
  );
}

/**
 * Custom animated file/note icon for Favorites & Pages rows.
 */
export function FileGlyph({
  active = false,
  hovered = false,
  className = '',
}: AnimatedIconProps) {
  const reduce = useReducedMotion();
  const transition = reduce ? { duration: 0 } : SPRING_SNAPPY;

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`h-[22px] w-[22px] ${className}`.trim()}
    >
      <path
        d="M6.5 3.5H14L18.5 8V19.5C18.5 20.3 17.8 21 17 21H6.5C5.7 21 5 20.3 5 19.5V5C5 4.2 5.7 3.5 6.5 3.5Z"
        fill="currentColor"
        fillOpacity={active ? 0.14 : hovered ? 0.1 : 0.03}
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      <motion.path
        d="M14 3.5V8H18.5"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
        initial={false}
        animate={{ scale: hovered ? 1.12 : 1 }}
        transition={transition}
        style={{ transformOrigin: '14px 8px', transformBox: 'view-box' }}
      />
      <motion.path
        d="M8.5 12.2H15"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        initial={false}
        animate={{ scaleX: hovered || active ? 1 : 0.72 }}
        transition={transition}
        style={{ transformOrigin: '8.5px 12.2px', transformBox: 'view-box' }}
      />
      <motion.path
        d="M8.5 16H13.5"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinecap="round"
        initial={false}
        animate={{ scaleX: hovered || active ? 1 : 0.58 }}
        transition={transition}
        style={{ transformOrigin: '8.5px 16px', transformBox: 'view-box' }}
      />
    </svg>
  );
}

/**
 * Custom animated spatial canvas icon for Favorites & Pages rows.
 */
export function CanvasGlyph({
  active = false,
  hovered = false,
  className = '',
}: AnimatedIconProps) {
  const reduce = useReducedMotion();
  const transition = reduce ? { duration: 0 } : SPRING_SNAPPY;

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`h-[22px] w-[22px] ${className}`.trim()}
    >
      <path
        d="M7.5 8L12 12M16.5 8L12 12M12 12V17.5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeOpacity="0.6"
      />
      <motion.circle
        cx="6.5"
        cy="7"
        r="2.4"
        fill="currentColor"
        fillOpacity={active ? 0.2 : 0.08}
        stroke="currentColor"
        strokeWidth="1.65"
        initial={false}
        animate={{ x: hovered ? -1.1 : 0, y: hovered ? -1 : 0 }}
        transition={transition}
      />
      <motion.circle
        cx="17.5"
        cy="7"
        r="2.4"
        fill="currentColor"
        fillOpacity={active ? 0.2 : 0.08}
        stroke="currentColor"
        strokeWidth="1.65"
        initial={false}
        animate={{ x: hovered ? 1.1 : 0, y: hovered ? -1 : 0 }}
        transition={transition}
      />
      <motion.circle
        cx="12"
        cy="17.5"
        r="2.6"
        fill="currentColor"
        fillOpacity={active ? 0.2 : 0.08}
        stroke="currentColor"
        strokeWidth="1.65"
        initial={false}
        animate={{ y: hovered ? 1.1 : 0 }}
        transition={transition}
      />
    </svg>
  );
}

/**
 * Spacious sidebar collapse glyph: left panel contracts, divider slides (-1.8px),
 * and chevron glides left (-2.8px) with a 25ms stagger and asymmetric physics.
 */
export function CollapseRailGlyph({
  hovered = false,
  className = '',
}: AnimatedIconProps) {
  const reduce = useReducedMotion();

  const panelTransition = reduce
    ? { duration: 0 }
    : hovered
      ? { type: 'spring' as const, stiffness: 360, damping: 24 }
      : { type: 'spring' as const, stiffness: 420, damping: 34 };

  const arrowTransition = reduce
    ? { duration: 0 }
    : hovered
      ? { type: 'spring' as const, stiffness: 340, damping: 22, delay: 0.025 }
      : { type: 'spring' as const, stiffness: 420, damping: 34, delay: 0 };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`h-[21px] w-[21px] ${className}`.trim()}
    >
      <rect
        x="2.5"
        y="4"
        width="19"
        height="16"
        rx="3.5"
        fill="currentColor"
        fillOpacity={hovered ? 0.07 : 0.03}
        stroke="currentColor"
        strokeWidth="1.65"
      />
      <motion.rect
        x="2.6"
        y="4.1"
        width="6.4"
        height="15.8"
        rx="2.5"
        fill="currentColor"
        fillOpacity={hovered ? 0.14 : 0.06}
        initial={false}
        animate={{ scaleX: hovered ? 0.72 : 1 }}
        transition={panelTransition}
        style={{ transformOrigin: '2.6px 12px', transformBox: 'view-box' }}
      />
      <motion.path
        d="M9 4.2V19.8"
        stroke="currentColor"
        strokeWidth="1.65"
        initial={false}
        animate={{ x: hovered ? -1.8 : 0 }}
        transition={panelTransition}
      />
      <motion.g
        initial={false}
        animate={{ x: hovered ? -2.8 : 0 }}
        transition={arrowTransition}
      >
        <path
          d="M16.6 9.2L13.5 12L16.6 14.8"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </motion.g>
    </svg>
  );
}

/**
 * Custom New Note glyph: drafting pen lifts & tilts (-14deg) with crisp settle.
 */
export function NewNoteGlyph({
  hovered = false,
  className = '',
}: AnimatedIconProps) {
  const reduce = useReducedMotion();
  const penTransition = reduce
    ? { duration: 0 }
    : hovered
      ? { type: 'spring' as const, stiffness: 340, damping: 20 }
      : { type: 'spring' as const, stiffness: 420, damping: 34 };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`h-[20px] w-[20px] ${className}`.trim()}
    >
      <path
        d="M13 4H7C5.6 4 4.5 5.1 4.5 6.5V17.5C4.5 18.9 5.6 20 7 20H17C18.4 20 19.5 18.9 19.5 17.5V11"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <motion.g
        initial={false}
        animate={{
          x: hovered ? 1.6 : 0,
          y: hovered ? -1.6 : 0,
          rotate: hovered ? -14 : 0,
          scale: hovered ? 1.06 : 1,
        }}
        transition={penTransition}
        style={{ transformOrigin: '14px 10px', transformBox: 'view-box' }}
      >
        <path
          d="M16.5 3.8L20.2 7.5L12.6 15.1H8.9V11.4L16.5 3.8Z"
          fill="currentColor"
          fillOpacity={hovered ? 0.22 : 0.08}
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinejoin="round"
        />
      </motion.g>
    </svg>
  );
}

/**
 * Custom Import glyph: arrow drops cleanly into the tray (+3px) while
 * the tray cushions slightly (+0.8px) with a 30ms stagger.
 */
export function ImportGlyph({
  hovered = false,
  className = '',
}: AnimatedIconProps) {
  const reduce = useReducedMotion();

  const arrowTransition = reduce
    ? { duration: 0 }
    : hovered
      ? { type: 'spring' as const, stiffness: 340, damping: 20 }
      : { type: 'spring' as const, stiffness: 420, damping: 34 };

  const trayTransition = reduce
    ? { duration: 0 }
    : hovered
      ? { type: 'spring' as const, stiffness: 360, damping: 24, delay: 0.03 }
      : { type: 'spring' as const, stiffness: 420, damping: 34, delay: 0 };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`h-[20px] w-[20px] ${className}`.trim()}
    >
      <motion.path
        d="M4 15.2V17.8C4 19.2 5.1 20.3 6.5 20.3H17.5C18.9 20.3 20 19.2 20 17.8V15.2"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        initial={false}
        animate={{ y: hovered ? 0.8 : 0 }}
        transition={trayTransition}
      />
      <motion.g
        initial={false}
        animate={{ y: hovered ? 3 : 0 }}
        transition={arrowTransition}
      >
        <path
          d="M12 4.2V14.2M12 14.2L8.4 10.7M12 14.2L15.6 10.7"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </motion.g>
    </svg>
  );
}

/**
 * Custom Settings & Backup glyph: symmetric 8-tooth gear rotates 60deg with
 * mechanical detent on hover-in and crisp settle on hover-out, plus hub pulse.
 */
export function SettingsGlyph({
  hovered = false,
  className = '',
}: AnimatedIconProps) {
  const reduce = useReducedMotion();

  const gearTransition = reduce
    ? { duration: 0 }
    : hovered
      ? { type: 'spring' as const, stiffness: 260, damping: 19 }
      : { type: 'spring' as const, stiffness: 380, damping: 32 };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`h-[20px] w-[20px] ${className}`.trim()}
    >
      <motion.g
        initial={false}
        animate={{ rotate: hovered ? 60 : 0 }}
        transition={gearTransition}
        style={{ transformOrigin: '12px 12px', transformBox: 'view-box' }}
      >
        <path
          d="M12 3.2V5.3M12 18.7V20.8M3.2 12H5.3M18.7 12H20.8M5.8 5.8L7.3 7.3M16.7 16.7L18.2 18.2M18.2 5.8L16.7 7.3M7.3 16.7L5.8 18.2"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <circle
          cx="12"
          cy="12"
          r="5.6"
          fill="currentColor"
          fillOpacity={hovered ? 0.14 : 0.05}
          stroke="currentColor"
          strokeWidth="1.75"
        />
      </motion.g>
      <motion.circle
        cx="12"
        cy="12"
        r="2.2"
        fill="currentColor"
        fillOpacity="0.16"
        stroke="currentColor"
        strokeWidth="1.65"
        initial={false}
        animate={{ scale: hovered ? 1.18 : 1 }}
        transition={gearTransition}
        style={{ transformOrigin: '12px 12px', transformBox: 'view-box' }}
      />
    </svg>
  );
}

/**
 * Custom Theme glyph:
 * - Sun: rays rotate 60deg & expand outward with 25ms stagger on hover.
 * - Moon: crescent tilts -18deg while 4-point star sparkles into view.
 */
export function ThemeGlyph({
  isDark,
  hovered = false,
  className = '',
}: AnimatedIconProps & { isDark: boolean }) {
  const reduce = useReducedMotion();

  const primaryTransition = reduce
    ? { duration: 0 }
    : hovered
      ? { type: 'spring' as const, stiffness: 320, damping: 20 }
      : { type: 'spring' as const, stiffness: 420, damping: 34 };

  const secondaryTransition = reduce
    ? { duration: 0 }
    : hovered
      ? { type: 'spring' as const, stiffness: 320, damping: 20, delay: 0.025 }
      : { type: 'spring' as const, stiffness: 420, damping: 34, delay: 0 };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`h-[20px] w-[20px] ${className}`.trim()}
    >
      {isDark ? (
        <>
          <motion.circle
            cx="12"
            cy="12"
            r="4"
            fill="currentColor"
            fillOpacity={hovered ? 0.22 : 0.12}
            stroke="currentColor"
            strokeWidth="1.7"
            initial={false}
            animate={{ scale: hovered ? 0.9 : 1 }}
            transition={primaryTransition}
            style={{ transformOrigin: '12px 12px', transformBox: 'view-box' }}
          />
          <motion.g
            initial={false}
            animate={{
              rotate: hovered ? 60 : 0,
              scale: hovered ? 1.15 : 1,
            }}
            transition={secondaryTransition}
            style={{ transformOrigin: '12px 12px', transformBox: 'view-box' }}
          >
            <path
              d="M12 2.8V5M12 19V21.2M2.8 12H5M19 12H21.2M5.5 5.5L7.1 7.1M16.9 16.9L18.5 18.5M18.5 5.5L16.9 7.1M7.1 16.9L5.5 18.5"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
          </motion.g>
        </>
      ) : (
        <>
          <motion.g
            initial={false}
            animate={{ rotate: hovered ? -18 : 0 }}
            transition={primaryTransition}
            style={{ transformOrigin: '11px 13px', transformBox: 'view-box' }}
          >
            <path
              d="M19.2 14.4A7.5 7.5 0 0 1 9.6 4.8A7.5 7.5 0 1 0 19.2 14.4Z"
              fill="currentColor"
              fillOpacity={hovered ? 0.18 : 0.1}
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
          </motion.g>
          <motion.path
            d="M17.5 4.2L18.1 5.9L19.8 6.5L18.1 7.1L17.5 8.8L16.9 7.1L15.2 6.5L16.9 5.9L17.5 4.2Z"
            fill="currentColor"
            initial={false}
            animate={{
              scale: hovered ? 1.35 : 0.65,
              rotate: hovered ? 35 : 0,
              opacity: hovered ? 1 : 0.45,
            }}
            transition={secondaryTransition}
            style={{ transformOrigin: '17.5px 6.5px', transformBox: 'view-box' }}
          />
        </>
      )}
    </svg>
  );
}

export function InboxGlyph({
  active = false,
  hovered = false,
  className = '',
}: AnimatedIconProps) {
  const reduce = useReducedMotion();
  const transition = reduce ? { duration: 0 } : SPRING_SNAPPY;

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`h-[20px] w-[20px] ${className}`.trim()}
    >
      <motion.g
        initial={false}
        animate={{ scale: hovered ? 1.14 : 1.1 }}
        transition={transition}
        style={{ transformOrigin: '12px 12px', transformBox: 'view-box' }}
      >
        <motion.g
          initial={false}
          animate={{
            y: hovered ? 0.6 : 0,
            scaleY: hovered ? 0.96 : 1,
          }}
          transition={transition}
          style={{ transformOrigin: '12px 12px', transformBox: 'view-box' }}
        >
          <path
            d="M4.1 12.1L6.2 6.6A1.8 1.8 0 0 1 7.9 5.4H16a1.8 1.8 0 0 1 1.7 1.2l2.2 5.5v5.1a1.5 1.5 0 0 1-1.5 1.5H5.6a1.5 1.5 0 0 1-1.5-1.5v-5.1Z"
            fill="currentColor"
            fillOpacity={active ? 0.08 : hovered ? 0.05 : 0}
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinejoin="round"
          />
          <path
            d="M4.2 12.1h4.2l1.4 2.1h4.4l1.4-2.1h4.2"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </motion.g>
        <motion.path
          d="M12 7.7v3.6m0 0 1.8-1.8m-1.8 1.8-1.8-1.8"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{
            y: hovered ? 2.1 : 0,
            scale: hovered ? 0.88 : 1,
            opacity: hovered ? 0.78 : active ? 1 : 0.72,
          }}
          transition={transition}
        />
      </motion.g>
    </svg>
  );
}

export function CustomizeSidebarGlyph({
  hovered = false,
  className = '',
}: AnimatedIconProps) {
  const reduce = useReducedMotion();
  const leftTopTransition = reduce
    ? { duration: 0 }
    : hovered
      ? { type: 'spring' as const, stiffness: 320, damping: 19, delay: 0.02 }
      : { type: 'spring' as const, stiffness: 420, damping: 30 };
  const rightTransition = reduce
    ? { duration: 0 }
    : hovered
      ? { type: 'spring' as const, stiffness: 340, damping: 20 }
      : { type: 'spring' as const, stiffness: 420, damping: 30 };
  const leftBottomTransition = reduce
    ? { duration: 0 }
    : hovered
      ? { type: 'spring' as const, stiffness: 300, damping: 19, delay: 0.045 }
      : { type: 'spring' as const, stiffness: 420, damping: 30 };

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`h-[21px] w-[21px] ${className}`.trim()}
    >
      <path
        d="M4 6.5h16M4 12h16M4 17.5h16"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeOpacity="0.62"
      />
      <motion.g
        initial={false}
        animate={{ x: hovered ? 6 : 0 }}
        transition={leftTopTransition}
      >
        <circle
          cx="9"
          cy="6.5"
          r="2"
          fill="var(--bg-sidebar)"
          stroke="currentColor"
          strokeWidth="1.7"
        />
      </motion.g>
      <motion.g
        initial={false}
        animate={{ x: hovered ? -6 : 0 }}
        transition={rightTransition}
      >
        <circle
          cx="15"
          cy="12"
          r="2"
          fill="var(--bg-sidebar)"
          stroke="currentColor"
          strokeWidth="1.7"
        />
      </motion.g>
      <motion.g
        initial={false}
        animate={{ x: hovered ? 6 : 0 }}
        transition={leftBottomTransition}
      >
        <circle
          cx="9"
          cy="17.5"
          r="2"
          fill="var(--bg-sidebar)"
          stroke="currentColor"
          strokeWidth="1.7"
        />
      </motion.g>
    </svg>
  );
}
