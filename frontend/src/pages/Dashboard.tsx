import { useState } from 'react'
import { useAuth } from '../AuthContext'
import Overview from '../sections/Overview'
import Beneficiaries from '../sections/Beneficiaries'
import TransferForm from '../sections/TransferForm'
import History from '../sections/History'
import Notifications from '../sections/Notifications'
import AdminPanel from '../sections/AdminPanel'

type Section='overview'|'beneficiaries'|'transfer'|'history'|'notifications'|'admin'
export default function Dashboard(){
  const {user,logout}=useAuth();const[section,setSection]=useState<Section>('overview');const[refresh,setRefresh]=useState(0)
  const items:[Section,string][]=[['overview','Overview'],['beneficiaries','Beneficiaries'],['transfer','Make transfer'],['history','Transactions'],['notifications','Notifications']]
  if(user?.role==='ADMIN')items.push(['admin','Operations'])
  return <div className="app-shell"><aside><div className="logo"><span className="mark">M</span><strong>Meridian</strong></div><nav>{items.map(([id,label])=><button key={id} className={section===id?'active':''} onClick={()=>setSection(id)}>{label}</button>)}</nav><div className="profile"><div className="avatar">{user?.fullName.charAt(0)}</div><div><strong>{user?.fullName}</strong><small>{user?.role}</small></div><button className="logout" onClick={logout}>Sign out</button></div></aside>
    <main className="content"><header><div><span className="eyebrow">SECURE BANKING</span><h1>{items.find(i=>i[0]===section)?.[1]}</h1></div><div className="live"><i/> Systems operational</div></header>
      {section==='overview'&&<Overview refresh={refresh}/>} {section==='beneficiaries'&&<Beneficiaries onChanged={()=>setRefresh(x=>x+1)}/>} {section==='transfer'&&<TransferForm onComplete={()=>setRefresh(x=>x+1)}/>} {section==='history'&&<History refresh={refresh}/>} {section==='notifications'&&<Notifications/>} {section==='admin'&&<AdminPanel/>}
    </main></div>
}

