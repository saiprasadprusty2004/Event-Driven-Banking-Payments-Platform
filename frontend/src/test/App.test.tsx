import { render,screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { vi,test,expect } from 'vitest'
import AuthPage from '../pages/AuthPage'

vi.mock('../AuthContext',()=>({useAuth:()=>({login:vi.fn(),register:vi.fn()})}))
test('renders the secure login form',()=>{
  render(<MemoryRouter><AuthPage mode="login"/></MemoryRouter>)
  expect(screen.getByRole('heading',{name:'Welcome back'})).toBeInTheDocument()
  expect(screen.getByRole('button',{name:'Sign in securely'})).toBeEnabled()
})
