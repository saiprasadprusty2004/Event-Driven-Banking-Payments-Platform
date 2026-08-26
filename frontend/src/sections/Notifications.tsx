import { useEffect, useState } from 'react'
import { api } from '../api'
import type { Notification } from '../types'
export default function Notifications(){const[list,setList]=useState<Notification[]>([]);const load=()=>api.get<Notification[]>('/api/v1/notifications').then(setList);useEffect(()=>{load()},[]);async function read(id:string){await api.patch(`/api/v1/notifications/${id}/read`);load()}return <section className="panel"><span className="eyebrow">EVENT-DRIVEN</span><h2>Notifications</h2>{list.length===0?<p className="empty">Kafka-driven updates will appear here.</p>:list.map(n=><button className={`notice ${n.readAt?'read':''}`} key={n.id} onClick={()=>read(n.id)}><i/><div><strong>{n.title}</strong><p>{n.message}</p><small>{new Date(n.createdAt).toLocaleString()}</small></div></button>)}</section>}

