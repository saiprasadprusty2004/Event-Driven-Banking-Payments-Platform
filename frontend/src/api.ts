import type { AuthResponse } from './types'

let accessToken: string | null = null
export const setAccessToken = (token: string | null) => { accessToken = token }

export class ApiError extends Error {
  constructor(public status:number, public code:string, message:string){ super(message) }
}

async function raw<T>(path:string, init:RequestInit={}, retry=true):Promise<T>{
  const headers = new Headers(init.headers)
  if(init.body && !headers.has('Content-Type')) headers.set('Content-Type','application/json')
  if(accessToken) headers.set('Authorization',`Bearer ${accessToken}`)
  const response=await fetch(path,{...init,headers,credentials:'include'})
  if(response.status===401 && retry && !path.includes('/auth/')){
    const refreshed=await fetch('/api/v1/auth/refresh',{method:'POST',credentials:'include'})
    if(refreshed.ok){const auth=await refreshed.json() as AuthResponse;setAccessToken(auth.accessToken);return raw<T>(path,init,false)}
  }
  if(!response.ok){const problem=await response.json().catch(()=>({title:'REQUEST_FAILED',detail:'Request failed'}));throw new ApiError(response.status,problem.title,problem.detail)}
  if(response.status===204)return undefined as T
  return response.json() as Promise<T>
}

export const api={
  get:<T>(path:string)=>raw<T>(path),
  post:<T>(path:string,body?:unknown,headers?:Record<string,string>)=>raw<T>(path,{method:'POST',body:body===undefined?undefined:JSON.stringify(body),headers}),
  put:<T>(path:string,body:unknown)=>raw<T>(path,{method:'PUT',body:JSON.stringify(body)}),
  patch:<T>(path:string,body?:unknown)=>raw<T>(path,{method:'PATCH',body:body===undefined?undefined:JSON.stringify(body)}),
  delete:<T>(path:string)=>raw<T>(path,{method:'DELETE'})
}

