import type { Account } from './api'

export type Node = Account & { depth: number; hasChildren: boolean }

/** Orders the chart so that every account follows its group. Siblings sort by code. */
export function toTree(accounts: Account[]): Node[] {
  const children = Map.groupBy(accounts, (a) => a.parent)
  const walk = (parent: number | null, depth: number): Node[] =>
    (children.get(parent) ?? [])
      .toSorted((a, b) => a.code.localeCompare(b.code))
      .flatMap((a) => [{ ...a, depth, hasChildren: children.has(a.id) }, ...walk(a.id, depth + 1)])
  return walk(null, 0)
}

/** The ids of an account's group, that group's group and so on. */
export function groupsAbove(accounts: Account[], id: number | null): number[] {
  const parent = accounts.find((a) => a.id === id)
  return parent ? [parent.id, ...groupsAbove(accounts, parent.parent)] : []
}
