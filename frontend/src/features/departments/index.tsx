import { resource } from '../../shared/api/resource'
import type { Screen } from '../../shared/feature'
import { codeNameEditor, ListPage } from '../../shared/records'

export type Department = { id: number; code: string; name: string; member_count?: number }
export const departments = resource<Department>('departments')

const Editor = codeNameEditor({
  resource: departments, module: 'users', noun: 'department', codeLength: 20, nameLength: 120,
})

const Departments = () => (
  <ListPage<Department> title="Departments" noun="department" module="users" resource={departments}
    name={(d) => d.name} Editor={Editor} columns={[
      { title: 'Code', width: '20%', cell: (d) => d.code },
      { title: 'Name', width: '55%', cell: (d) => d.name },
      { title: 'Users', width: '25%', cell: (d) => d.member_count },
    ]} />
)

export const departmentsScreen: Screen = {
  path: '/departments', label: 'Departments', icon: 'departments', module: 'users', Page: Departments,
}
