export interface WorkspaceStep {
  name: string
  path: string
  /**
   * Omitted = HTML in an iframe, formatted Markdown, or an image preview,
   * selected by file extension. `card` = an editable .card.json document.
   */
  viewer?: 'card'
}

/** Milestone progress shown as a mini bar on the home card. */
export interface WorkspaceProgress {
  done: number
  total: number
  /** Short caption next to the count, e.g. the milestone name. */
  label?: string
}

export interface WorkspaceEntity {
  id: string
  title: string
  description: string
  /** Optional project emblem, relative to this entity's folder. */
  icon?: string
  /** Optional cover image for the home card, relative to this entity's folder. */
  cover?: string
  /**
   * Optional progress bar on the home card. Ignored (the card stays plain)
   * unless `total` > 0 and 0 <= `done` <= `total`.
   */
  progress?: WorkspaceProgress
  /** Optional short current phase, shown as a chip on the home card. */
  phase?: string
  type: 'standalone' | 'group'
  category: string
  created: string
  /** Last day the card's content changed; the home grid sorts and archives by it. */
  updated?: string
  /** Folder of the card's files, relative to the repo root. */
  folder: string
  steps: WorkspaceStep[]
  /** Tab to open for a card link without an explicit step; otherwise use latest. */
  defaultStep?: number
  status: 'active' | 'done' | 'archived'
  pinned?: boolean
}

export interface WorkspaceState {
  entities: WorkspaceEntity[]
}
