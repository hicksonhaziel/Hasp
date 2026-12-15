'use client';

import {createContext,useContext,useEffect,useState} from 'react';
import {flushSync} from 'react-dom';
import type {ThemeMode} from '@hasp/ui';

type Theme = {ready:boolean;mode:ThemeMode;setMode:(mode:ThemeMode)=>void;toggle:(button:HTMLElement)=>void};
const ThemeContext=createContext<Theme>({ready:false,mode:'light',setMode:()=>{},toggle:()=>{}});

export function ThemeProvider({children}:{children:React.ReactNode}){
  const [ready,setReady]=useState(false);
  const [mode,update]=useState<ThemeMode>('light');
  useEffect(()=>{
    const sync=()=>{
      try{apply(localStorage.getItem('hasp-theme')==='dark'?'dark':'light')}catch{}
    };
    sync();
    setReady(true);
    const changed=(e:StorageEvent)=>{if(!e.key||e.key==='hasp-theme')sync()};
    window.addEventListener('storage',changed);
    return ()=>window.removeEventListener('storage',changed);
  },[]);
  function apply(next:ThemeMode){
    document.documentElement.dataset.theme=next;
    document.documentElement.classList.toggle('dark',next==='dark');
    update(next);
  }
  function setMode(next:ThemeMode){
    apply(next);
    try{localStorage.setItem('hasp-theme',next)}catch{}
  }
  function toggle(button:HTMLElement){
    const next=mode==='light'?'dark':'light';
    if(!document.startViewTransition||matchMedia('(prefers-reduced-motion: reduce)').matches){
      setMode(next);return;
    }
    const rect=button.getBoundingClientRect();
    const x=rect.left+rect.width/2,y=rect.top+rect.height/2;
    const radius=Math.hypot(Math.max(x,innerWidth-x),Math.max(y,innerHeight-y));
    const root=document.documentElement;
    root.style.setProperty('--theme-origin',x+'px '+y+'px');
    root.style.setProperty('--theme-radius',Math.ceil(radius)+'px');
    document.startViewTransition(()=>flushSync(()=>setMode(next)));
  }
  return <ThemeContext.Provider value={{ready,mode,setMode,toggle}}>{children}</ThemeContext.Provider>;
}
export const useTheme=()=>useContext(ThemeContext);
