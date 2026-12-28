import { resource } from '../../shared/api/resource'
import type { Screen } from '../../shared/feature'
import { codeNameEditor, ListPage } from '../../shared/records'

export type VoucherType = { id: number; code: string; name: string }
export const voucherTypes = resource<VoucherType>('voucher-types')

const Editor = codeNameEditor({
  resource: voucherTypes, module: 'voucher_types', noun: 'voucher type', codeLength: 10, nameLength: 60,
})

const VoucherTypes = () => (
  <ListPage<VoucherType> title="Voucher types" noun="voucher type" module="voucher_types"
    resource={voucherTypes} starter="Add the usual voucher types" name={(t) => t.name}
    Editor={Editor} columns={[
      { title: 'Code', width: '20%', cell: (t) => t.code },
      { title: 'Name', width: '55%', cell: (t) => t.name },
      { title: 'First number', width: '25%', cell: (t) => `${t.code}-0001` },
    ]} />
)

export const voucherTypesScreen: Screen = {
  path: '/voucher-types', label: 'Voucher types', icon: 'types', module: 'voucher_types', Page: VoucherTypes,
}
