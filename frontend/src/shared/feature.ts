import type { ComponentType } from 'react'
import type { IconName } from './ui'

/** What a feature hands to the app: one entry in the menu, with the pages that belong to it. */
export type Screen = {
  path: string
  label: string
  icon: IconName
  /** The module of the server whose read access opens it. */
  module: string
  Page: ComponentType
  /** Further pages under the same access, such as one record. */
  pages?: { path: string; Page: ComponentType }[]
}
