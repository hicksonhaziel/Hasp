import Link from 'next/link';
import { HaspMarkA } from './HaspMarkA';

export function HaspWordmark(){
  return (
    <Link
      href="/"
      aria-label="Hasp home"
      className="group inline-flex items-end pb-0.5 transition-transform hover:scale-[1.02]"
    >
      <HaspMarkA state="locked" size={32} />
      <span className="-ml-[2px] translate-y-[1px] font-sans text-[21px] font-medium leading-none tracking-[-0.02em] text-[color:var(--hasp-text)]">
        asp
      </span>
    </Link>
  );
}
