import { useEffect, useState, type FormEvent } from 'react'
import { api } from '../api'
import type { Beneficiary } from '../types'

export default function Beneficiaries({onChanged}:{onChanged:()=>void}){
  const[list,setList]=useState<Beneficiary[]>([]);const[error,setError]=useState('');
  const load=()=>api.get<Beneficiary[]>('/api/v1/beneficiaries').then(setList);useEffect(()=>{load()},[])
  async function add(e:FormEvent<HTMLFormElement>){e.preventDefault();setError('');const f=new FormData(e.currentTarget);try{await api.post('/api/v1/beneficiaries',{accountNumber:f.get('accountNumber'),nickname:f.get('nickname')});e.currentTarget.reset();await load();onChanged()}catch(x){setError(x instanceof Error?x.message:'Unable to add')}}
  async function remove(id:string){await api.delete(`/api/v1/beneficiaries/${id}`);await load();onChanged()}
  async function rename(value:Beneficiary){const nickname=window.prompt('New nickname',value.nickname)?.trim();if(!nickname||nickname===value.nickname)return;await api.put(`/api/v1/beneficiaries/${value.id}`,{nickname});await load();onChanged()}
  return <div className="split"><section className="panel"><span className="eyebrow">TRUSTED RECIPIENTS</span><h2>Your beneficiaries</h2>{list.map(b=><div className="person" key={b.id}><div className="avatar">{b.nickname[0]}</div><div><strong>{b.nickname}</strong><small>•••• {b.accountNumber.slice(-4)} · Added {new Date(b.createdAt).toLocaleDateString()}</small></div><div><button className="text-button" onClick={()=>rename(b)}>Rename</button><button className="text-button danger" onClick={()=>remove(b.id)}>Remove</button></div></div>)}</section>
    <section className="panel compact"><span className="eyebrow">ADD NEW</span><h2>New beneficiary</h2><form onSubmit={add}><label>Account number<input name="accountNumber" required maxLength={20}/></label><label>Nickname<input name="nickname" required maxLength={80}/></label>{error&&<div className="error">{error}</div>}<button>Add beneficiary</button></form></section></div>
}
