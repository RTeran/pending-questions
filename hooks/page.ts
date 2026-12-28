export const PAGE_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agent inbox</title>
<meta name="claude:search" content="Inbox of one Claude Code session: the questions and actions the agent has pending for a person. Opening one shows its context and options, with a field to answer, mark it done or cancel it.">
<style>
:root{color-scheme:light dark;--bg:light-dark(#fff,#0c0c0c);--ink:light-dark(#0c0c0c,#f5f5f5);--soft:light-dark(#5c5c5c,#a8a8a8);--line:light-dark(#dcdcdc,#303030);--mint:#b8f5d0}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.5 system-ui,sans-serif;overflow-x:clip;overflow-wrap:anywhere}
header{background:var(--mint);color:#0c0c0c;padding:24px 16px}
header>*{max-width:680px;margin:0 auto}
h1{font-size:34px;line-height:1.05}
header p{margin-top:8px}
main{max-width:680px;margin:auto;padding:8px 16px 48px}
button,textarea{font:inherit;color:inherit}
button{min-height:48px;cursor:pointer}
button:disabled{opacity:.5}
:focus-visible{outline:3px solid light-dark(#0a7a3f,#b8f5d0);outline-offset:2px}
.row,.opt{display:block;width:100%;text-align:start;background:none}
.row{border:0;border-bottom:1px solid var(--line);padding:14px 0}
.row small{display:block;color:var(--soft);font-size:14px}
.opt,textarea{border:1px solid var(--line);border-radius:10px;padding:12px 14px;margin:0 0 10px}
.opt[aria-pressed=true]{background:var(--mint);color:#0c0c0c;border-color:var(--mint);font-weight:600}
textarea{width:100%;background:none}
.send,.cancel{width:100%;border:0;border-radius:10px;margin-top:4px}
.send{background:var(--ink);color:var(--bg);font-weight:600}
.cancel,.back{background:none}
.back{border:0;padding:0 12px 0 0}
h2{font-size:23px;line-height:1.25;margin:6px 0 10px}
.context{white-space:pre-wrap}
a{color:inherit}
#msg{color:var(--soft)}
#msg:empty{display:none}
</style>
</head>
<body>
<header><h1 id="count">…</h1><p id="where"></p></header>
<main><p id="msg" role="status"></p><div id="view"></div></main>
<script>
{
const WORDS = {
  en: { none: 'Nothing pending', one: '1 pending', many: ' pending', all: '← All', send: 'Send', done: 'Done', cancel: 'Cancel this', recommended: 'recommended', write: 'Write your answer', orWrite: 'Or write your answer', comment: 'Comment (optional)', empty: 'Pick an option or write an answer.', sent: 'Sent: ', failed: 'Could not send it. Try again.', gone: 'It was already dealt with.', slow: 'The data is taking long to arrive.', off: 'No connection', signIn: 'Open this page with your Claude account.', lost: 'The connection was lost. Open the page again.', question: 'Question', action: 'Action' },
  es: { none: 'Nada pendiente', one: '1 pendiente', many: ' pendientes', all: '← Todas', send: 'Enviar', done: 'Hecho', cancel: 'Cancelar', recommended: 'recomendada', write: 'Escribe tu respuesta', orWrite: 'O escribe tu respuesta', comment: 'Comentario (opcional)', empty: 'Elige una opción o escribe una respuesta.', sent: 'Enviada: ', failed: 'No se pudo enviar. Inténtalo otra vez.', gone: 'Ya estaba resuelta.', slow: 'Los datos tardan en llegar.', off: 'Sin conexión', signIn: 'Abre esta página con tu cuenta de Claude.', lost: 'Se perdió la conexión. Vuelve a abrir la página.', question: 'Pregunta', action: 'Acción' },
}
const lang = navigator.language.startsWith('es') ? 'es' : 'en'
const t = WORDS[lang]
document.documentElement.lang = lang
const $ = id => document.getElementById(id)
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n }
const say = text => { $('msg').textContent = text }
const drafts = {}
let items = []
let open = null
let db = null
let drawn = ''
let isBusy = false

const send = async (item, status) => {
  if (isBusy) return
  const reply = (drafts[item.id] ?? item.reply ?? '').trim()
  if (status === 'answered' && !reply) return say(t.empty)
  isBusy = true
  document.querySelectorAll('.send,.cancel').forEach(b => { b.disabled = true })
  try {
    await db.doc('items/' + item.id).update({ status, reply })
    delete drafts[item.id]
    if (open === item.id) open = null
    say(t.sent + item.id)
  } catch {
    say(t.failed)
    document.querySelectorAll('.send,.cancel').forEach(b => { b.disabled = false })
  }
  isBusy = false
  draw()
}

const linked = text => String(text ?? '').split(/(https:\\/\\/[^\\s<>"')]+)/).map((part, i) =>
  i % 2 ? el('a', { href: part, textContent: part, target: '_blank', rel: 'noopener' }) : part)

const detail = item => {
  const isQuestion = item.kind === 'question'
  const options = item.options ?? []
  const label = isQuestion ? (options.length ? t.orWrite : t.write) : t.comment
  const field = el('textarea', { id: 'reply', rows: 3, value: drafts[item.id] ?? item.reply ?? '', placeholder: label })
  field.setAttribute('aria-label', label)
  const textOf = o => o.key + ') ' + o.label
  const buttons = options.map(o => {
    const b = el('button', { className: 'opt', textContent: textOf(o) + (o.key === item.recommended ? ' (' + t.recommended + ')' : '') })
    b.onclick = () => { drafts[item.id] = field.value = textOf(o); mark() }
    return b
  })
  const mark = () => buttons.forEach((b, i) => b.setAttribute('aria-pressed', field.value === textOf(options[i])))
  mark()
  field.oninput = () => { drafts[item.id] = field.value; mark() }
  return el('section', {},
    el('button', { className: 'back', textContent: t.all, onclick: () => { open = null; say(''); draw() } }),
    el('h2', {}, item.id + ' · ', ...linked(item.text)),
    el('p', { className: 'context' }, ...linked(item.context)), el('p', {}, ...linked(item.url)), ...buttons, field,
    el('button', { className: 'send', textContent: isQuestion ? t.send : t.done, onclick: () => send(item, isQuestion ? 'answered' : 'done') }),
    el('button', { className: 'cancel', textContent: t.cancel, onclick: () => send(item, 'cancelled') }))
}

const list = pending => el('div', {}, ...pending.map(item =>
  el('button', { className: 'row', onclick: () => { open = item.id; say(''); draw(); scrollTo(0, 0) } },
    el('small', { textContent: item.id + ' · ' + t[item.kind] + ' · ' + new Date(item.askedAt).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' }) }),
    item.text)))

function draw() {
  const pending = items.filter(i => i.status === 'open').sort((a, b) => String(a.askedAt).localeCompare(String(b.askedAt)) || a.n - b.n)
  $('count').textContent = pending.length === 0 ? t.none : pending.length === 1 ? t.one : pending.length + t.many
  const item = pending.find(i => i.id === open)
  if (open && !item && !isBusy) { open = null; say(t.gone) }
  const key = item ? 'one:' + JSON.stringify(item) : 'all:' + JSON.stringify(pending)
  if (key === drawn) return
  drawn = key
  $('view').replaceChildren(item ? detail(item) : list(pending))
}

const fail = (title, text) => { $('count').textContent = title; say(text) }

const start = async () => {
  db = window.claude ? await claude.use('db') : null
  if (!db) return fail(t.off, t.signIn)
  const slow = setTimeout(() => say(t.slow), 10000)
  db.doc('meta/session').onSnapshot(snap => {
    const { folder, task } = snap.data() ?? {}
    $('where').textContent = [folder, task].filter(Boolean).join(' · ')
  }, () => {})
  db.collection('items').onSnapshot(snap => {
    if (!snap.metadata.fromCache) { clearTimeout(slow); if ($('msg').textContent === t.slow) say('') }
    items = snap.docs.map(d => ({ ...d.data(), id: d.id }))
    draw()
  }, () => { clearTimeout(slow); fail(t.off, t.lost) })
}
start()
}
</script>
</body>
</html>
`
