import { screen } from '@testing-library/react'
import { list, replies, start } from '../../test/app'

test('a user shows their role even when the role list is not there', async () => {
  replies['GET members/'] = [200, list([{
    id: 7, name: 'Bo', email: 'bo@x.test', role: 4, role_name: 'Viewer', department: 2,
    department_name: 'Finance', is_active: true, is_self: false,
  }])]
  const user = start('/users', { users: ['read', 'write', 'delete'] })
  await user.click(await screen.findByText('bo@x.test'))
  expect(screen.getByLabelText('Role')).toHaveDisplayValue('Viewer')
  expect(screen.getByLabelText('Department')).toHaveDisplayValue('Finance')
})
