import { HaspMarkA } from './HaspMarkA';

export interface RoomCounts {
  checkedInReleasedCount: number;
  currentlyLocked: number;
  pendingSeats: number;
  promoted: number;
  recoveredAttendees: number;
  earlyCancellations: number;
  waitlisted: number;
}

export function RoomBoard({ room, capacity, updated }: {
  room: RoomCounts; capacity: number; updated: string;
}) {
  const occupied = room.checkedInReleasedCount + room.currentlyLocked + room.pendingSeats;
  const counts = [
    ['Here', room.checkedInReleasedCount], ['Locked', room.currentlyLocked],
    ['Pending', room.pendingSeats], ['Unallocated', Math.max(0, capacity - occupied)],
  ] as const;
  return (
    <section className="room-board" aria-label="Workshop seats">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl">Room for {capacity}</h2>
        <span className="text-xs">Last updated {updated}</span>
      </header>
      {capacity <= 120 && occupied <= capacity && (
        <div className="room-grid" aria-hidden="true">
          {counts.flatMap(([name, count]) => Array.from({ length: count }, (_, index) => (
            <svg key={name + index} data-seat={name} viewBox="0 0 24 26" fill="none"
              stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d={name === 'Locked' ? 'M6 11V8a6 6 0 0 1 12 0v3' : 'M6 11V8a6 6 0 0 1 11-3'} />
              <rect x="3" y="10" width="18" height="14" rx="5" />
              {name === 'Here' && <path d="m8 17 3 3 5-6" />}
              {name === 'Locked' && <path d="M12 16v3" />}
            </svg>
          )))}
        </div>
      )}
      <dl className="room-counts">
        {counts.map(([label, value]) => <div key={label} data-seat={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      <footer className="mt-4 flex items-center gap-3 border-t pt-4 text-sm">
        <HaspMarkA state="released" size={34} />
        <div aria-live="polite">
          <strong>{room.recoveredAttendees} checked in from the waitlist</strong>
          <p>{room.promoted} offered a seat · {room.waitlisted} waiting · {room.earlyCancellations} early {room.earlyCancellations === 1 ? 'cancellation' : 'cancellations'}</p>
        </div>
      </footer>
    </section>
  );
}
