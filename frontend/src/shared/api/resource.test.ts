import { QueryClient } from '@tanstack/react-query'
import { resource } from './resource'

test('all() collects every page', async () => {
  const urls: string[] = []
  vi.stubGlobal('fetch', async (url: string) => {
    urls.push(url)
    const rows = url.includes('page=1&') ? 200 : 5
    return new Response(JSON.stringify({ count: 205, results: Array.from({ length: rows }, (_, id) => ({ id })) }))
  })
  expect(await new QueryClient().fetchQuery(resource('things').all())).toHaveLength(205)
  expect(urls).toEqual(['/api/things/?page=1&page_size=200', '/api/things/?page=2&page_size=200'])
})
