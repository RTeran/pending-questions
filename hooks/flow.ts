import type { FlowTask } from '../types'

type FlowNode = FlowTask['node']

export type FlowStyle = 'plain' | 'bold' | 'dim' | 'you' | 'youBold' | 'chip' | 'chipOpen' | 'youChip' | 'card' | 'cardBold' | 'link'

export type FlowPress = { kind: 'task'; key: string } | { kind: 'close' } | { kind: 'link'; url: string }

export type FlowSegment = { text: string; style: FlowStyle; press?: FlowPress }

type Cell = { char: string; style: FlowStyle; press?: FlowPress }

type Line = { text: string; style?: 'bold' | 'dim' }

type Border = 'thin' | 'heavy' | 'dashed'

type BoxSpec = {
  x: number
  y: number
  width: number
  lines: readonly Line[]
  chips?: readonly FlowTask[]
  chipsAfter?: number
  minHeight?: number
  isYou?: boolean
  border?: Border
  align?: 'left' | 'center'
}

export const WIDE_COLUMNS = 68
const CARD_COLUMNS = 42

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const nodeOf = (task: Record<string, unknown>): FlowNode | undefined => {
  const design = isRecord(task.design) ? task.design : undefined
  switch (task.phase) {
    case 'blocked':
      return isRecord(task.blocked) && task.blocked.from === 'analysis' ? 'ask' : 'blocked'
    case 'analysis':
    case 'impl':
    case 'gate':
    case 'done':
      return task.phase
    case 'design':
      return design && typeof design.version === 'string' && design.version !== design.approved_version ? 'approve' : 'design'
    case 'review':
    case 'qa':
      return task.size === 'lite' ? 'lite' : 'full'
    default:
      return undefined
  }
}

const clean = (text: string) => text.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim()

const CLICKUP_URL = /^https:\/\/app\.clickup\.com\/[A-Za-z0-9/_-]+$/

export const parseTask = (text: string, key: string): FlowTask | undefined => {
  let task: unknown
  try {
    task = JSON.parse(text)
  } catch {
    return undefined
  }
  if (!isRecord(task) || typeof task.id !== 'string' || clean(task.id) === '') return undefined
  const node = nodeOf(task)
  if (!node) return undefined
  const id = clean(task.id)
  const url = typeof task.clickup === 'string' && CLICKUP_URL.test(task.clickup) ? task.clickup : undefined
  return { key, id, title: id, node, ...(url ? { url } : {}) }
}

export const titleOf = (spec: string, id: string) => {
  const heading = clean(/^#\s+(.+)$/m.exec(spec)?.[1] ?? '')
  const isPrefixed = heading.toLowerCase().startsWith(`${id.toLowerCase()}:`)
  return (isPrefixed ? heading.slice(id.length + 1).trim() : heading) || id
}

export const wrapText = (text: string, columns: number, widthOf: (text: string) => number) => {
  const rows: string[] = []
  let row = ''
  for (const word of text.split(/\s+/)) {
    if (row !== '' && widthOf(`${row} ${word}`) <= columns) {
      row = `${row} ${word}`
      continue
    }
    if (row !== '') rows.push(row)
    row = ''
    for (const char of word) {
      if (widthOf(row + char) > columns) {
        rows.push(row)
        row = ''
      }
      row += char
    }
  }
  if (row !== '') rows.push(row)
  return rows
}

const GLYPHS: Record<Border, readonly [string, string, string, string, string, string]> = {
  thin: ['┌', '┐', '└', '┘', '─', '│'],
  heavy: ['┏', '┓', '┗', '┛', '━', '┃'],
  dashed: ['┌', '┐', '└', '┘', '┄', '┆'],
}

const clip = (text: string, columns: number) => ([...text].length <= columns ? text : `${[...text].slice(0, Math.max(0, columns - 1)).join('')}…`)

const heightOf = ({ lines, chips = [], minHeight = 0 }: Pick<BoxSpec, 'lines' | 'chips' | 'minHeight'>) =>
  Math.max(minHeight, lines.length + chips.length + 2)

class Canvas {
  readonly rows: Cell[][] = []
  readonly anchors = new Map<string, { x: number; y: number }>()

  constructor(
    readonly columns: number,
    readonly openKey: string,
    readonly widthOf: (text: string) => number,
  ) {}

  put(x: number, y: number, text: string, style: FlowStyle = 'plain', press?: FlowPress) {
    while (this.rows.length <= y) this.rows.push(Array.from({ length: this.columns }, () => ({ char: ' ', style: 'plain' as const })))
    let column = x
    for (const char of text) {
      const width = this.widthOf(char)
      if (column < 0 || column + width > this.columns) return
      const cell = { style, ...(press ? { press } : {}) }
      this.rows[y]![column] = { char, ...cell }
      if (width === 2) this.rows[y]![column + 1] = { char: '', ...cell }
      column += width
    }
  }

  box(spec: BoxSpec) {
    const { x, y, width, lines, chips = [], chipsAfter = lines.length, isYou = false, border = 'thin', align = 'center' } = spec
    const height = heightOf(spec)
    const inner = width - 2
    const at = (row: number, text: string, style: FlowStyle, press?: FlowPress) => {
      const shown = clip(text, align === 'left' ? inner - 1 : inner)
      const left = align === 'left' ? 1 : Math.floor((inner - [...shown].length) / 2)
      this.put(x + 1 + left, row, shown, style, press)
      return x + 1 + left
    }
    if (isYou) {
      for (let row = y; row < y + height; row++) this.put(x, row, ' '.repeat(width), 'you')
    } else {
      const [topLeft, topRight, bottomLeft, bottomRight, across, down] = GLYPHS[border]
      this.put(x, y, `${topLeft}${across.repeat(inner)}${topRight}`)
      for (let row = y + 1; row < y + height - 1; row++) {
        this.put(x, row, down)
        this.put(x + width - 1, row, down)
      }
      this.put(x, y + height - 1, `${bottomLeft}${across.repeat(inner)}${bottomRight}`)
    }
    let row = y + 1
    const drawChips = () => {
      for (const task of chips) {
        const style = task.key === this.openKey ? 'chipOpen' : isYou ? 'youChip' : 'chip'
        const left = at(row, `● ${task.id}`, style, { kind: 'task', key: task.key })
        this.anchors.set(task.key, { x: left, y: row })
        row += 1
      }
    }
    lines.forEach(({ text, style }, index) => {
      if (index === chipsAfter) drawChips()
      at(row, text, isYou ? (style === 'bold' ? 'youBold' : 'you') : (style ?? 'plain'))
      row += 1
    })
    if (chipsAfter >= lines.length) drawChips()
    return y + height
  }

  across(y: number, from: number, to: number) {
    this.put(from, y, '─'.repeat(to - from + 1))
  }

  down(x: number, from: number, to: number) {
    for (let y = from; y <= to; y++) this.put(x, y, '│')
  }

  card(task: FlowTask) {
    const anchor = this.anchors.get(task.key)
    if (!anchor) return
    const width = Math.min(CARD_COLUMNS, this.columns)
    const x = Math.max(0, Math.min(anchor.x, this.columns - width))
    const title = wrapText(task.title, width - 6, this.widthOf)
    const url = task.url
    const height = title.length + (url ? 2 : 0) + 2
    const y = anchor.y + 1
    this.put(x, y, `╭${'─'.repeat(width - 2)}╮`, 'card')
    for (let row = y + 1; row < y + height - 1; row++) this.put(x, row, `│${' '.repeat(width - 2)}│`, 'card')
    this.put(x, y + height - 1, `╰${'─'.repeat(width - 2)}╯`, 'card')
    title.forEach((text, index) => this.put(x + 2, y + 1 + index, text, 'cardBold'))
    this.put(x + width - 3, y + 1, '×', 'card', { kind: 'close' })
    if (url) this.put(x + 2, y + 2 + title.length, 'Open in ClickUp', 'link', { kind: 'link', url })
  }

  segments(): FlowSegment[][] {
    const seen = new Set<string>()
    return this.rows.map(row => {
      const segments: FlowSegment[] = []
      for (const { char, style, press } of row) {
        const last = segments.at(-1)
        if (last && last.style === style && last.press === press) last.text += char
        else segments.push({ text: char, style, ...(press ? { press } : {}) })
      }
      while (segments.at(-1)?.style === 'plain' && segments.at(-1)?.text.trim() === '') segments.pop()
      return segments.map(({ press, ...segment }) => {
        const isRepeated = press?.kind === 'task' && seen.has(press.key)
        if (press?.kind === 'task') seen.add(press.key)
        return press && !isRepeated ? { ...segment, press } : segment
      })
    })
  }
}

const bold = (text: string): Line => ({ text, style: 'bold' })
const dim = (text: string): Line => ({ text, style: 'dim' })
const plain = (text: string): Line => ({ text })

const START = [bold('You type /team-v2 + tasks'), plain('or a ClickUp link')]
const ANALYSIS = [bold('1. Analysis'), dim('writes spec.md')]
const ASK = [bold('You answer once'), plain('every open question')]
const SIZE = [bold('2. Lite or full?'), dim('the lead picks, per task')]
const DESIGN = [bold('3. Design'), dim('only if a screen changes')]
const APPROVE = [bold('You approve or not'), plain('the design canvas')]
const IMPL = [bold('4. Implementation'), dim('impl-1 codes, with tests'), dim('proves tests per criterion'), dim('random data if delicate')]
const GATE = [bold('5. Quality gate'), dim('lint and tests')]
const BLOCKED = [bold('Blocked'), plain('waits for you:'), plain('hard to undo, or cap')]
const LITE = [bold('Lite, up to 2 rounds'), dim('reviewer'), dim('code-review'), dim('dependent types'), dim('QA, if the change shows')]
const FULL = [
  bold('Full, up to 3 rounds'),
  dim('reviewer, code-review ×2'),
  dim('silent errors, test quality'),
  dim('security, if it applies'),
  dim('dependent types'),
  dim('QA, if the change shows'),
]
const ROUND = [
  bold('6. Review and QA round, by size'),
  dim('from round 2: who approved can sit out,'),
  dim('full reads the whole branch, lite the fixes'),
  dim('and only a serious problem opens another'),
  dim('at the cap, one small extra round, once'),
]
const PUBLISH = [bold('Publish the PR?'), plain('review the decisions first'), plain('nothing ships without you')]

type Groups = (node: FlowNode) => readonly FlowTask[]

const doneLines = (count: number) => [bold('7. Done'), dim(`${count} ${count === 1 ? 'task' : 'tasks'}`)]

const drawWide = (canvas: Canvas, tasksIn: Groups) => {
  const spine = { x: 12, width: 28 }
  const side = { x: 46, width: 22, isYou: true }
  const middle = 25
  const sideMiddle = 56
  const arrow = (from: number, to = from) => {
    canvas.down(middle, from, to)
    canvas.put(middle, to, '▼')
    return to + 1
  }

  let y = arrow(canvas.box({ ...spine, y: 0, lines: START, isYou: true }))
  const analysisY = y
  const analysisEnd = canvas.box({ ...spine, y, lines: ANALYSIS, chips: tasksIn('analysis') })
  const askEnd = canvas.box({ ...side, y, lines: ASK, chips: tasksIn('ask') })
  const thereAndBack = (row: number) => {
    canvas.across(row, 40, 44)
    canvas.put(45, row, '▶')
    canvas.across(row + 1, 41, 45)
    canvas.put(40, row + 1, '◀')
  }
  thereAndBack(analysisY + 1)
  // The approval box sits below in the same column, so a long list of waiting tasks pushes the steps down.
  const sizeY = arrow(analysisEnd, Math.max(analysisEnd, askEnd - heightOf({ lines: SIZE }) - 1))
  y = sizeY
  y = arrow(canvas.box({ ...spine, y, lines: SIZE, border: 'heavy' }))
  const designY = y
  const designEnd = canvas.box({ ...spine, y, lines: DESIGN, chips: tasksIn('design'), border: 'dashed' })
  const approveEnd = canvas.box({ ...side, y: designY, lines: APPROVE, chips: tasksIn('approve') })
  thereAndBack(designY + 1)

  const implY = Math.max(designEnd + 1, approveEnd + 1)
  arrow(designEnd, implY - 1)
  const implEnd = canvas.box({ ...spine, y: implY, lines: IMPL, chips: tasksIn('impl'), minHeight: 5 })

  canvas.down(sideMiddle, approveEnd, implY)
  canvas.put(sideMiddle, implY + 1, '┘')
  canvas.across(implY + 1, 41, sideMiddle - 1)
  canvas.put(40, implY + 1, '◀')
  canvas.put(47, implY - 1, 'approved', 'dim')

  canvas.across(sizeY + 1, 10, 11)
  canvas.put(9, sizeY + 1, '┌')
  canvas.down(9, sizeY + 2, implY)
  canvas.put(9, implY + 1, '└─▶')
  canvas.put(6, designY + 1, 'no', 'dim')
  canvas.put(2, designY + 2, 'design', 'dim')

  const gateY = arrow(implEnd)
  const gateEnd = canvas.box({ ...spine, y: gateY, lines: GATE, chips: tasksIn('gate') })
  canvas.put(9, implY + 3, '┌─▶')
  canvas.down(9, implY + 4, gateY)
  canvas.put(9, gateY + 1, '└──')
  canvas.put(3, gateY - 1, 'fails', 'dim')

  const blockedEnd = canvas.box({ ...side, y: gateY, lines: BLOCKED, chips: tasksIn('blocked') })
  canvas.down(sideMiddle, implY + 4, gateY - 1)
  canvas.put(sideMiddle, implY + 3, '┐')
  canvas.across(implY + 3, 41, sideMiddle - 1)
  canvas.put(40, implY + 3, '◀')
  canvas.put(45, gateY - 1, 'you answer', 'dim')

  const roundY = Math.max(gateEnd + 3, blockedEnd + 2)
  arrow(gateEnd, roundY - 1)
  canvas.down(sideMiddle, blockedEnd, roundY - 1)
  canvas.put(sideMiddle, blockedEnd, '▲')
  canvas.put(58, roundY - 1, 'cap hit', 'dim')
  canvas.put(1, implY + 2, '┌')
  canvas.across(implY + 2, 2, 10)
  canvas.put(11, implY + 2, '▶')
  canvas.down(1, implY + 3, roundY - 1)
  canvas.put(3, roundY - 3, 'changes', 'dim')
  canvas.put(3, roundY - 2, 'requested', 'dim')

  const laneY = roundY + ROUND.length + 1
  const lite = { x: 2, y: laneY, width: 31, lines: LITE, chips: tasksIn('lite') }
  const full = { x: 35, y: laneY, width: 31, lines: FULL, chips: tasksIn('full') }
  const laneHeight = Math.max(heightOf(lite), heightOf(full))
  const roundEnd = canvas.box({
    x: 0,
    y: roundY,
    width: WIDE_COLUMNS,
    lines: ROUND,
    minHeight: laneHeight + ROUND.length + 2,
  })
  for (const lane of [lite, full]) canvas.box({ ...lane, minHeight: laneHeight, chipsAfter: 1, border: 'heavy', align: 'left' })

  y = arrow(roundEnd)
  y = arrow(canvas.box({ ...spine, y, lines: doneLines(tasksIn('done').length) }))
  canvas.box({ ...spine, y, lines: PUBLISH, isYou: true })
}

const drawNarrow = (canvas: Canvas, tasksIn: Groups) => {
  const width = Math.min(canvas.columns, 44)
  const middle = Math.floor(width / 2)
  let y = 0
  const step = (spec: Omit<BoxSpec, 'x' | 'y' | 'width'>, notes: readonly string[] = [], isLast = false) => {
    y = canvas.box({ x: 0, y, width, ...spec })
    for (const note of notes) canvas.put(1, y++, clip(note, width - 1), 'dim')
    if (!isLast) canvas.put(middle, y++, '▼')
  }
  step({ lines: START, isYou: true })
  step({ lines: ANALYSIS, chips: tasksIn('analysis') })
  step({ lines: ASK, chips: tasksIn('ask'), isYou: true }, ['no questions: skip to 2'])
  step({ lines: SIZE, border: 'heavy' }, ['no design: skip to 4'])
  step({ lines: DESIGN, chips: tasksIn('design'), border: 'dashed' })
  step({ lines: APPROVE, chips: tasksIn('approve'), isYou: true }, ['not approved: back to 3'])
  step({ lines: IMPL, chips: tasksIn('impl') })
  step({ lines: GATE, chips: tasksIn('gate') }, ['fails: back to 4'])
  for (const { text, style } of ROUND) canvas.put(0, y++, clip(text, width), style)
  y = canvas.box({ x: 0, y, width, lines: LITE, chips: tasksIn('lite'), chipsAfter: 1, border: 'heavy', align: 'left' })
  step({ lines: FULL, chips: tasksIn('full'), chipsAfter: 1, border: 'heavy', align: 'left' }, [
    'changes requested: back to 4',
    'cap hit: blocked, until you answer',
  ])
  step({ lines: doneLines(tasksIn('done').length) })
  step({ lines: PUBLISH, isYou: true }, [], true)
  y += 1
  canvas.box({ x: 0, y, width, lines: BLOCKED, chips: tasksIn('blocked'), isYou: true })
}

export const flowRowsOf = (
  tasks: readonly FlowTask[],
  columns: number,
  openKey: string,
  widthOf: (text: string) => number,
): FlowSegment[][] => {
  const isWide = columns >= WIDE_COLUMNS
  const canvas = new Canvas(isWide ? WIDE_COLUMNS : Math.max(columns, 12), openKey, widthOf)
  const tasksIn: Groups = node => tasks.filter(task => task.node === node)
  if (isWide) drawWide(canvas, tasksIn)
  else drawNarrow(canvas, tasksIn)
  const open = tasks.find(task => task.key === openKey)
  if (open) canvas.card(open)
  return canvas.segments()
}
