'use client';

import {useRef} from 'react';
import {CaretDown,Check} from '@phosphor-icons/react';

const coins=[
  ['HUSD','Hasp USD','#c9d5ff','Use Hasp wallet for deposits up to 9.99 HUSD. Larger deposits require another Fiber wallet.'],
  ['SUSD','Sapa USD','#d7b2ff','Use a Fiber wallet with SUSD in a payment channel. The faucet supplies on-chain tokens.'],
  ['CKB','Nervos','#a4f1d2','Native testnet CKB. Guests need a funded CKB channel in a Fiber wallet.'],
  ['RUSD','RUSD','#d4eaff','The host needs an incoming RUSD channel before guests can pay. The faucet may be unavailable.'],
] as const;
function Mark({coin}:{coin:typeof coins[number]}){
  const [symbol,,color]=coin;
  return <svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32" fill="none">
    <circle cx="16" cy="16" r="16" fill={color}/>
    {symbol==='CKB'?<path fill="#11131a" d="M8 24V8h4l8 8V8h4v16h-4l-8-8v8z"/>:
    symbol==='HUSD'?<path stroke="#171a21" strokeWidth="4" strokeLinecap="round" d="M10 8v16m0-10h6a6 6 0 0 1 6 6v4"/>:
    <><path stroke="#171a21" strokeWidth="1.4" d="M16 5v4m0 14v4"/>
      <text x="16" y="23" fontSize="20" fontWeight="700" textAnchor="middle" fill="#171a21">{symbol[0]}</text></>}
  </svg>
}
export function DepositAsset({value,change}:{value:string;change:(value:string)=>void}){
  const menu=useRef<HTMLDetailsElement>(null);
  const selected=coins.find(c=>c[0]===value)??coins[0];
  function close(){if(menu.current){menu.current.open=false;menu.current.querySelector('summary')?.focus()}}
  return <div className="deposit-asset">
    <span>Deposit currency</span>
    <details ref={menu} onKeyDown={e=>{if(e.key==='Escape')close()}}
      onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))e.currentTarget.open=false}}>
      <summary aria-label={'Deposit currency, '+selected[0]}><Mark coin={selected}/>{selected[0]}<CaretDown weight="duotone"/></summary>
      <div>{coins.map(coin=><button key={coin[0]} type="button" aria-pressed={coin===selected}
        onClick={()=>{change(coin[0]);close()}}>
        <Mark coin={coin}/><span>{coin[0]}{coin[0]!==coin[1]&&<small>{coin[1]}</small>}</span>
        {coin===selected&&<Check weight="duotone"/>}
      </button>)}</div>
    </details>
  </div>
}
export function CurrencyNote({value}:{value:string}){
  return <p className="hint">{coins.find(c=>c[0]===value)?.[3]} {value==='SUSD'&&<a className="underline" href="https://susd.truthixify.dev" target="_blank" rel="noreferrer">SUSD faucet ↗</a>}</p>
}
