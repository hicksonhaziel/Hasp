'use client';

import Image from 'next/image';
import { motion } from 'framer-motion';

export type HaspAvatarRole = 'organiser' | 'attendee' | 'builder';

const AVATAR_SRC: Record<HaspAvatarRole, string> = {
  organiser: '/brand/avatar-organiser.jpg',
  attendee: '/brand/avatar-attendee.jpg',
  builder: '/brand/avatar-builder.jpg',
};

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
      className={`relative shrink-0 overflow-hidden rounded-full bg-white p-[2px] ${className}`}
    >
      <Image
        src={AVATAR_SRC[role]}
        alt={alt ?? `${role} avatar`}
        width={size}
        height={size}
        className="h-full w-full rounded-full object-cover"
      />
    </motion.div>
  );
}
