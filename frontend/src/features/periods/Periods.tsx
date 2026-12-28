import { useState } from 'react'
import { showDate } from '../../shared/lib/dates'
import { ListPage } from '../../shared/records'
import { useSession } from '../../shared/session'
import { Pill, useToast } from '../../shared/ui'
import { periods, type Period } from './api'
import { PeriodEditor } from './PeriodEditor'
import { YearEnd } from './YearEnd'

export function Periods() {
  const { can } = useSession()
  const toast = useToast()
  const [closing, setClosing] = useState(false)
  return <>
    <ListPage<Period> title="Fiscal periods" noun="period" module="periods" resource={periods}
      tools={can('periods', 'post') && can('vouchers', 'post') && (
        <button type="button" onClick={() => setClosing(true)}>Close year</button>
      )}
      starter="Add the months of this year" name={(p) => p.name} Editor={PeriodEditor} columns={[
        { title: 'Name', width: '37%', cell: (p) => p.name },
        { title: 'Start', width: '22%', cell: (p) => showDate(p.start) },
        { title: 'End', width: '22%', cell: (p) => showDate(p.end) },
        { title: 'Status', width: '19%', cell: (p) => (
          <Pill on={!p.is_closed}>{p.is_closed ? 'Closed' : 'Open'}</Pill>
        ) },
      ]} />
    {closing && <YearEnd onClose={() => setClosing(false)} onDone={(message) => {
      setClosing(false)
      toast(message)
    }} />}
  </>
}
