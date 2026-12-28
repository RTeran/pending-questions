export type Option = { key: string; label: string }

export type Question = {
  n: number
  question: string
  context: string
  options: Option[]
  recommended?: string
  askedAt: string
  draft?: string
  queuedAt?: string
  outcome?: Outcome
}

export type Outcome = 'answered' | 'done' | 'cancelled'

export type Action = {
  n: number
  action: string
  context: string
  url?: string
  askedAt: string
  draft?: string
  queuedAt?: string
  outcome?: Outcome
}

export type TasksSource = {
  path: string
  exists: boolean
  text: string
  hash: string
  isTooLarge: boolean
  draft: string
  isDismissed: boolean
  isSetupAsked: boolean
  isConfirmed: boolean
}

export type FlowTask = {
  key: string
  id: string
  title: string
  node: 'analysis' | 'design' | 'approve' | 'impl' | 'gate' | 'lite' | 'full' | 'ask' | 'blocked' | 'done'
  url?: string
}

export type Flow = { tasks: FlowTask[]; openKey: string }

export type Section = 'questions' | 'actions' | 'tasks'

export type Unseen = Record<Section, boolean>

export type ChainState = { id: string; seen: string; endReason: string }

export type View =
  | { kind: 'list' }
  | { kind: 'question'; n: number }
  | { kind: 'actions' }
  | { kind: 'action'; n: number }
  | { kind: 'tasks' }
  | { kind: 'tasks-flow' }
  | { kind: 'tasks-setup' }

export type SessionPage = { slug: string; version: string; url: string; isReady: boolean }

export type Remote = { url: string; pageError: string; noticeError: string }

export type ScrollCache = { key: string; contentRows: number }

declare module 'claude-code' {
  interface PluginState {
    'pending-questions': {
      questions: Shaped<Question[]>
      actions: Shaped<Action[]>
      tasks: Shaped<TasksSource>
      flow: Shaped<Flow>
      chain: Shaped<ChainState>
      unseen: Shaped<Unseen>
      view: Shaped<View>
      now: string
      scroll: Shaped<ScrollCache>
      remote: Shaped<Remote>
    }
  }
}
