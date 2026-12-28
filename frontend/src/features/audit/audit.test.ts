import { changes } from './Audit'

test('the audit log names what changed', () => {
  expect(changes({ role: 1, role_name: 'Viewer', is_active: true, name: 'Bo' }, { role: 2, role_name: 'Admin', is_active: true, name: 'Bo' }))
    .toEqual([['role name', 'Viewer', 'Admin']])
  expect(changes(null, { lines: [{ account_code: '1120', debit: '0.00', credit: '5.00' }], note: '' }))
    .toEqual([['lines', '–', '1120 credit 5.00']])
})
