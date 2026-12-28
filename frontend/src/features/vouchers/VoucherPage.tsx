import { useQuery } from '@tanstack/react-query'
import { useParams } from 'react-router'
import { accounts } from '../accounts'
import { voucherTypes } from '../voucher-types'
import { vouchers } from './api'
import { VoucherForm } from './VoucherForm'

/** Loads what the form needs, and gives every voucher a form of its own. */
export function VoucherPage() {
  const id = useParams().id!
  const query = useQuery({ ...vouchers.one(id), enabled: id !== 'new', refetchOnMount: 'always' })
  const types = useQuery(voucherTypes.all())
  const chart = useQuery(accounts.all())
  const error = query.error ?? types.error ?? chart.error
  if (error) return <div className="page"><p className="error" role="alert">{error.message}</p></div>
  // Never start from a cached copy: saving it back would be refused as out of date.
  const ready = types.data && chart.data && (id === 'new' || query.isFetchedAfterMount)
  if (!ready) return <div className="page"><p className="empty">Loading…</p></div>
  return (
    <VoucherForm key={`${id} ${query.data?.status}`} voucher={query.data}
      types={types.data} accounts={chart.data} />
  )
}
