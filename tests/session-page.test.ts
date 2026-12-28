import { describe, expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

const OPEN = 'mcp__pending-questions__question_open'
const ACTION_OPEN = 'mcp__pending-questions__action_open'
const NOTIFY = '/home/me/notify'

type Doc = { version: number; data: Record<string, unknown> }
type Op = { op: string; path: string; data?: Record<string, unknown>; ifVersion?: number }

const world = (on: On, stored: Record<string, unknown> = {}) => {
  const state = {
    presence: 'idle 0\n',
    pageFailure: '',
    failTool: '',
    notifyExit: 0,
    isSubmitFailing: false,
    sessionId: 'session-1',
  }
  const docs = new Map<string, Doc>()
  const calls: string[] = []
  const notices: Record<string, unknown>[] = []
  const submitted: { text: string; wait?: unknown }[] = []
  const store = new Map(Object.entries(stored))
  const clock = mock.clock(on)
  mock.env(on, { HOME: '/home/me' })
  on('session.root', () => ({ value: '/work/shop' }))
  on('session.id', () => ({ value: state.sessionId }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.messages', () => ({ value: [] }))
  on('fs.exists', () => ({ value: false }))
  on('fs.list', () => ({ value: [] }))
  on('fs.stat', () => {
    throw new Error('ENOENT')
  })
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)
    return { value: undefined }
  })
  on('store.keys', () => ({ value: [...store.keys()] }))
  on('ui.log', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('ui.panes', () => ({ value: [] }))
  on('audio.play', () => ({ value: undefined }))
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('tool.register', (_, e) => ({ value: { tool: e.name } }))
  on('prompt.submit', (_, e) => {
    if (state.isSubmitFailing) throw new Error('refused')
    submitted.push({ text: e.text, wait: e.wait })
    return { text: e.text }
  })
  on('process.run', (_, e) => {
    const isNotify = e.argv[0] === NOTIFY
    if (isNotify) notices.push(JSON.parse(e.argv[1] ?? '{}') as Record<string, unknown>)
    const stdout = isNotify ? '' : String(e.argv[2]).includes('HIDIdleTime') ? state.presence : 'main\n'
    return {
      value: { exitCode: isNotify ? state.notifyExit : 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
    }
  })
  const answer = (tool: string, args: Record<string, unknown>) => {
    if (tool === 'publish_version') return '{"slug":"page-1","version":"v1","url":"https://claude.ai/artifact/page-1"}'
    if (tool === 'db_list') {
      const rows = [...docs].filter(([path]) => path.startsWith(`${String(args.collection)}/`))
      const lines = rows.map(([path, doc]) => JSON.stringify({ data: doc.data, id: path.split('/')[1], version: doc.version }))
      return `{"count":${rows.length}}<tag>\n${lines.join('\n')}\n</tag>`
    }
    if (tool === 'db_get') {
      const doc = docs.get(String(args.path))
      return JSON.stringify(doc ? { exists: true, version: doc.version } : { exists: false })
    }
    if (tool === 'db_write') {
      const ops = args.ops as Op[]
      if (ops.some(op => docs.get(op.path)?.version !== op.ifVersion)) throw new Error('conflict')
      for (const op of ops) {
        if (op.op === 'delete') docs.delete(op.path)
        else docs.set(op.path, { version: (op.ifVersion ?? 0) + 1, data: op.data ?? {} })
      }
    }
    return '{}'
  }
  on('mcp.call', (_, e) => {
    calls.push(e.tool)
    if (state.pageFailure !== '' || state.failTool === e.tool) throw new Error(state.pageFailure || 'boom')
    return {
      value: { content: [{ type: 'text', text: answer(e.tool, (e.args ?? {}) as Record<string, unknown>) }], isError: false },
    }
  })
  const reply = (id: string, status: string, text: string) => {
    const doc = docs.get(`items/${id}`)
    if (!doc) throw new Error(`${id} is not on the page`)
    docs.set(`items/${id}`, { version: doc.version + 1, data: { ...doc.data, status, reply: text } })
  }
  const items = () => [...docs.keys()].filter(path => path.startsWith('items/')).map(path => path.slice(6))
  return { state, docs, calls, notices, submitted, store, clock, reply, items }
}

const start = { cwd: '/work/shop', surface: 'terminal', isInteractive: true } as const
const ask = (question: string, task = 'Google login') => ({ tool: OPEN, task, question, options: [{ label: 'Yes' }] }) as never
const both = { options: { sessionPage: true, notifyCommand: '~/notify', sound: 'off' } }

describe('the session page', () => {
  test('nothing leaves the machine with the options off', async ($, on) => {
    const w = world(on)
    w.state.presence = 'locked\n'
    await $.session.start(start)
    await $.tool.call(ask('one?'))
    await w.clock.advance(120_000)
    expect(w.calls).toEqual([])
    expect(w.notices).toEqual([])
  })

  test('several questions share one page', both, async ($, on) => {
    const w = world(on)
    await $.session.start(start)
    await Promise.all(Array.from({ length: 20 }, (_, i) => $.tool.call(ask(`q${i}?`))))
    await w.clock.advance(20_000)
    expect(w.calls.filter(tool => tool === 'publish_version')).toHaveLength(1)
    expect(w.items()).toHaveLength(20)
    expect(w.docs.get('meta/session')?.data).toEqual({ folder: 'shop', task: 'Google login' })
  })

  test('a page left half made is finished, not made again', both, async ($, on) => {
    const w = world(on)
    w.state.failTool = 'declare_capabilities'
    await $.session.start(start)
    await $.tool.call(ask('one?'))
    await w.clock.advance(5_000)
    w.state.failTool = ''
    await w.clock.advance(60_000)
    expect(w.calls.filter(tool => tool === 'publish_version')).toHaveLength(1)
    expect(w.items()).toEqual(['Q1'])
  })

  test('an answer on the page reaches the running turn once and leaves both sides', both, async ($, on) => {
    const w = world(on)
    await $.session.start(start)
    await $.tool.call(ask('one?'))
    await w.clock.advance(5_000)
    w.reply('Q1', 'answered', 'A) Yes')
    await w.clock.advance(15_000)
    expect(w.submitted).toHaveLength(1)
    expect(w.submitted[0]?.text).toMatch(/^\[Q1 · asked .*\] A\) Yes$/)
    expect(w.items()).toEqual([])
    expect(w.store.get('open:session-1')).toEqual([])
  })

  test('an answer that cannot be delivered goes back to the page with its text', both, async ($, on) => {
    const w = world(on)
    await $.session.start(start)
    await $.tool.call(ask('one?'))
    await w.clock.advance(5_000)
    w.state.isSubmitFailing = true
    w.reply('Q1', 'answered', 'my answer')
    await w.clock.advance(15_000)
    expect(w.submitted).toEqual([])
    expect(w.docs.get('items/Q1')?.data).toMatchObject({ status: 'open', reply: 'my answer' })
  })

  test('a question answered on the computer leaves the page', both, async ($, on) => {
    const w = world(on)
    await $.session.start(start)
    await $.tool.call(ask('one?'))
    await $.tool.call(ask('two?'))
    await w.clock.advance(5_000)
    await $.prompt.submit({ text: '[Q1] yes', origin: { kind: 'composer' }, wait: false } as never)
    await w.clock.advance(5_000)
    expect(w.items()).toEqual(['Q2'])
  })

  test('an action is marked done from the page', both, async ($, on) => {
    const w = world(on)
    await $.session.start(start)
    await $.tool.call({ tool: ACTION_OPEN, task: 'Google login', action: 'Merge it' } as never)
    await w.clock.advance(5_000)
    w.reply('A1', 'done', 'merged')
    await w.clock.advance(5_000)
    expect(w.submitted.map(one => one.text)).toEqual(['[A1 · done] merged'])
  })

  test('a resumed session keeps its page', both, async ($, on) => {
    const page = { slug: 'page-1', version: 'v1', url: 'https://claude.ai/artifact/page-1', isReady: true }
    const w = world(on, { 'page:session-1': page })
    await $.session.start(start)
    await $.tool.call(ask('one?'))
    await w.clock.advance(5_000)
    expect(w.calls).not.toContain('publish_version')
    expect(w.items()).toEqual(['Q1'])
  })

  test('a page that fails leaves the question pending and is tried again', both, async ($, on) => {
    const w = world(on)
    w.state.pageFailure = 'offline'
    await $.session.start(start)
    await $.tool.call(ask('one?'))
    await w.clock.advance(60_000)
    expect(w.store.get('open:session-1')).toHaveLength(1)
    w.state.pageFailure = ''
    await w.clock.advance(60_000)
    expect(w.items()).toEqual(['Q1'])
  })
})

describe('the notice', () => {
  test('a burst sends one notice with the folder, the task and the link', both, async ($, on) => {
    const w = world(on)
    w.state.presence = 'idle 300\n'
    await $.session.start(start)
    await $.tool.call(ask('one?'))
    await w.clock.advance(5_000)
    await $.tool.call(ask('two?', 'CU-86c1abcd2 Google login'))
    await $.tool.call(ask('three?'))
    await w.clock.advance(120_000)
    expect(w.notices).toEqual([
      {
        folder: 'shop',
        task: 'Google login',
        questions: 3,
        actions: 0,
        isWaiting: false,
        url: 'https://claude.ai/artifact/page-1',
      },
    ])
  })

  test('nobody is told while the human is there, and they are once they leave', both, async ($, on) => {
    const w = world(on)
    await $.session.start(start)
    await $.tool.call(ask('one?'))
    await w.clock.advance(120_000)
    expect(w.notices).toEqual([])
    w.state.presence = 'locked\nidle 1\n'
    await w.clock.advance(60_000)
    expect(w.notices).toHaveLength(1)
  })

  test('a question answered before the notice sends none', both, async ($, on) => {
    const w = world(on)
    w.state.presence = 'idle 300\n'
    await $.session.start(start)
    await $.tool.call(ask('one?'))
    await w.clock.advance(5_000)
    await $.prompt.submit({ text: '[Q1] yes', origin: { kind: 'composer' }, wait: false } as never)
    await w.clock.advance(60_000)
    expect(w.notices).toEqual([])
  })

  test('a later question sends a second notice that counts only itself', both, async ($, on) => {
    const w = world(on)
    w.state.presence = 'idle 300\n'
    await $.session.start(start)
    await $.tool.call(ask('one?'))
    await w.clock.advance(30_000)
    await $.tool.call(ask('two?'))
    await w.clock.advance(30_000)
    expect(w.notices.map(one => one.questions)).toEqual([1, 1])
  })

  test('a notice that fails is tried again a minute later', both, async ($, on) => {
    const w = world(on)
    w.state.presence = 'idle 300\n'
    w.state.notifyExit = 1
    await $.session.start(start)
    await $.tool.call(ask('one?'))
    await w.clock.advance(30_000)
    expect(w.notices).toHaveLength(1)
    w.state.notifyExit = 0
    await w.clock.advance(120_000)
    expect(w.notices).toHaveLength(2)
  })

  test('a page that cannot be made holds the notice for a minute, then it goes without a link', both, async ($, on) => {
    const w = world(on)
    w.state.presence = 'idle 300\n'
    w.state.pageFailure = 'offline'
    await $.session.start(start)
    await $.tool.call(ask('one?'))
    await w.clock.advance(30_000)
    expect(w.notices).toEqual([])
    await w.clock.advance(60_000)
    expect(w.notices.map(one => one.url)).toEqual([''])
  })

  test('a question that stops the agent sends one notice', both, async ($, on) => {
    const w = world(on)
    w.state.presence = 'idle 300\n'
    let release = () => {}
    const held = new Promise<void>(resolve => {
      release = resolve
    })
    on('tool.call', { tool: 'AskUserQuestion' }, async () => {
      await held
      return { result: 'ok' } as never
    })
    await $.session.start(start)
    const asked = $.tool.call({ tool: 'AskUserQuestion', questions: [] } as never)
    await w.clock.advance(120_000)
    expect(w.notices).toEqual([{ folder: 'shop', task: '', questions: 0, actions: 0, isWaiting: true, url: '' }])
    release()
    await asked
  })
})
