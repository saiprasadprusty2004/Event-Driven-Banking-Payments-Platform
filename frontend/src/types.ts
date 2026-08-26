export type Role = 'CUSTOMER' | 'ADMIN'
export interface User { id:string; email:string; fullName:string; role:Role }
export interface AuthResponse { accessToken:string; user:User }
export interface Account { id:string; accountNumber:string; accountType:string; currency:string; balance:number }
export interface Beneficiary { id:string; nickname:string; accountNumber:string; destinationAccountId:string; createdAt:string }
export interface Transfer { id:string; sourceAccountId:string; destinationAccountId:string; beneficiaryId:string; amount:number; currency:string; reference?:string; status:'COMPLETED'|'REJECTED'; rejectionReason?:string; createdAt:string; completedAt?:string; idempotentReplay:boolean }
export interface Notification { id:string; userId:string; title:string; message:string; readAt?:string; createdAt:string }
export interface Page<T> { content:T[]; page:number; size:number; totalElements:number; totalPages:number }
export interface FraudRule { type:string; enabled:boolean; threshold:number; windowMinutes?:number; description:string; updatedAt:string }

