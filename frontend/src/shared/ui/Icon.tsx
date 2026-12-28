const PATHS = {
  overview: 'M4 4h7v7H4z M13 4h7v4h-7z M13 11h7v9h-7z M4 14h7v6H4z',
  users: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21c0-4 4-6 8-6s8 2 8 6',
  roles: 'M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z M9 12l2 2 4-4',
  departments: 'M4 20V9h7v11 M11 20V4h9v16 M3 20h18 M15 8h1 M15 12h1 M7 13h1',
  accounts: 'M4 6h16 M8 12h12 M8 18h12 M4 12h.01 M4 18h.01',
  types: 'M6 3h9l4 4v14H6z M9 12h7 M9 16h5',
  down: 'M6 9l6 6 6-6',
  vouchers: 'M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z M9 8h6 M9 12h6',
  periods: 'M4 6h16v14H4z M4 10h16 M8 3v4 M16 3v4',
  audit: 'M12 7v5l3 2 M4 12a8 8 0 1 0 3-6 M7 3v3h3',
  close: 'M7 7l10 10 M17 7L7 17',
  reports: 'M5 20V11 M12 20V4 M19 20v-6',
  download: 'M12 4v11 M7 10l5 5 5-5 M5 20h14',
  plus: 'M12 5v14 M5 12h14',
  left: 'M15 6l-6 6 6 6',
  right: 'M9 6l6 6-6 6',
}
export type IconName = keyof typeof PATHS
export const Icon = ({ name }: { name: IconName }) => (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={PATHS[name]} />
  </svg>
)
