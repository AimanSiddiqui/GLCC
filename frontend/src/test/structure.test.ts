/**
 * The rules that keep the parts apart:
 *   app > features > shared, and never the other way round.
 *   A feature uses another one only through its index file, and never in a circle.
 */
const files = import.meta.glob<string>('../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })

const imports = Object.entries(files).flatMap(([file, text]) => {
  if (/\.test\.tsx?$/.test(file) || file.startsWith('./')) return []
  const from = new URL(file, 'http://x/src/test/').pathname.slice(5)
  return [...text.matchAll(/(?:from|import) '(\.[^']+)'/g)]
    .map((m) => ({ from, to: new URL(m[1]!, `http://x/src/${from}`).pathname.slice(5) }))
})
const layer = (path: string) => path.split('/')[0]!
const feature = (path: string) => (layer(path) === 'features' ? path.split('/')[1]! : null)
const show = (all: typeof imports) => all.map((i) => `${i.from} uses ${i.to}`)

test('the layers only look down', () => {
  expect(imports.length).toBeGreaterThan(100)
  const height: Record<string, number> = { shared: 0, features: 1, app: 2, 'main.tsx': 3 }
  expect(show(imports.filter((i) => height[layer(i.to)]! > height[layer(i.from)]!))).toEqual([])
})

test('features meet only at their index', () => {
  expect(show(imports.filter((i) =>
    feature(i.to) && feature(i.to) !== feature(i.from) && i.to.split('/').length > 2))).toEqual([])
})

test('features do not depend on each other in a circle', () => {
  const uses = Map.groupBy(imports.filter((i) => feature(i.from) && feature(i.to) && feature(i.to) !== feature(i.from)),
    (i) => feature(i.from)!)
  const visit = (name: string, path: string[]): string[] => path.includes(name) ? [[...path, name].join(' > ')]
    : (uses.get(name) ?? []).flatMap((i) => visit(feature(i.to)!, [...path, name]))
  expect([...uses.keys()].flatMap((name) => visit(name, []))).toEqual([])
})
