import type { Go, Params } from './report'

type Props = { params: Params; go: Go }

export const AsOf = ({ params, go }: Props) => (
  <label>As of<input type="date" value={params.asOf} onChange={(e) => go({ as_of: e.target.value })} /></label>
)
export const FromTo = ({ params, go }: Props) => <>
  <label>From<input type="date" value={params.start} onChange={(e) => go({ start: e.target.value })} /></label>
  <label>To<input type="date" value={params.end} onChange={(e) => go({ end: e.target.value })} /></label>
</>
