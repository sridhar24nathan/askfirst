export type Status = 'confirmed' | 'unclear' | 'missing'

export const FIELDS = ['purpose', 'pages', 'features', 'payment', 'content', 'design', 'deadline', 'budget', 'hosting', 'revisions', 'done', 'other'] as const
export type Field = (typeof FIELDS)[number]

export const PROJECT_TYPES = ['website', 'app', 'design', 'video', 'writing', 'other'] as const
export type ProjectType = (typeof PROJECT_TYPES)[number]

export interface Item {
  id: string
  field: Field
  label: string
  value: string
  status: Status
  /** The client's exact words, copied from the message. Empty for missing items. */
  quote: string
  /** Where the quote sits in the message, or null for missing items. */
  start: number | null
  end: number | null
  /** Why the item has this label, in plain words. */
  reason: string
  /** True once a person changes the line. It is then never shown as the client's words. */
  edited?: boolean
}

export interface Question { id: string; itemId: string; text: string }
export interface Unused { text: string; start: number; end: number }
export interface Rejected { label: string; value: string; quote: string }

export interface Brief {
  message: string
  projectType: ProjectType
  items: Item[]
  questions: Question[]
  /** Sentences that no item used. The person should read them. */
  unused: Unused[]
  /** AI suggestions thrown away because their quote is not in the message. */
  rejected: Rejected[]
  sentenceCount: number
}

export const MAX_MESSAGE = 4000
export const MAX_QUESTIONS = 7
