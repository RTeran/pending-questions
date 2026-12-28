import { describe, expect, test } from 'claude-code/testing'

import { batchesOf, folderOf, isAwayFrom, itemsOf, planOf, rowsOfList, taskNameOf } from '../hooks/remote'
import type { Row } from '../hooks/remote'
import type { Question } from '../types'

const question = (n: number, extra: Partial<Question> = {}): Question => ({
  n,
  question: `Question ${n}?`,
  context: '',
  options: [{ key: 'A', label: 'Yes' }],
  askedAt: '2026-12-28T10:00:00.000Z',
  ...extra,
})

const row = (id: string, data: Row['data'], version = 1): Row => ({ id, version, data })

describe('the plan of one sync with the page', () => {
  test('a new question is written to the page', () => {
    const { sets, deletes, replies } = planOf([], itemsOf([question(1)], []))
    expect(sets.map(op => op.path)).toEqual(['items/Q1'])
    expect(deletes).toEqual([])
    expect(replies).toEqual([])
  })

  test('a question answered on the Mac leaves the page', () => {
    const { deletes } = planOf([row('Q1', { status: 'open' }, 3)], itemsOf([], []))
    expect(deletes).toEqual([{ op: 'delete', path: 'items/Q1', ifVersion: 3 }])
  })

  test('a question being sent from the Mac leaves the page', () => {
    const { deletes, sets } = planOf([row('Q1', { status: 'open' })], itemsOf([question(1, { queuedAt: 'now' })], []))
    expect(deletes).toHaveLength(1)
    expect(sets).toEqual([])
  })

  test('an answer on the page is a reply, and its row goes away', () => {
    const { replies, deletes } = planOf([row('Q1', { status: 'answered', reply: ' A) Yes ' })], itemsOf([question(1)], []))
    expect(replies).toEqual([{ kind: 'question', n: 1, outcome: 'answered', text: 'A) Yes' }])
    expect(deletes).toHaveLength(1)
  })

  test('an answer to a question already dealt with is not a reply', () => {
    expect(planOf([row('Q1', { status: 'answered', reply: 'late' })], itemsOf([], [])).replies).toEqual([])
  })

  test('an empty answer or an unknown status puts the item back', () => {
    const rows = [row('Q1', { status: 'answered', reply: ' ' }, 2), row('Q2', { status: 'done' }, 4)]
    const { replies, sets } = planOf(rows, itemsOf([question(1), question(2)], []))
    expect(replies).toEqual([])
    expect(sets.map(op => op.ifVersion)).toEqual([2, 4])
  })

  test('an action is done or cancelled from the page', () => {
    const action = { n: 1, action: 'Merge', context: '', askedAt: '2026-12-28T10:00:00.000Z' }
    expect(planOf([row('A1', { status: 'done', reply: 'merged' })], itemsOf([], [action])).replies).toEqual([
      { kind: 'action', n: 1, outcome: 'done', text: 'merged' },
    ])
  })

  test('writes go in calls of 50 at most', () => {
    const { sets } = planOf([], itemsOf(Array.from({ length: 60 }, (_, i) => question(i + 1)), []))
    expect(batchesOf(sets).map(batch => batch.length)).toEqual([50, 10])
  })
})

test('the documents are read out of the text the connector wraps them in', () => {
  const text = '{"notice":"x","count":1}<untrusted-document-1>\n{"data":{"n":1},"id":"Q1","version":2}\n</untrusted-document-1>IMPORTANT'
  expect(rowsOfList(text)).toEqual([{ data: { n: 1 }, id: 'Q1', version: 2 }])
})

test('the task name has no ticket id and is not a branch name', () => {
  expect(taskNameOf('Login con Google')).toBe('Login con Google')
  expect(taskNameOf('CU-86c1abcd2 Login con Google')).toBe('Login con Google')
  expect(taskNameOf('Login con Google (#86c1abcd2)')).toBe('Login con Google')
  expect(taskNameOf('86c1abcd2')).toBe('')
  expect(taskNameOf('T-12: Fix the login')).toBe('Fix the login')
  expect(taskNameOf('feature-google-login')).toBe('feature google login')
  expect(taskNameOf('Migrar a oauth2')).toBe('Migrar a oauth2')
  expect(taskNameOf(undefined)).toBe('')
})

test('the folder is the last part of the path', () => {
  expect(folderOf('/Users/me/mono-genially/')).toBe('mono-genially')
})

test('the human is away with the screen locked, after two idle minutes or with no reading', () => {
  expect(isAwayFrom('idle 5\n')).toBe(false)
  expect(isAwayFrom('idle 119\n')).toBe(false)
  expect(isAwayFrom('idle 120\n')).toBe(true)
  expect(isAwayFrom('locked\nidle 1\n')).toBe(true)
  expect(isAwayFrom('')).toBe(true)
})
