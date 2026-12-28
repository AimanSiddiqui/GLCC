import { resource } from '../../shared/api/resource'

export type Member = {
  id: number
  email: string
  name: string
  role: number
  role_name: string
  department: number | null
  department_name: string | null
  is_active: boolean
  is_self: boolean
}
export const members = resource<Member>('members')
