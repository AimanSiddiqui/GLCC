import { screen, waitFor } from '@testing-library/react'
import type { Permissions } from '../../shared/session'
import { list, replies, sent, session, start } from '../../test/app'

const FULL: Permissions = { users: ['read'] }
beforeEach(() => { replies['GET members/'] = [200, list([])] })

test('sign in by keyboard, after a wrong password', async () => {
  replies['POST auth/login/'] = [400, { detail: 'The email or password is not correct.' }]
  const user = start('/', FULL, { 'GET auth/session/': [200, { authenticated: false }] })
  await waitFor(() => expect(screen.getByLabelText('Email')).toHaveFocus())
  await user.keyboard('ada@x.test{Tab}secret{Enter}')
  expect(await screen.findByRole('alert')).toHaveTextContent('not correct')
  replies['POST auth/login/'] = [200, session(FULL)]
  await user.keyboard('{Enter}')
  expect(await screen.findByRole('heading', { name: 'Users' })).toBeVisible()
  expect(sent.find((s) => s.key === 'POST auth/login/')?.body).toEqual({ email: 'ada@x.test', password: 'secret' })
})

test('an expired session returns to sign in', async () => {
  const user = start('/users', FULL)
  await screen.findByRole('heading', { name: 'Users' })
  replies['GET auth/session/'] = [200, { authenticated: false }]
  replies['GET roles/'] = [401, { detail: 'Signed out' }]
  await user.click(screen.getByRole('link', { name: 'Roles' }))
  expect(await screen.findByRole('heading', { name: /Sign in/ })).toBeVisible()
})
