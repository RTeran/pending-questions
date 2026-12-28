# pending-questions

When an agent works for a long time, it asks you questions in the middle of a lot of text, and the
questions get lost. This Claude Code mod keeps what the agent needs from you in a side pane, the
**Agent inbox**, until you deal with it. The inbox has three sections:

- **Questions**: questions and decisions the agent asked you.
- **Tasks**: the agent's task list, read from a file in the project.
- **Actions**: things only you can do outside the chat, such as merging a pull request.

A row at the top of the pane shows each section that holds something, for example
`❓ Questions (2)  📋 Tasks 3/5  🛠 Actions (1)`. The open section is marked with `▸`. When something
changes, the pane jumps to that section; only while you are reading a question or an action does
it stay put and mark the changed section `(new)` until you open it. A section with nothing in it
is not shown. When nothing is pending, the pane says so.

## Questions

- The agent registers each question with the `question_open` tool: the question, the context you
  need to answer it, the options and the one it recommends.
- Only secondary questions and decisions go to the pane: ones the agent can keep working without.
  A question or decision it cannot go on without still goes through `AskUserQuestion`, which stops
  the session until you answer.
- The list shows the open questions with the date and time each was asked, how long ago, and a
  separator for each day when the session runs over several days.
- Open a question to see its context, pick an option (it stays marked) or write your own answer,
  and send it. The answer reaches the agent as `[Q3 · asked 2026-11-11 10:42] your answer`.
- **Send** sends it as a new turn once the agent is idle. **Send now (to chat)** puts it in the
  prompt box, so pressing Enter delivers it into the agent's running turn.
- **Cancel question** drops a question you won't answer. The agent receives `[Q3 · cancelled]`
  and goes on without it.
- An answer typed in the chat that starts with `[Q3` closes the question too, and `[Q3 · cancelled]`
  cancels it.
- `question_close` removes a question that no longer matters.

## Actions

An action is something the agent needs you to do outside the chat: merge a pull request, test
something by hand, provide a credential.

- The agent registers it with the `action_open` tool: what to do, the context, and a link if there
  is one. Actions are numbered on their own: `A1`, `A2`…
- Open an action to see its details and press **Done** when you have done it. The agent receives
  `[A2 · done]`.
- **Cancel action** drops an action you won't do. The agent receives `[A2 · cancelled]`.
- The optional **Comment** field adds a note for the agent to either one:
  `[A2 · done] merged, but CI was red`.
- A message typed in the chat that starts with `[A2` marks the action done too, and
  `[A2 · cancelled]` cancels it.
- `action_close` removes an action that was done elsewhere or no longer matters.

## Tasks

The Tasks section has two tabs of its own: **List** and **Flow**, open by default. While the pane asks
for the path of the tasks file, Tasks opens on that question instead.

### Flow

- Flow draws the steps of `/team-v2`, a multi-agent workflow, and puts each open task in the step it
  is in. Yellow boxes are the ones that wait for you. Done tasks show as a count.
- A task blocked during its analysis sits in **You answer once**: it asks all its questions together
  before any code. A task blocked later sits in **Blocked**, for a choice that is hard to undo or
  because it used up its review rounds.
- **4. Implementation** says how the first delivery proves its tests: `impl-1` breaks on purpose only
  the conditions behind an acceptance criterion, and runs extra random data once, only in code that
  can lose data.
- Press a task to see its title and, when the task has one, a link to ClickUp. Press it again, or
  `×`, to close it.
- The tasks come from `.agents/tasks/<id>/task.json` in the project root. Those of the folders under
  it show only in a session opened in that folder. The title is the first `# ` heading of the
  `spec.md` beside it, and the link is the `clickup` field of `task.json`. Tasks that are only in the
  tasks file do not show here.
- The files are read when you open the tab and every 5 seconds while it is shown.
- The drawing needs 68 columns. In a narrower pane the steps stack in one column and the arrows
  become notes such as `fails: back to 4`.
- The drawing is in `hooks/flow.ts`. When `/team-v2` changes, change it there too.

### List

**Edit** opens only the tasks file, in a new Visual Studio Code window. The pane picks up what you
save. If VS Code was closed with an unsaved workspace, it restores that workspace first and opens the
file in it.

The list shows the file where the agent keeps its task list. The file has no required
format. Two kinds of file are understood:

- A checklist: Markdown checkboxes (`- [ ]` and `- [x]`) under any headings.
- A file with no checkboxes where each task is a heading with a `status:` line under it, like the
  `TASKS.md` that a ClickUp sync writes. A heading that starts with an id such as `T-12` is that
  task even if its title changes:

  ```markdown
  ## T-12 Fix the login
  - status: in_progress
  - branch: fix-login-12
  ```

- The file is, in this order:
  1. the path you picked in the pane for this project,
  2. the plugin's `tasksFile` option,
  3. `TASKS.md` at the project root.

  A relative path is relative to the project root, and a leading `~` is your home directory.
- If the file does not exist and you have not picked a path for the project, the pane asks you
  once per session where it is. **Use this path** saves your answer for the project and closes the
  question; later sessions do not ask again, and the Tasks tab shows the path until the file
  exists. **Change path** asks again. **Not this session** hides the question until the next
  session. The pane keeps watching the path, so the tasks appear when the file is created.
- The pane checks the file every 5 seconds and right after the agent writes or edits it.
- A change notifies you only when it is a checkbox that changed state, a new checkbox, a new
  heading or a `status:` line that changed (shown as `T-12 status: in_progress → done`, or as
  `3 status changes` when three or more change at once), and only
  once the file has kept that content for two checks. Any other edit, such as a `branch:` or
  `depends_on:` line, refreshes the pane silently. A missing, unreadable or larger than 4 MiB file
  never counts as a change.
- The Tasks button and the status line count checkboxes done out of all checkboxes; in a file with
  no checkboxes, they count tasks whose status is `done` out of all tasks with a status.
- A line sent beside your prompt names the file. When the file is missing or has checkboxes,
  it says: "If you are the main session, not a subagent or a teammate, keep your task list in
  `<path>`, using `- [ ]` / `- [x]` checkboxes." When the file has content but no checkboxes, it
  says: "…your task list is in `<path>`; keep its current format."

  The line goes with your first prompt of the session, and again when it changes, after a
  `/clear` or a `/resume`, and when the conversation the plugin reads gets shorter. Whether that
  read gets shorter after a `/compact` is not confirmed yet. It does not touch the system
  prompt, so an organization's policy plugin that skips other plugins' system prompt hooks does
  not block it.

## Tabs

- The pane always shows three tabs: Questions, Actions and Tasks, each with its count. An empty tab
  says so. A tab you open stays open even when empty; when the last item of the shown tab goes
  away on its own, the pane moves to the first tab that still has something.
- The tabs stay at the top of the pane while you scroll its content, with a thin line under them.
  In a pane too short for that, they scroll with the content. In the terminal, a row under the
  content counts the rows above and below.
- In the terminal you can drag the scrollbar as in a browser, or click its track to move the thumb
  there. Other surfaces show the scrollbar without dragging.

## Notifications

- A new question, a new action or a notable task change plays a sound and opens the pane on that
  section. If you are reading a question or an action at that moment, the pane stays where it is
  and the section's button shows `(new)`; a task change then makes no sound. A new question is the
  exception while you are only reading an action: the pane goes to Questions.
- A task change does not take the pane out of Questions while a question is pending: Tasks shows
  `(new)`, without a sound.
- While there is unsent text in the chat box, in an action's comment or in the tasks file path,
  nothing new opens the pane or changes its tab. The section shows `(new)`; questions and actions
  still play their sound. Within 5 seconds of you sending or clearing the text, the pane opens on
  what was waiting: questions first, then actions, then tasks.
- Each section has its own pause between sounds: 1 second for questions and actions, 1 minute for
  tasks.
- The plugin's `sound` option picks the sound, on macOS:
  - `alert` (the default) plays the macOS alert sound you chose in System Settings > Sound. It
    ignores each terminal's own bell mute.
  - `ding` plays a short built-in tone.
  - `off` plays nothing.

  A sound that fails to play is written to the debug log.
- One status line sums up the three sections, for example
  `❓ 2 questions · 🛠 1 action · 📋 3/5 tasks · /questions`.

The pane's texts are in English. The agent writes questions, actions and their context in the
language you use.

## On your phone

Two options, both off until you turn them on, let you deal with the inbox away from the computer. The
mod does all of it: the agent has nothing to remember.

### Session page

With `sessionPage` on, each session keeps one private claude.ai page with its open questions and
actions.

- The mod makes the page with the first question or action and keeps the same one through a `/clear`
  or a `/resume`. Its link is under the lists in the pane.
- You can answer, mark as done or cancel there. What you deal with on one side leaves the other within
  a few seconds, or up to 20 seconds when nothing has changed for a while.
- An answer from the page enters the agent's running turn, after the tool it is using.
- The session must be open for an answer to arrive. If it is closed, the answer waits on the page
  until you resume it.
- Only you can read or write the page. The text of an item is stored in your claude.ai account until
  you deal with it. The empty page stays there; delete it from claude.ai when you no longer want it.
- It needs the `claude-artifacts` MCP server that Claude Code connects when you are signed in to
  claude.ai. If the page fails, the pane says so and the items stay there.

### Notices

`notifyCommand` is a program of yours that the mod runs when something new waits for you and you are
away. The program decides where the notice goes: Telegram, an e-mail, anything.

- You are away when the screen is locked or after 2 minutes without touching the keyboard or the
  mouse. If you leave with something still pending that you were not told about, the notice goes out
  then. Where that cannot be read (it uses the macOS `ioreg`), you always count as away.
- Items that arrive together send one notice: the mod waits until 15 seconds pass without a new one,
  1 minute at most.
- A question that stops the agent (`AskUserQuestion`) sends a notice too, without a link, because it
  is answered in the session.
- A program that ends with an exit code other than 0 is tried again a minute later, and the pane shows
  the error.

The program gets one argument, a JSON object:

```json
{
  "folder": "shop",
  "task": "Google login",
  "questions": 3,
  "actions": 0,
  "isWaiting": false,
  "url": "https://claude.ai/artifact/…"
}
```

`task` is the short name the agent gives to what it is working on, and `isWaiting` says that the agent
is stopped until you answer. `task` and `url` can be empty.

To set the options from a shell, then restart the session:

```
echo '{"sessionPage":"true","notifyCommand":"~/bin/my-notice.sh"}' |
  claude plugin configure pending-questions@rteran-pending-questions --values-stdin
```

## Numbering, /clear and /resume

- Open questions and actions belong to a conversation and are saved, so they survive a reload of
  the plugin.
- After a `/clear`, the open questions and actions stay in the pane and the numbering goes on
  (Q14, Q15…).
- After a `/resume`, the current conversation's questions and actions do not follow you: the pane
  shows the ones saved for the resumed conversation, with its own numbering.

## Agent teams and subagents

Only the main session, or the lead of an agent team, registers questions and actions:

- A teammate that runs in a terminal pane of its own (a `claude --agent-id …` process) does not get
  the tools at all.
- A subagent or an in-process teammate that calls `question_open` or `action_open` is refused and
  told to pass the question or action to the agent that started it.

## Install

At the prompt of a terminal session:

```
/plugin install pending-questions --marketplace RTeran/pending-questions
```

Answer `y` to add the marketplace, then pick a scope.

From a shell:

```
claude plugin install pending-questions --marketplace RTeran/pending-questions
```

In the desktop app, where `/plugin` does not run: click + next to the prompt box, then Plugins, Add
marketplace with `RTeran/pending-questions`, then Add plugin.

## Notes

- The pane opens by itself only when the terminal is at least 144 columns wide; `/questions` opens
  it at any width.
- When the content does not fit in the pane, a scrollbar on its right edge shows where you are.
- Mouse clicks inside tmux need `set -g mouse on`; otherwise use `ctrl+x tab` to enter the pane, the
  arrows and Enter.

## Development

```
claude plugin validate .
claude plugin test .
```
