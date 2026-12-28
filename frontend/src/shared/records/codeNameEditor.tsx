import type { Resource } from '../api/resource'
import { Field } from '../ui'
import type { EditorProps } from './types'
import { EditorDialog, useEditor } from './useEditor'

type CodeName = { id: number; code: string; name: string }

/** The form for records that are only a code and a name. */
export function codeNameEditor<T extends CodeName>({ resource, module, noun, codeLength, nameLength }: {
  resource: Resource<T>; module: string; noun: string; codeLength: number; nameLength: number
}) {
  return function Editor(props: EditorProps<T>) {
    const { item } = props
    const editor = useEditor({
      ...props, resource, module, noun, initial: { code: item?.code ?? '', name: item?.name ?? '' },
    })
    const { form, set, fields, edit } = editor
    return (
      <EditorDialog editor={editor} title={item ? noun[0]!.toUpperCase() + noun.slice(1) : `New ${noun}`}>
        <Field label="Code" autoFocus maxLength={codeLength} value={form.code} disabled={!edit}
          error={fields.code} onChange={(e) => set({ code: e.target.value })} />
        <Field label="Name" maxLength={nameLength} value={form.name} disabled={!edit}
          error={fields.name} onChange={(e) => set({ name: e.target.value })} />
      </EditorDialog>
    )
  }
}
