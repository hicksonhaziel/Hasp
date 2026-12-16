export interface RoomCounts {
  checkedInReleasedCount:number;currentlyLocked:number;pendingSeats:number;
  promoted:number;confirmedReplacements:number;recoveredAttendees:number;earlyCancellations:number;waitlisted:number;
}
export function RoomBoard({room:r,capacity}:{room:RoomCounts;capacity:number|null}){
  const taken=r.checkedInReleasedCount+r.currentlyLocked+r.pendingSeats;
  if(capacity===null)return <section className="auditorium" aria-label="Attendance overview">
    <div className="house"><div className="stage-label"><span>Open registration</span></div>
    <dl><div><dt>Here</dt><dd>{r.checkedInReleasedCount}</dd></div><div><dt>Held</dt><dd>{r.currentlyLocked}</dd></div><div><dt>Reserved</dt><dd>{r.pendingSeats}</dd></div></dl></div>
    <div className="turnout"><span className="serial">Checked in</span><b>{r.checkedInReleasedCount}</b><p>{r.earlyCancellations} early cancellations</p></div>
  </section>;
  const groups=[
    ['Here',r.checkedInReleasedCount,'#171a21'],['Held',r.currentlyLocked,'#bd89ec'],
    ['Reserved',r.pendingSeats,'#9eb3f7'],['Open',Math.max(0,capacity-taken),'#fff'],
  ] as const;
  const columns=capacity<=24?Math.min(capacity,6):capacity<=48?8:capacity<=80?10:12;
  return <section className="auditorium" aria-label="Attendance overview">
    <div className="house">
      <div className="stage-label"><span>Room for {capacity}</span></div>
      {capacity<=120&&taken<=capacity?
        <div className="chairs" aria-hidden="true" style={{gridTemplateColumns:'repeat('+columns+',1fr)',maxWidth:columns*50}}>
          {groups.flatMap(([status,n,color])=>Array.from({length:n},(_,i)=>({status,color,id:status+i}))).map(({status,color,id},i)=>
            <svg key={id} viewBox="0 0 34 33" stroke="#171a21" strokeWidth="1.7" fill={color} strokeLinejoin="round"
              className={i%columns===columns/2-1?'aisle':''} style={{animationDelay:(i%columns)*23+'ms'}}>
              <rect x="5" y="3" width="24" height="22" rx="7"/>
              <path d="M6 16H4a2 2 0 0 0-2 2v7q0 4 4 4h22q4 0 4-4v-7a2 2 0 0 0-2-2h-2v6H6Z"/>
              <path d="M8 29v3m18-3v3"/>
              {status==='Here'&&<path stroke="white" strokeWidth="2.3" fill="none" d="m11 12 4 4 8-8"/>}
            </svg>)}
        </div>:<progress max={capacity} value={taken} aria-label="Occupied seats"/>}
      <dl>{groups.map(([status,n,color])=><div key={status}><dt><i style={{background:color}}/>{status}</dt><dd>{n}</dd></div>)}</dl>
    </div>
    <div className="turnout">
      <span className="serial">Checked in</span>
      <b key={r.checkedInReleasedCount} className="host-enter">{r.checkedInReleasedCount}<small> / {capacity}</small></b>
      <div className="pass-perf"/>
      <strong>{r.recoveredAttendees} arrived from the waitlist</strong>
      <p>{r.promoted} offered · {r.confirmedReplacements} confirmed · {r.waitlisted} waiting</p>
      <p>{r.earlyCancellations} early {r.earlyCancellations===1?'cancellation':'cancellations'}</p>
    </div>
  </section>
}
