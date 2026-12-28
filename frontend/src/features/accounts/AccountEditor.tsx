import { useQuery } from '@tanstack/react-query'
import { EditorDialog, useEditor, type EditorProps } from '../../shared/records'
import { Field, Select } from '../../shared/ui'
import { ACCOUNT_TYPES, accounts, type Account, type AccountType } from './api'
import { groupsAbove, toTree } from './tree'

export function AccountEditor({ reveal, ...props }: EditorProps<Account> & {
  /** Opens the group in the tree, so that the saved account can be seen. */
  reveal: (group: number | null) => void
}) {
  const { item } = props
  const chart = useQuery(accounts.all()).data ?? []
  const editor = useEditor({
    ...props, resource: accounts, module: 'accounts', noun: 'account',
    initial: {
      code: item?.code ?? '', name: item?.name ?? '', parent: item?.parent ?? null,
      type: item?.type ?? 'asset', is_postable: item?.is_postable ?? true,
      is_active: item?.is_active ?? true,
    },
    onSaved: (form) => reveal(form.parent),
  })
  const { form, set, fields, edit } = editor
  // An account can't move into itself or into anything below it.
  const groups = toTree(chart).filter((a) =>
    !a.is_postable && !(item && [a.id, ...groupsAbove(chart, a.parent)].includes(item.id)))
  return (
    <EditorDialog editor={editor} title={item ? 'Account' : 'New account'} error={fields.is_active}>
      <div className="pair code-name">
        <Field label="Code" autoFocus maxLength={20} value={form.code} disabled={!edit}
          error={fields.code} onChange={(e) => set({ code: e.target.value })} />
        <Field label="Name" maxLength={120} value={form.name} disabled={!edit}
          error={fields.name} onChange={(e) => set({ name: e.target.value })} />
      </div>
      <Select label="Group" value={form.parent ?? ''} disabled={!edit} error={fields.parent}
        onChange={(e) => {
          const group = groups.find((g) => g.id === Number(e.target.value))
          set({ parent: group?.id ?? null, ...(group && { type: group.type }) })
        }}>
        <option value="">None (top level)</option>
        {groups.map((g) => (
          <option key={g.id} value={g.id}>{'\u2003'.repeat(g.depth)}{g.code} {g.name}</option>
        ))}
      </Select>
      <div className="pair">
        <Select label="Type" value={form.type} disabled={!edit || form.parent !== null}
          error={fields.type} onChange={(e) => set({ type: e.target.value as AccountType })}>
          {Object.entries(ACCOUNT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        <Select label="Used for" value={form.is_postable ? 'entries' : 'group'} disabled={!edit}
          error={fields.is_postable}
          onChange={(e) => set({ is_postable: e.target.value === 'entries' })}>
          <option value="entries">Taking entries</option>
          <option value="group">Grouping accounts</option>
        </Select>
      </div>
      <label className="check"><input type="checkbox" checked={form.is_active} disabled={!edit}
        onChange={(e) => set({ is_active: e.target.checked })} />Active</label>
    </EditorDialog>
  )
}
