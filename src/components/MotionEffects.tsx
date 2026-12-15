import React, { useRef } from 'react';
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  useMotionTemplate,
  type Variants,
} from 'motion/react';

/* ===== Shared Motion Presets (60fps GPU-composited) ===== */

export const smoothEase: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const dashboardContainerVariants: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.03,
    },
  },
};

export const dashboardItemVariants: Variants = {
  hidden: { opacity: 0, y: 22, scale: 0.96 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      type: 'spring',
      stiffness: 340,
      damping: 26,
      mass: 0.85,
    },
  },
};

export const cardGridContainerVariants: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.02,
    },
  },
  exit: {
    opacity: 0,
    y: -8,
    transition: { duration: 0.16, ease: 'easeIn' },
  },
};

export const cardItemVariants: Variants = {
  hidden: { opacity: 0, y: 26, scale: 0.91, rotateX: 9 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    rotateX: 0,
    transition: {
      type: 'spring',
      stiffness: 370,
      damping: 25,
      mass: 0.78,
    },
  },
  exit: {
    opacity: 0,
    y: -10,
    scale: 0.95,
    transition: { duration: 0.14, ease: 'easeIn' },
  },
};

export const complexBannerVariants: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.975 },
  show: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.34, ease: smoothEase },
  },
  exit: {
    opacity: 0,
    y: -10,
    scale: 0.98,
    transition: { duration: 0.18, ease: 'easeIn' },
  },
};

export const tabContentVariants: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.22, ease: smoothEase },
  },
  exit: {
    opacity: 0,
    y: -6,
    transition: { duration: 0.14, ease: 'easeIn' },
  },
};

/* ===== Ambient Aurora Backdrop ===== */

interface AmbientBackdropProps {
  variant?: 'login' | 'dashboard';
}

export const AmbientBackdrop: React.FC<AmbientBackdropProps> = React.memo(({ variant = 'dashboard' }) => {
  const isLogin = variant === 'login';

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none"
      style={{ contain: 'strict' }}
    >
      {/* Subtle Architectural Grid Overlay */}
      <div className="absolute inset-0 ambient-grid-pattern opacity-65" />

      {/* Top-Right Luminous Blue Orb (Pure radial gradient — zero filter blur cost) */}
      <div
        className={`aurora-orb-a absolute -top-28 -right-24 rounded-full ${
          isLogin ? 'w-[34rem] h-[34rem]' : 'w-[32rem] h-[32rem]'
        }`}
        style={{
          background: isLogin
            ? 'radial-gradient(circle, rgba(59,130,246,0.22) 0%, rgba(56,189,248,0.12) 42%, transparent 72%)'
            : 'radial-gradient(circle, rgba(59,130,246,0.16) 0%, rgba(56,189,248,0.09) 42%, transparent 72%)',
        }}
      />

      {/* Bottom-Left Emerald/Teal Orb (Pure radial gradient — zero filter blur cost) */}
      <div
        className={`aurora-orb-b absolute -bottom-32 -left-24 rounded-full ${
          isLogin ? 'w-[36rem] h-[36rem]' : 'w-[34rem] h-[34rem]'
        }`}
        style={{
          background: isLogin
            ? 'radial-gradient(circle, rgba(16,185,129,0.2) 0%, rgba(45,212,191,0.11) 42%, transparent 72%)'
            : 'radial-gradient(circle, rgba(16,185,129,0.14) 0%, rgba(34,211,238,0.08) 42%, transparent 72%)',
        }}
      />

      {/* Center-Left Soft Indigo Accent Orb (Pure radial gradient — zero filter blur cost) */}
      <div
        className={`aurora-orb-c absolute top-1/3 left-1/4 rounded-full ${
          isLogin ? 'w-[26rem] h-[26rem]' : 'w-[26rem] h-[26rem]'
        }`}
        style={{
          background: isLogin
            ? 'radial-gradient(circle, rgba(99,102,241,0.15) 0%, rgba(96,165,250,0.07) 45%, transparent 72%)'
            : 'radial-gradient(circle, rgba(99,102,241,0.1) 0%, rgba(56,189,248,0.05) 45%, transparent 72%)',
        }}
      />
    </div>
  );
});

/* ===== Interactive 3D Tilt + Cursor Spotlight + Satin Sheen Card ===== */

interface SpotlightCardProps {
  onClick: () => void;
  className?: string;
  spotlightTone?: 'blue' | 'light';
  hasSubCards?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}

export const SpotlightCard: React.FC<SpotlightCardProps> = ({
  onClick,
  className = '',
  spotlightTone = 'blue',
  hasSubCards = false,
  disabled = false,
  children,
}) => {
  const cardRef = useRef<HTMLButtonElement | null>(null);

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const normX = useMotionValue(0);
  const normY = useMotionValue(0);

  const smoothRotateX = useSpring(useTransform(normY, [-0.5, 0.5], [7, -7]), {
    stiffness: 340,
    damping: 24,
  });
  const smoothRotateY = useSpring(useTransform(normX, [-0.5, 0.5], [-7, 7]), {
    stiffness: 340,
    damping: 24,
  });

  const spotlightColor =
    spotlightTone === 'light'
      ? 'rgba(255, 255, 255, 0.30)'
      : 'rgba(59, 130, 246, 0.18)';

  const spotlightBg = useMotionTemplate`radial-gradient(220px circle at ${mouseX}px ${mouseY}px, ${spotlightColor}, transparent 74%)`;

  const handleMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    mouseX.set(x);
    mouseY.set(y);
    normX.set(x / rect.width - 0.5);
    normY.set(y / rect.height - 0.5);
  };

  const handleMouseLeave = () => {
    normX.set(0);
    normY.set(0);
  };

  const sheenClass = disabled
    ? ''
    : spotlightTone === 'light'
      ? 'card-sheen-light'
      : 'card-sheen-hover';

  return (
    <motion.button
      ref={cardRef}
      type="button"
      disabled={disabled}
      aria-disabled={disabled}
      onClick={() => {
        if (disabled) return;
        onClick();
      }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      variants={cardItemVariants}
      whileHover={disabled ? undefined : { y: -8, scale: 1.032 }}
      whileTap={disabled ? undefined : { scale: 0.965 }}
      transition={{ type: 'spring', stiffness: 430, damping: 24 }}
      style={
        disabled
          ? undefined
          : {
              rotateX: smoothRotateX,
              rotateY: smoothRotateY,
              transformPerspective: 920,
            }
      }
      className={`relative overflow-hidden will-change-transform ${
        disabled ? 'cursor-not-allowed opacity-45 grayscale-[85%] select-none' : `cursor-pointer ${sheenClass}`
      } ${className}`}
    >
      {/* Soft Corner Radial Aura (Zero-blur GPU gradient) */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-12 -right-12 w-28 h-28 rounded-full opacity-0 group-hover:opacity-100 transition-opacity duration-300"
        style={{
          background:
            spotlightTone === 'light'
              ? 'radial-gradient(circle, rgba(255,255,255,0.28) 0%, transparent 72%)'
              : 'radial-gradient(circle, rgba(59,130,246,0.16) 0%, transparent 72%)',
        }}
      />

      {/* Dynamic Cursor-Tracking Radial Spotlight */}
      <motion.span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-200 rounded-[inherit]"
        style={{ background: spotlightBg }}
      />

      {/* Crisp Top Specular Edge Glint */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-4 top-0 h-[1.5px] bg-gradient-to-r from-transparent ${
          spotlightTone === 'light' ? 'via-white/85' : 'via-blue-400/75'
        } to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300`}
      />

      {/* Bottom Sliding Luminous Accent Bar */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute bottom-0 inset-x-3 h-[3px] rounded-full origin-center scale-x-0 group-hover:scale-x-100 transition-transform duration-300 ease-out ${
          spotlightTone === 'light'
            ? 'bg-gradient-to-r from-white/40 via-white to-white/40'
            : 'bg-gradient-to-r from-blue-500 via-sky-400 to-indigo-600'
        }`}
      />

      {/* Subtle Drill-Down Indicator for Nested Report Categories */}
      {hasSubCards && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-2.5 left-2.5 flex items-center justify-center w-6 h-6 rounded-full bg-white/15 border border-white/30 text-white/90 opacity-75 group-hover:opacity-100 group-hover:-translate-x-0.5 group-hover:bg-white/25 transition-all duration-200 z-10"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="w-3.5 h-3.5"
          >
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </span>
      )}

      {children}
    </motion.button>
  );
};
