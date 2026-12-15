'use client';

import {useEffect,useRef,useState} from 'react';
import {ArrowRight,Check,LockSimple,Pause,Play,Scan} from '@phosphor-icons/react';
import {QRCodeSVG} from 'qrcode.react';

export function PhoneStory(){
  const scene=useRef<HTMLDivElement>(null);
  const [paused,setPaused]=useState(false);
  const [visible,setVisible]=useState(true);
  useEffect(()=>{
    const motion=matchMedia('(prefers-reduced-motion: reduce)');
    const change=()=>setPaused(motion.matches);
    change();
    motion.addEventListener('change',change);
    const observer=new IntersectionObserver(([entry])=>setVisible(!!entry?.isIntersecting));
    observer.observe(scene.current!);
    return ()=>{observer.disconnect();motion.removeEventListener('change',change)};
  },[]);
  return <figure className="story" aria-label="Example of reserving a seat, showing a ticket and releasing a deposit">
    <div className="story-frame" ref={scene} data-stop={paused||!visible} aria-hidden="true">
      <div className="story-orbit"/>
      <svg className="story-burst" viewBox="0 0 460 382" fill="none" stroke="#171a21" strokeWidth="3" strokeLinecap="round">
        <path d="M105 143l-23 -13m29 -3 -12 -22m4 56 -25 2M354 232l22 14m-13 -34 25 2m-45 34 9 20"/>
        <path fill="#d7b2ff" d="M361 56q2 24 21 26-19 2-21 27-2-25-22-27 20-2 22-26Z"/>
        <path fill="white" d="M97 249q2 23 19 25-17 2-19 23-2-21-20-23 18-2 20-25Z"/>
      </svg>
      <div className="story-camera">
        <img className="story-person" src="/brand/hero-attendee-phone.png" alt="" width={741} height={616} fetchPriority="high"/>
        <div className="story-device">
          <div className="story-glass">
            <div className="story-top"><img src="/brand/hasp-mark-64.png" alt=""/>Hasp</div>
            <div className="story-view story-reserve">
              <img className="story-flyer" src="/brand/patch-club.svg" alt=""/>
              <small>PATCH CLUB LAGOS</small>
              <strong>Build a pocket synth</strong>
              <div className="story-price"><LockSimple weight="duotone"/>2 HUSD deposit</div>
              <b>Save my seat <ArrowRight weight="duotone"/></b>
            </div>
            <div className="story-view story-pass">
              <small>MY TICKET</small>
              <strong>Build a pocket synth</strong>
              <div className="story-code"><QRCodeSVG value="Hasp • sample ticket • no admission" size={120} marginSize={2}/></div>
              <span><Scan weight="duotone"/>Scan at the door</span>
            </div>
            <div className="story-view story-done">
              <div className="story-check"><Check weight="duotone"/></div>
              <strong>You made it!</strong>
              <span>Checked in</span>
              <div className="story-return">2 HUSD<br/>released</div>
            </div>
          </div>
        </div>
      </div>
    </div>
    <figcaption><span>How it works</span>
      <button type="button" onClick={()=>setPaused(v=>!v)} aria-label={paused?'Play walkthrough':'Pause walkthrough'}>
        {paused?<Play weight="duotone"/>:<Pause weight="duotone"/>}
      </button>
    </figcaption>
  </figure>;
}
