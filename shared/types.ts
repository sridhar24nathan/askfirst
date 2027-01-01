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
  /** Which client reply the quote comes from: 1 for the first reply. Not set for the first message. */
  from?: number
  /** What the client wrote about this before their reply. */
  earlier?: Pick<Item, 'quote' | 'start' | 'end' | 'from'>
}

export interface Question { id: string; itemId: string; text: string }
export interface Unused { text: string; start: number; end: number; from?: number }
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
  /** Later messages from the client, oldest first. */
  replies?: { text: string; at: number }[]
  /** Earlier states of this brief, oldest first. See history.ts. */
  versions?: Version[]
  /** What the brief on screen is, for example "Your edits". Not set on a brief that was never changed. */
  now?: { name: string; at: number }
}

export interface Version { name: string; at: number; items: Item[]; questions: Question[]; unused: Unused[] }

/** A line the client has not answered yet, sent with their reply so that "Yes" or "20 January" can be understood. */
export interface OpenPoint { id: string; field: Field; topic: string; question: string; number: number | null; clientWords: string }

/** What one reply says. The items carry the id of the open point they answer. */
export interface Reply { items: (Item & { answers?: string })[]; questions: Question[]; unused: Unused[]; rejected: Rejected[]; sentenceCount: number }

export const MAX_MESSAGE = 4000
export const MAX_QUESTIONS = 7
