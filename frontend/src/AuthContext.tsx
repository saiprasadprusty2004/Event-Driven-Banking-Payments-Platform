import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, setAccessToken } from './api'
import type { AuthResponse, User } from './types'

type AuthState={user:User|null;loading:boolean;login:(email:string,password:string)=>Promise<void>;register:(fullName:string,email:string,password:string)=>Promise<void>;logout:()=>Promise<void>}
const Context=createContext<AuthState|null>(null)

export function AuthProvider({children}:{children:ReactNode}){
  const [user,setUser]=useState<User|null>(null);const[loading,setLoading]=useState(true)
  useEffect(()=>{api.post<AuthResponse>('/api/v1/auth/refresh').then(a=>{setAccessToken(a.accessToken);setUser(a.user)}).catch(()=>{}).finally(()=>setLoading(false))},[])
  const accept=(a:AuthResponse)=>{setAccessToken(a.accessToken);setUser(a.user)}
  const login=async(email:string,password:string)=>accept(await api.post<AuthResponse>('/api/v1/auth/login',{email,password}))
  const register=async(fullName:string,email:string,password:string)=>accept(await api.post<AuthResponse>('/api/v1/auth/register',{fullName,email,password}))
  const logout=async()=>{await api.post('/api/v1/auth/logout');setAccessToken(null);setUser(null)}
  return <Context.Provider value={{user,loading,login,register,logout}}>{children}</Context.Provider>
}
export const useAuth=()=>{const value=useContext(Context);if(!value)throw new Error('AuthProvider is missing');return value}

