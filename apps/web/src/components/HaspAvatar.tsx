'use client';

import { motion } from 'framer-motion';

export type HaspAvatarRole = 'organiser' | 'attendee' | 'builder';

const AVATAR_SRC: Record<HaspAvatarRole, string> = {
  organiser: '/brand/avatar-organiser.jpg',
  attendee: '/brand/avatar-attendee.jpg',
  builder: '/brand/avatar-builder.jpg',
};

const AVATAR_RING: Record<HaspAvatarRole, string> = {
  organiser: 'from-[#C9D5FF] via-[#D7B2FF] to-[#C997FA]',
  attendee: 'from-[#D4EAFF] via-[#C5E4FF] to-[#C997FA]',
  builder: 'from-[#C5E4FF] via-[#9EB3F7] to-[#D7B2FF]',
};

/**
 * Custom Hasp geometric brand avatar rendered inside a subtle spectrum ring.
 */
export function HaspAvatar({
  role = 'attendee',
  size = 36,
  alt,
  className = '',
}: {
  role?: HaspAvatarRole;
  size?: number;
  alt?: string;
  className?: string;
}) {
  return (
    <motion.div
      whileHover={{ scale: 1.06, rotate: 2 }}
      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
      style={{ width: size, height: size }}
      className={`relative shrink-0 overflow-hidden rounded-full bg-gradient-to-br p-[2px] ${AVATAR_RING[role]} ${className}`}
    >
      <img
        src={AVATAR_SRC[role]}
        alt={alt ?? `${role} avatar`}
        width={size}
        height={size}
        className="h-full w-full rounded-full object-cover"
      />
    </motion.div>
  );
}
