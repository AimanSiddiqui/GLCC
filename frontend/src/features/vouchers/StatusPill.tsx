import { Pill } from '../../shared/ui'
import { STATUS, type VoucherStatus } from './api'

export const StatusPill = ({ status }: { status: VoucherStatus }) => (
  <Pill on={status === 'posted'}>{STATUS[status]}</Pill>
)
