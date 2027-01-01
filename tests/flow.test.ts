import { describe, expect, test } from 'claude-code/testing'

import { flowRowsOf, parseTask, titleOf, wrapText } from '../hooks/flow'
import { widthOf } from '../hooks/register'
import type { FlowTask } from '../types'

const task = (id: string, node: FlowTask['node'], extra: Partial<FlowTask> = {}): FlowTask => ({ key: id, id, title: id, node, ...extra })
const json = (fields: Record<string, unknown>) => JSON.stringify({ schema: 1, id: 'login', phase: 'impl', ...fields })
const nodeOf = (fields: Record<string, unknown>) => parseTask(json(fields), 'k')?.node
const draw = (tasks: readonly FlowTask[], columns = 68, openKey = '') => flowRowsOf(tasks, columns, openKey, widthOf)
const textOf = (rows: ReturnType<typeof draw>) => rows.map(row => row.map(segment => segment.text).join(''))
const rowWith = (lines: readonly string[], text: string) => lines.findIndex(line => line.includes(text))

const EVERY_NODE = ['analysis', 'ask', 'design', 'approve', 'impl', 'gate', 'lite', 'full', 'blocked'] as const
const BUSY = EVERY_NODE.flatMap(node => [1, 2, 3].map(n => task(`${node}-task-${n}`, node)))

describe('reading a task', () => {
  test('each phase has its place', () => {
    expect(nodeOf({ phase: 'analysis' })).toBe('analysis')
    expect(nodeOf({ phase: 'review' })).toBe('full')
    expect(nodeOf({ phase: 'qa', size: 'lite' })).toBe('lite')
    expect(nodeOf({ phase: 'blocked' })).toBe('blocked')
    expect(nodeOf({ phase: 'dropped' })).toBeUndefined()
    expect(nodeOf({ phase: 'later' })).toBeUndefined()
  })

  test('a task blocked in the analysis waits at the questions, and any other at Blocked', () => {
    expect(nodeOf({ phase: 'blocked', blocked: { from: 'analysis' } })).toBe('ask')
    expect(nodeOf({ phase: 'blocked', blocked: { from: 'review' } })).toBe('blocked')
    expect(nodeOf({ phase: 'blocked', blocked: null })).toBe('blocked')
  })

  test('a design waits for the human only while its last version is not approved', () => {
    const design = (version: string | null, approved_version: string | null) => nodeOf({ phase: 'design', design: { version, approved_version } })
    expect(design(null, null)).toBe('design')
    expect(design('v2', 'v1')).toBe('approve')
    expect(design('v2', 'v2')).toBe('design')
  })

  test('only a ClickUp link is kept', () => {
    const urlOf = (clickup: unknown) => parseTask(json({ clickup }), 'k')?.url
    expect(urlOf('https://app.clickup.com/t/86abc')).toBe('https://app.clickup.com/t/86abc')
    expect(urlOf('https://evil.com/t/86abc')).toBeUndefined()
    expect(urlOf(null)).toBeUndefined()
  })

  test('a broken file is no task', () => {
    for (const text of ['', '{', '[]', 'null', '{"phase":"impl"}']) expect(parseTask(text, 'k')).toBeUndefined()
  })

  test('the title is the first heading of the spec, without the id', () => {
    expect(titleOf('INTAKE: LISTA\n# login: Fix the login\n\n# Other', 'login')).toBe('Fix the login')
    expect(titleOf('# Fix the login', 'login')).toBe('Fix the login')
    expect(titleOf('no heading', 'login')).toBe('login')
  })

  test('a title wraps by words and splits a word that does not fit', () => {
    expect(wrapText('one two three', 7, widthOf)).toEqual(['one two', 'three'])
    expect(wrapText('abcdefghij', 4, widthOf)).toEqual(['abcd', 'efgh', 'ij'])
  })
})

describe('drawing the flow', () => {
  test('no row is wider than the pane', () => {
    for (const columns of [20, 30, 44, 60, 67, 68, 120]) {
      for (const tasks of [[], BUSY]) {
        for (const line of textOf(draw(tasks, columns, 'full-task-2'))) expect(widthOf(line) <= Math.min(columns, 68)).toBe(true)
      }
    }
  })

  test('no label is cut at the usual widths', () => {
    for (const columns of [44, 68]) expect(textOf(draw([], columns)).join('\n')).not.toContain('…')
  })

  test('every open task is pressable once, at both widths', () => {
    for (const columns of [60, 68]) {
      const keys = draw(BUSY, columns).flat().flatMap(({ press }) => (press?.kind === 'task' ? [press.key] : []))
      expect(keys.sort()).toEqual(BUSY.map(({ key }) => key).sort())
    }
  })

  test('every step of the flow is drawn at both widths', () => {
    for (const columns of [60, 68]) {
      const text = textOf(draw([], columns)).join('\n')
      for (const step of ['/team-v2', '1. Analysis', 'You answer once', '2. Lite or full?', '3. Design', 'You approve', '4. Impl', 'proves tests per criterion', 'random data if delicate', '5. Quality gate', '6. Review', 'from round 2: who approved can sit out', 'full reads the whole branch, lite the fixes', 'one small extra round, once', 'Lite, up to 2', 'Full, up to 3', 'Blocked', '7. Done', 'Publish the PR?', 'review the decisions first']) {
        expect(text).toContain(step)
      }
    }
  })

  test('a task sits inside its step', () => {
    const lines = textOf(draw([task('a-task', 'gate'), task('b-task', 'done')]))
    expect(rowWith(lines, 'a-task') > rowWith(lines, '5. Quality gate')).toBe(true)
    expect(rowWith(lines, 'a-task') < rowWith(lines, '6. Review')).toBe(true)
    expect(rowWith(lines, 'b-task')).toBe(-1)
    expect(lines.join('\n')).toContain('1 task ')
  })

  test('a long list of waiting tasks never reaches the approval box', () => {
    const waiting = Array.from({ length: 12 }, (_, n) => task(`ask-${n}`, 'ask'))
    const lines = textOf(draw([...waiting, task('canvas', 'approve')]))
    expect(rowWith(lines, 'ask-11') < rowWith(lines, 'You approve')).toBe(true)
    for (const { id } of waiting) expect(rowWith(lines, id) > 0).toBe(true)
  })

  test('the card shows the title, and a link only when there is one', () => {
    const linked = task('a', 'impl', { title: 'Fix the login', url: 'https://app.clickup.com/t/1' })
    const open = draw([linked], 68, 'a')
    expect(textOf(open).join('\n')).toContain('Fix the login')
    expect(open.flat().find(({ press }) => press?.kind === 'link')?.press).toEqual({ kind: 'link', url: 'https://app.clickup.com/t/1' })
    expect(open.flat().filter(({ press }) => press?.kind === 'close')).toHaveLength(1)
    const bare = draw([task('a', 'impl', { title: 'Fix the login' })], 68, 'a')
    expect(bare.flat().some(({ press }) => press?.kind === 'link')).toBe(false)
    expect(textOf(draw([linked])).join('\n')).not.toContain('Fix the login')
  })
})
