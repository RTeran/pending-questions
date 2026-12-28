import type { Action, Outcome, Question } from '../types'

export type PageItem = {
  kind: 'question' | 'action'
  n: number
  text: string
  context: string
  options: { key: string; label: string }[]
  recommended: string
  url: string
  askedAt: string
  status: 'open' | Outcome
  reply: string
}

export type Row = { id: string; version: number; data: Partial<PageItem> }

export type Reply = { kind: 'question' | 'action'; n: number; outcome: Outcome; text: string }

export type PageOp =
  | { op: 'set'; path: string; data: Record<string, unknown>; ifVersion?: number }
  | { op: 'delete'; path: string; ifVersion: number }

export type PagePlan = { replies: Reply[]; deletes: PageOp[]; sets: PageOp[] }

export const ITEMS = 'items'
const MAX_OPS = 50

const itemOfQuestion = (q: Question): PageItem => ({
  kind: 'question',
  n: q.n,
  text: q.question,
  context: q.context,
  options: q.options,
  recommended: q.recommended ?? '',
  url: '',
  askedAt: q.askedAt,
  status: 'open',
  reply: q.draft ?? '',
})

const itemOfAction = (a: Action): PageItem => ({
  kind: 'action',
  n: a.n,
  text: a.action,
  context: a.context,
  options: [],
  recommended: '',
  url: a.url ?? '',
  askedAt: a.askedAt,
  status: 'open',
  reply: a.draft ?? '',
})

export const itemsOf = (questions: readonly Question[], actions: readonly Action[]) => {
  const items = new Map<string, PageItem>()
  for (const q of questions) if (!q.queuedAt) items.set(`Q${q.n}`, itemOfQuestion(q))
  for (const a of actions) if (!a.queuedAt) items.set(`A${a.n}`, itemOfAction(a))
  return items
}

// The connector wraps the documents in prose and a tag; each document is one JSON line.
export const rowsOfList = (text: string): Row[] =>
  text.split('\n').flatMap(line => {
    if (!line.startsWith('{')) return []
    try {
      const row = JSON.parse(line) as Partial<Row>
      return typeof row.id === 'string' && typeof row.version === 'number' && typeof row.data === 'object' && row.data !== null
        ? [row as Row]
        : []
    } catch {
      return []
    }
  })

const OUTCOMES: Record<PageItem['kind'], readonly unknown[]> = {
  question: ['answered', 'cancelled'],
  action: ['done', 'cancelled'],
}

export const planOf = (rows: readonly Row[], items: ReadonlyMap<string, PageItem>): PagePlan => {
  const plan: PagePlan = { replies: [], deletes: [], sets: [] }
  const known = new Set<string>()
  for (const { id, version, data } of rows) {
    known.add(id)
    const item = items.get(id)
    const path = `${ITEMS}/${id}`
    if (!item) {
      plan.deletes.push({ op: 'delete', path, ifVersion: version })
      continue
    }
    if (data.status === 'open') continue
    const text = typeof data.reply === 'string' ? data.reply.trim() : ''
    if (!OUTCOMES[item.kind].includes(data.status) || (data.status === 'answered' && text === '')) {
      plan.sets.push({ op: 'set', path, data: item, ifVersion: version })
      continue
    }
    plan.replies.push({ kind: item.kind, n: item.n, outcome: data.status as Outcome, text })
    plan.deletes.push({ op: 'delete', path, ifVersion: version })
  }
  for (const [id, item] of items) {
    if (!known.has(id)) plan.sets.push({ op: 'set', path: `${ITEMS}/${id}`, data: item })
  }
  return plan
}

export const batchesOf = (ops: readonly PageOp[]) =>
  Array.from({ length: Math.ceil(ops.length / MAX_OPS) }, (_, i) => ops.slice(i * MAX_OPS, (i + 1) * MAX_OPS))

const TASK_REF = /#\w+|\b[A-Z]{1,10}-\w*\d\w*\b|\b(?=[a-z]*\d[a-z]*\d)(?=\d*[a-z])[a-z0-9]{7,}\b/g
const BRANCH_LIKE = /^[^\s]*[-_/][^\s]*$/
const TASK_NAME_MAX = 60

// The task name goes in a message read at a glance: no ticket ids, and a branch name becomes words.
export const taskNameOf = (raw: unknown) => {
  if (typeof raw !== 'string') return ''
  const bare = raw.replace(TASK_REF, ' ').trim()
  const words = (BRANCH_LIKE.test(bare) ? bare.replace(/[-_/]+/g, ' ') : bare)
    .replace(/\(\s*\)|\[\s*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s\-–—:·|/_]+|[\s\-–—:·|/_]+$/g, '')
  return words.length > TASK_NAME_MAX ? `${words.slice(0, TASK_NAME_MAX - 1).trimEnd()}…` : words
}

export const folderOf = (path: string) => path.split('/').filter(part => part !== '').pop() ?? ''

export const AWAY_AFTER_SECONDS = 120

export const PRESENCE_PROBE = [
  "ioreg -n Root -d1 | grep -Eq '\"CGSSessionScreenIsLocked\" ?= ?(Yes|true|1)' && echo locked",
  'ioreg -r -c IOHIDSystem -k HIDIdleTime -d1 | awk \'/"HIDIdleTime"/ { printf "idle %d\\n", $NF / 1000000000; exit }\'',
].join('\n')

// With no reading, as on a machine without ioreg, nobody can be assumed to be watching.
export const isAwayFrom = (probe: string) => {
  const idle = /^idle (\d+)$/m.exec(probe)?.[1]
  return /^locked$/m.test(probe) || idle === undefined || Number(idle) >= AWAY_AFTER_SECONDS
}

export type Notice = {
  folder: string
  task: string
  questions: number
  actions: number
  isWaiting: boolean
  url: string
}
