import type { Screen } from '../../shared/feature'
import { VoucherPage } from './VoucherPage'
import { Vouchers } from './Vouchers'

export { vouchers, type Voucher } from './api'
export { StatusPill } from './StatusPill'
export const vouchersScreen: Screen = {
  path: '/vouchers', label: 'Vouchers', icon: 'vouchers', module: 'vouchers', Page: Vouchers,
  pages: [{ path: '/vouchers/:id', Page: VoucherPage }],
}
