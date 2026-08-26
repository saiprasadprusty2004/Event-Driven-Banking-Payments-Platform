import { useEffect, useState } from 'react'
import { api } from '../api'
import type { Account, Page, Transfer } from '../types'

const money=(value:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(value)
export default function Overview({refresh}:{refresh:number}){
  const[accounts,setAccounts]=useState<Account[]>([]);const[recent,setRecent]=useState<Transfer[]>([])
  useEffect(()=>{Promise.all([api.get<Account[]>('/api/v1/accounts'),api.get<Page<Transfer>>('/api/v1/transfers?size=5')]).then(([a,t])=>{setAccounts(a);setRecent(t.content)})},[refresh])
  return <><section className="balance-grid">{accounts.map(a=><article className="balance-card" key={a.id}><span>{a.accountType} ACCOUNT</span><h2>{money(a.balance)}</h2><p>•••• {a.accountNumber.slice(-4)} · {a.currency}</p><div className="card-orbit"/></article>)}</section>
    <section className="panel"><div className="panel-head"><div><span className="eyebrow">LATEST ACTIVITY</span><h2>Recent transfers</h2></div></div><div className="table">{recent.length===0?<p className="empty">No transfers yet.</p>:recent.map(t=><div className="table-row" key={t.id}><span className={`status ${t.status.toLowerCase()}`}>{t.status}</span><div><strong>{t.reference||'Bank transfer'}</strong><small>{new Date(t.createdAt).toLocaleString()}</small></div><b>{money(t.amount)}</b></div>)}</div></section></>
}

