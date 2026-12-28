import { useState, type ReactNode } from 'react'
import type { Resource, Row } from '../api/resource'
import { useSession } from '../session'
import { Dialog, Form, FormButtons, useSubmit } from '../ui'
import type { EditorProps } from './types'

const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1)

/** The state of a form for one record: what was typed, what the user may do, save and delete. */
export function useEditor<T extends Row, F extends object>({
  item, onClose, onDone, resource, module, noun, initial, toBody, onSaved, canEdit = true, canDelete = true,
}: EditorProps<T> & {
  resource: Pick<Resource<T>, 'save' | 'remove'>
  module: string
  noun: string
  initial: F
  /** What is sent, if that isn't the form as it is. */
  toBody?: (form: F) => unknown
  onSaved?: (form: F) => void
  /** False for records that are fixed, whatever the user's access. */
  canEdit?: boolean
  canDelete?: boolean
}) {
  const { can } = useSession()
  const [form, setForm] = useState(initial)
  const submit = useSubmit()
  const edit = can(module, 'write') && canEdit
  return {
    ...submit, form, edit, noun, onClose,
    set: (change: Partial<F>) => setForm((now) => ({ ...now, ...change })),
    save: () => {
      if (edit) submit.run(() => resource.save(item?.id, toBody ? toBody(form) : form), () => {
        onSaved?.(form)
        onDone(`${capital(noun)} ${item ? 'saved' : 'added'}`)
      })
    },
    remove: item && canDelete && can(module, 'delete')
      ? () => submit.run(() => resource.remove(item.id), () => onDone(`${capital(noun)} deleted`, true))
      : undefined,
  }
}

/** The dialog around it, with the general error and the buttons. */
export function EditorDialog({ editor, title, error, children }: {
  editor: Omit<ReturnType<typeof useEditor<Row, object>>, 'form' | 'set' | 'run'>
  title: string
  /** Shown in place of the general error. */
  error?: string
  children: ReactNode
}) {
  const message = error || editor.error
  return (
    <Dialog title={title} onClose={editor.onClose}>
      <Form onSubmit={editor.save} submit={`Save ${editor.noun}`}>
        {children}
        {message && <p className="error" role="alert">{message}</p>}
        <FormButtons canSave={editor.edit} busy={editor.busy} saveLabel="Save"
          onDelete={editor.remove} onClose={editor.onClose} />
      </Form>
    </Dialog>
  )
}
