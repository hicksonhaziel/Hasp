'use client';

import { motion, useReducedMotion } from 'framer-motion';

type Mood = 'invite' | 'waiting' | 'ready' | 'celebrate' | 'closed';

// The notches in the illustrated pass match the perforation on the printed ticket.
export function TicketArt({ mood = 'invite' }: { mood?: Mood }) {
  const still = useReducedMotion();
  const happy = mood === 'celebrate';
  const quiet = mood === 'waiting' || mood === 'closed';
  const ink = '#171A21';
  const paper = 'M-103-66H99Q110-66 110-55V-17A17 17 0 0 0 110 17V55Q110 66 99 66H-103Q-114 66-114 55V17A17 17 0 0 0-114-17V-55Q-114-66-103-66Z';
  return (
    <svg viewBox="0 0 460 332" aria-hidden="true" fill="none" stroke={ink} strokeWidth="4.5"
      strokeLinecap="round" strokeLinejoin="round" className="pass-art">
      <ellipse fill={ink} cx="222" cy="298" rx="129" ry="6" stroke="none" />
      <g className="pass-sparks">
        <path fill="white" d="M105 34Q105 59 82 62Q105 63 105 90Q108 64 130 62Q107 58 105 34Z"/>
        <path fill="#D7B2FF" d="M381 196Q381 220 359 221Q381 224 381 247Q383 224 404 221Q383 218 381 196Z"/>
        <path d="M51 125l32 6m-51 13 39 6m-22 17 16-1M303 38l8-12m6 22 17-7"/>
        <circle fill="white" cx="67" cy="250" r="7" />
      </g>
      <g strokeWidth="13">
        <path d="M193 190q-8 55-62 47m108-42q40 7 62 52" />
        <path d="M133 147q-31 7-40 46m215-69q48 33 72-15" />
      </g>
      <g fill="white">
        <g transform="rotate(-25 118 241)">
          <path d="M144 219q10 16-1 28l-31 13q-13 3-16-10l-12-45q-2-15 10-16c19-2 32 10 36 31z"/>
          <path d="M93 191l14 51q3 10 12 14M113 215l12-6m-8 17 13-5"/>
          <path fill="#9EB3F7" d="M110 256l-4-7 38-15-1 13-25 11z"/>
        </g>
        <g transform="rotate(-27 300 258)">
          <path d="M274 237l37-1c4 16 18 10 30 19q9 7 8 23h-81v-24z"/>
          <path d="M268 268h80m-32-12 7-9m4 12 7-8"/>
          <path fill="#9EB3F7" d="M270 246l4-9 36-1 5 9z"/>
        </g>
        <path d="M82 187q13-7 25 4l-3 9q12 19-3 25-7 11-16 6-9 2-13-8-9-1-7-16 2-11 15-12z"/>
        <path d="M80 195l24 5m-30 22 3-9m8 17 3-10m15-4q-16 3-11-7"/>
        <motion.g style={{transformOrigin:'377px 115px'}}
          animate={still || quiet ? {} : {rotate:[0, -9, 7, -7, 0]}}
          transition={{duration:1.4,delay:.35,repeat:Infinity,repeatDelay:5}}>
          <path d="M360 110q-3-12-9-23c-6-15 5-19 14-8l4 4-9-28c-4-16 10-18 15-6l10 24 3-30c2-12 16-10 15 2l-2 32q13 6 7 19-1 11-16 18l-6 10-30-11z"/>
          <path d="M397 76q-10-4-12 6 0 4 9 9m13-1q-14-6-17 2-1 6 8 8m-32-20q20-3 15 12l-9 1m1 0q9 0 9 9"/>
          <path fill="#9EB3F7" d="M359 104l32 12-5 10-32-12z"/>
        </motion.g>
      </g>
      <g transform="translate(222 143)">
        <motion.g animate={still ? {rotate:-12} : {rotate:quiet ? -5 : happy ? -17 : -12, y:happy ? [0,-16,0] : 0}}
          initial={still ? false : {rotate:0,y:10}} transition={{duration:.55,ease:[.22,1,.36,1]}}>
          <path fill={ink} d={paper} transform="translate(3 7)" />
          <path fill={happy ? '#D4EAFF' : '#fff'} d={paper} />
          <path d="M51-65v130" strokeDasharray="4 10"/>
          <g strokeWidth="3.5"><path d="M70-39v78m8-78v78m13-78v78"/><path d="M85-39v78" strokeWidth="2"/></g>
          {happy || mood==='ready' ? <path d="M-77-7q8-23 17 0m46 0Q-6-30 3-7" strokeWidth="7"/> :
            <g fill={ink}><ellipse cx="-67" cy="-12" rx="5" ry="12"/><ellipse cx="-5" cy="-12" rx="5" ry="12"/></g>}
          <path d={quiet ? 'M-48 18h25' : 'M-59 13q24 32 49-3'} strokeWidth="6"/>
          <path d="M-92 7h13M8 7h13" stroke="#C997FA" strokeWidth="10"/>
        </motion.g>
      </g>
      {happy && <g strokeWidth="7" stroke="#7B63BF"><path d="m151 26 12 12M359 167l17 6M50 69l-14-8M411 135l-8 13"/></g>}
    </svg>
  );
}
