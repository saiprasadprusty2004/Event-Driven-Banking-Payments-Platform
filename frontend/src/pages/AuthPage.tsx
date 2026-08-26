import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../AuthContext'

export default function AuthPage({mode}:{mode:'login'|'register'}){
  const auth=useAuth();const[error,setError]=useState('');const[busy,setBusy]=useState(false)
  async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();setBusy(true);setError('');const data=new FormData(event.currentTarget)
    try{if(mode==='login')await auth.login(String(data.get('email')),String(data.get('password')));else await auth.register(String(data.get('fullName')),String(data.get('email')),String(data.get('password')))}
    catch(e){setError(e instanceof Error?e.message:'Unable to continue')}finally{setBusy(false)}}
  return <main className="auth-shell"><section className="brand-panel"><span className="eyebrow">MERIDIAN DIGITAL BANK</span><h1>Money movement,<br/><em>made accountable.</em></h1><p>A resilient event-driven platform where every rupee, retry, and decision leaves a trace.</p><div className="stat-row"><span><b>2×</b> ledger entries</span><span><b>0</b> duplicate effects</span></div></section>
    <section className="auth-card"><div><span className="mark">M</span><h2>{mode==='login'?'Welcome back':'Open your account'}</h2><p>{mode==='login'?'Use the demo credentials or your own account.':'Your INR savings account is created instantly.'}</p></div>
      <form onSubmit={submit}>{mode==='register'&&<label>Full name<input name="fullName" required maxLength={120}/></label>}<label>Email<input name="email" type="email" required autoComplete="email" defaultValue={mode==='login'?'customer@bank.local':''}/></label><label>Password<input name="password" type="password" required minLength={10} autoComplete={mode==='login'?'current-password':'new-password'} defaultValue={mode==='login'?'Customer@123':''}/></label>{error&&<div className="error">{error}</div>}<button disabled={busy}>{busy?'Please wait…':mode==='login'?'Sign in securely':'Create account'}</button></form>
      <p className="switch">{mode==='login'?<>New here? <Link to="/register">Create an account</Link></>:<>Already registered? <Link to="/login">Sign in</Link></>}</p></section></main>
}
