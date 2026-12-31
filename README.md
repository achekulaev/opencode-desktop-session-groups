# OpenCode Desktop Session Groups

[![npm version](https://img.shields.io/npm/v/opencode-desktop-session-groups.svg?style=flat-square)](https://www.npmjs.com/package/opencode-desktop-session-groups)
[![license](https://img.shields.io/npm/l/opencode-desktop-session-groups.svg?style=flat-square)](LICENSE)

A plugin for [OpenCode](https://opencode.ai) Desktop 2.6.1 or newer that adds a **Session groups** section to the left
sidebar. It keeps your sessions in groups and subgroups, such as `Work/Client`, shows which ones are running or
finished while you were away, and opens any of them in one click.

OpenCode's own session list sorts sessions by project. This section lets you sort them by what they're for, across
projects, and keep finished work out of that list without losing it.

<p align="center">
  <img src="https://raw.githubusercontent.com/achekulaev/opencode-desktop-session-groups/main/docs/screenshot.png" width="446" alt="The Session groups section in OpenCode Desktop's sidebar, with the Unread group on top, a pinned group under it, and sessions and their subagents in groups" />
</p>

---

## What you get

- **Groups and subgroups.** Make as many as you like, nest them with `/`, and collapse the ones you're not working
  on. Drag a session onto a group by its `⠿` handle to move it.
- **Groups in the order you want.** **Sort groups by** in the section's ⋮ menu lists groups by **Name (A–Z)**, the
  default, or **Name (Z–A)**, or by activity. **Recent activity** puts the groups where something is running, waiting
  for your answer or working in the background on top, then the one whose sessions did something last, so the groups
  you use most stay near the top as you work. **Oldest activity** turns that around. Subgroups are sorted the same way
  in each group, groups with no sessions come last, and sessions inside a group keep their own order. Or pick
  **Manual (new on top)** or **Manual (new at bottom)**, and drag groups by their `⠿` handle into the order you want.
- **Pinned groups on top.** **Pin group** in a group's `⋯` menu keeps it at the top of the list, under the Unread
  group, whatever the sort, with a pin on its folder. Pinned groups are sorted among themselves, and a pinned subgroup
  goes first in its own group.
- **Status at a glance.** A spinner marks running sessions, and a dot marks sessions that finished since you last
  opened them, as in OpenCode's session list, with their titles bold. A session waiting for your answer to a question
  or a permission prompt shows a question mark instead, with its title bold like an unread one. A session whose agent is done but whose
  background work, such as a shell command, still runs shows its dot pulsing, with its title sweeping as a running
  one's does. A collapsed group sums up what's inside it, subgroups included: a question mark or spinner takes its
  count's place while something in it waits or runs, and its count turns the unread colour while something in it is
  unread.
- **What needs you comes first.** Inside each group, sessions waiting for your answer and unread ones are listed
  first, then running ones and ones with background work, then the rest, each newest first. The time on each row is
  when the session last did something: a run started or finished. It's dark and bold for the first 5 minutes, dark
  until 15 and a little lighter for the rest of the day, so what you just worked on is easy to spot. It fades once it
  shows a date, a week on. The title takes the time's colour, though it stays dark while it's open, running, unread or
  waiting for your answer.
- **An Unread group on top.** Turn on **Show Unread** in the section's ⋮ menu, and an Unread group sits above your
  groups with every session that's waiting for your answer, running, working in the background or unread, while there
  are any. A session you've read stays there a few minutes after you leave it, with a wheel counting down. They stay in
  their own groups too, and **Jump to group** in a session's menu there takes you to it.
- **Subagents on demand.** A session that started subagents, or whose background work still runs, gets a chevron on
  hover. Click it to list its background work, such as shell commands, then its subagents, under the session. They stay
  hidden until you do, and the subagent you're reading always shows.
- **A folder for each group.** Give a group a default folder, and its new sessions start there.
- **Context for each group.** Write what every session in a group should know, and the model gets it with every
  message in the group's sessions.
- **Archive without losing track.** An archived session keeps its group. It leaves OpenCode's session list and your
  active groups, and waits in the **Archive view**, in the same group tree with its subgroups. Press the archive button
  to open it, and **Back to sessions** to return. When a project is done, archive its whole group, and the group leaves
  the active list with its sessions.
- **Search everything.** Search every session, archived ones included, by title, project folder or group name. In the
  Archive view, the search looks through archived sessions and groups alone. Subagents whose titles match show under
  their session too.
- **The agent can organize too.** The plugin gives the agent tools to list groups, move sessions and start new
  sessions in a group. They work from the terminal as well.
- **Every server you connect.** When the app is connected to more than one server, such as a machine over SSH, each
  gets its own part of the list with its own groups. With just one, the list shows no server names.
- **It remembers.** Collapsed and pinned groups, the order groups are sorted in, the order you dragged them into,
  whether the Archive view is open, whether the Unread group shows and its grace period, your unread marks and the
  height you drag the list to are kept across app restarts. Which sessions show their subagents is forgotten when the
  app restarts.

## Requirements

- OpenCode Desktop 2.6.1 or newer. It's built against the 2.6.1 plugin SDK and tested on Desktop 2.6.1. For older
  versions of Desktop, use version 0.7 of this plugin, which shows a **Sessions** tab in the side panel instead.
- The section shows in the left sidebar of a window wide enough for one, with the sidebar's tabs on the side or in the
  inbox layout. With tabs on top there's no sidebar, and so no section.
- The section shows only in OpenCode Desktop. The terminal has no sidebar, but the [agent tools](#agent-tools) work
  there too.

OpenCode's Desktop plugin API is still experimental, so a later OpenCode release may need an update of this plugin.

## Install

```sh
opencode plugin add opencode-desktop-session-groups@latest
```

This adds the plugin to your global `~/.config/opencode/opencode.json(c)`, which is where OpenCode Desktop reads its
plugins. You can also add it there yourself:

```jsonc
{
  "plugins": ["opencode-desktop-session-groups@latest"],
}
```

Then restart OpenCode Desktop. It asks whether to enable the plugin; once you do, the **Session groups** section shows
in the left sidebar. If it isn't there, check **Settings › Extensions › Plugins**, which lists the plugin and can reload
it.

### Updates

With `@latest`, the plugin updates itself: OpenCode checks for a new version when it starts and once a day, installs it
and reloads the plugin. OpenCode Desktop may then ask you to enable the plugin again.

The section also looks for a new version every few hours. When one is out, a blue dot shows on its **⋮** button, and
**Update Session groups** at the top of its menu installs it. Opening the menu takes the dot away until the next
version. Once the update is in, **What's new** shows the changes. For another server, the item is in that server's ⋯
menu.

To update it from the terminal, or to remove it:

```sh
opencode plugin update opencode-desktop-session-groups@latest
opencode plugin remove opencode-desktop-session-groups@latest
```

These commands take the plugin's name as it's written in your `opencode.json(c)`. If you installed it without
`@latest`, it stays on the version it installed until you run `opencode plugin update opencode-desktop-session-groups`.
To have it update itself instead, add it again with `@latest`:

```sh
opencode plugin remove opencode-desktop-session-groups
opencode plugin add opencode-desktop-session-groups@latest
```

Each session's group is saved on the session itself, so removing and reinstalling the plugin keeps it.

### On other servers

The section also lists the sessions of every other server OpenCode Desktop connects to, such as a machine over SSH. To
keep groups, default folders and context there, and to give the agent its tools in those sessions, install the plugin
on that server too. Run this on that machine:

```sh
opencode plugin add opencode-desktop-session-groups@latest
```

The app loads the section only from its own server, so this adds no second section. Without the plugin on a server,
the section still lists that server's sessions in their groups, but it can't create groups or sessions there.

## Use

- **Find the section:** it's in the left sidebar. Drag the line under its list to set how tall it is. The line stays
  there: collapsing a group leaves empty space above it, and expanding one takes up that space first, then pushes the
  line down, as far as 600 points, so it stays in the window. Collapse the group again, and the line comes back up to
  where you left it. Longer than that, or dragged shorter than its rows, the list scrolls. **Search session groups**
  in the command palette puts the keyboard in its search field.
- **Create a group:** use the group button at the top of the section. Type `Work/Client` to make a subgroup. You can
  give the group a default folder. A group without one uses its parent group's, and then your home folder.
- **Give a group context:** write it in the **Context** field of the New group or Edit group dialog. The model gets it
  with every message in the group's sessions and their subagents, as instructions the chat doesn't show. Subgroups
  get their parent groups' context first, then their own. Edits apply from the next message, also in existing
  sessions, and a session moved into or out of a group gains or loses its context the same way. **Cmd+Enter** in
  the field saves.
- **New session:** pick **New session** in a group's `⋯` menu, or in Ungrouped's. It starts in the group's default
  folder, with the model of the session you're in, or of the session you used last. Ungrouped sessions start in
  your home folder.
- **Pin a group:** **Pin group** in a group's `⋯` menu lists it before the groups next to it, and **Unpin group** puts
  it back. A pinned group keeps its pin when you rename or archive it. Pins are kept in the app, for each server, so
  another computer connected to the same server has its own.
- **Order groups by hand:** pick **Manual (new on top)** or **Manual (new at bottom)** in **Sort groups by**. The
  groups keep the order they were in, and a `⠿` handle shows beside a group's `⋯` button on hover. Drag a group by it
  onto another group's top or bottom edge to put it above or below, or onto the middle of the row to take its place.
  A group moves only within its own list: top-level groups among themselves, subgroups inside their group. Pinned
  groups stay first and are ordered among themselves. Pinning a group puts it last of the pinned ones, and unpinning
  it puts it first of the others. New groups come at the top of their list, under the pinned ones, or at the bottom,
  as the item you picked says. Pick another sort and the order you made is kept for when you come back to Manual. The
  order is kept in the app, for each server. There's no handle while you search, or in the Archive view.
- **Group a session:** drag it onto a group by the `⠿` handle that shows beside its `⋯` button on hover, pick
  **Move to group…** in its `⋯` menu, click the group button in the session's header, or type `/group Work/Client` in
  the prompt. To take it out of its group, drag it onto Ungrouped, or pick **No group** in **Move to group…**.
- **Archive:** **Archive** in a session's `⋯` menu takes it out of OpenCode's session list and your active groups, and
  keeps it in the Archive view, in its group. A running session stops, with its subagents and its background work,
  such as shell commands. That goes for any way of archiving while the app is open: **Cmd+Shift+S**, OpenCode's own
  session list and the `session_groups_archive` tool too. While a session runs, waits for your answer or has
  background work running, its menu says **Archive…** and asks you first, with **Stop and archive**. The archive button at the top of the section opens the Archive view:
  archived sessions and groups in their groups and subgroups, with only the groups that hold something archived, and
  its own collapsed groups. **Back to sessions**, or the archive button again, returns to the active list. An archived
  session's menu also has **Delete…**, which deletes it with its messages and subagent sessions for good, after you
  confirm. Sending a message in an archived session brings it back from the archive. A session archived before it
  ever ran stays there, such as one `opencode run --archived` starts.
- **Delete a new session:** a session you haven't sent anything in yet has **Delete** in its `⋯` menu instead of
  **Archive**. It deletes the session right away, with no confirmation, because there's nothing in it to lose. If
  something already runs in it, it says **Delete…** and asks first.
- **Delete any session:** hold Option (Alt) as you open a session's menu, by right-clicking it or with its `⋯` button,
  and **Delete…** shows under **Archive**. It deletes the session with its messages and subagent sessions for good,
  after you confirm. A running session stops first, with its subagents and background commands, and the confirmation
  says so, with **Stop and delete**.
- **Archive a group:** **Archive group** in a group's `⋯` menu archives the group, its subgroups and every session in
  them, and closes those sessions' tabs. It asks first when the group holds sessions that aren't archived yet, and
  names the ones still running, which stop as they're archived. The Archive view lists archived groups in their
  parent groups. **Restore group** in an archived group's menu there brings it back to the active list. Its sessions
  are still archived, so restore each one you want back from its own menu. Restoring a session in an archived group,
  sending a message in one, moving a session into one, or starting a new session there brings the group back too. A subgroup restored on its
  own brings back the groups above it, but not their other subgroups.
- **Rename:** **Rename…** in a session's `⋯` menu.
- **Unread:** **Mark as unread** in a session's menu adds the unread dot, and opening the session clears it. These
  marks belong to the plugin: OpenCode's session list, tabs and its own **Mark as unread** don't share them. **Mark as
  read** clears both kinds.
- **The Unread group:** **Show Unread** in the ⋮ menu at the top of the section puts an Unread group above each
  server's groups, and **Hide Unread**, there or in the Unread group's own `⋯` menu, takes it away. It lists sessions waiting for your answer first, then running
  ones, then ones with background work still running, then unread ones, each newest first, and hides while there are none. A session you open from it stays there,
  where it was, while you read it, so its row doesn't move from under the pointer. Once you open another session, it
  moves below the unread ones, with the other sessions you've left there, newest first. It stays for the Unread grace
  period, 5 minutes unless you pick 15 minutes, 1 minute or None under **Unread grace period**, after **Hide Unread**
  in either menu. Meanwhile its title there fades to light grey and a wheel in place of its time drains
  as the time runs out. Hover the wheel to see how long is left, and click it to take the session out at once. **Mark
  as read** in its menu takes it out at once too. Opening the session again starts its time over once you leave it
  again. A session that starts running again stays for that instead, with no wheel. With None, a session leaves as you
  leave it. The time left isn't kept when the app or the plugin reloads. Its sessions' chevrons show
  their background work there, and only the subagents still running, waiting for your answer or with background work
  running, apart from their copies in their groups, which list every subagent. The chevron shows only when there's
  something to list, so it can take a moment to appear. In place of **Move to group…**, their `⋯` menu has **Jump to
  group**, which opens the group the session is in, and the groups above it, and scrolls to the session there. They
  have no drag handle there: drag a session from its group. The Unread group doesn't show while you search, or in the
  Archive view.
- **Sync animations:** turn on **Sync animations** in the ⋮ menu, and every spinner turns in step with the others,
  every running title's sweep crosses in step, and every pulsing dot pulses in step. A spinner, sweep or pulse that
  shows later joins in within about a second. It's off by default, so each one runs from when it appeared.
- **Refresh:** **Refresh** in the ⋮ menu loads every server's sessions and groups again.
- **Edit or delete a group:** use the group's `⋯` menu to rename it, change its default folder or context, add a
  subgroup, archive it or delete it. Deleting a group moves its sessions to the parent group, or to Ungrouped. It never deletes sessions.
- **Right-click** a session or a group to open its `⋯` menu.
- **Subagents:** hover a session, and its status dot turns into a chevron if it started any subagents. The first hover asks the server, so the chevron can take a moment to appear. Click the chevron to show
  or hide them; clicking the rest of the row still opens the session. Subagents are listed under it, newest first by
  when they last did something, and
  one that started subagents of its own expands the same way. Click a subagent to open its conversation. They have no
  menu, can't be dragged, are never unread, and don't count in group counts.
- **Background work:** while a session's shell commands, scripts, or images or videos being made run in the
  background, its chevron lists them above its subagents, newest first, with how long each has run. Hover one for the
  whole command. Click one to open its session. A shell command's `⋯` menu, or a right-click, has **Stop command**. A
  row goes once its work ends, as the server keeps no list of finished work.
- **The session you're reading** is highlighted, and the list scrolls to it when you switch sessions. When it's a
  subagent of a collapsed session, it shows under that session on its own, with the subagents above it if it's nested
  deeper, until you switch to another session. If its group is collapsed, nothing shows.

### What the rows show

| Row | Shows |
| --- | --- |
| Session | A question mark while it or one of its subagents waits for your answer to a question or a permission prompt, else a spinner while one of them runs, else a dot when it's unread (red when its last run failed). The dot pulses while its background work still runs after its agent is done. On hover, a chevron in its place if it started subagents or has background work. Its title, dark and bold while unread or waiting for your answer, and dark while open and for 15 minutes after it last did something. When it last did something: `now`, `5m`, `3h`, `2d`, then a date. In the Unread group, for its grace period after you leave a session you read, its title there fades to light grey and a wheel in place of the time drains as its time there runs out. |
| Subagent | One step in from the session that started it. A question mark while it or one of its own subagents waits for your answer, else a spinner while one of them runs, else a faint dot, which pulses while its background work still runs, and a chevron on hover if it started subagents or has background work. Its title and when it last did something. |
| Background work | One step in from the session that started it, above its subagents. An icon for its kind: a shell command, a script, an image or a video. Its command or file name, sweeping, and how long it has run. On hover, a shell command's `⋯` menu button takes the time's place. |
| Group | An open or closed folder, which turns into a chevron on hover. Its name, and how many sessions it and its subgroups hold. On hover, its `⋯` menu button takes the count's place, as a session's takes the place of its time. |
| Unread | Its icon, which turns into a chevron on hover, and how many sessions it holds. No spinner or question mark takes the count's place. On hover, its `⋯` menu button does, with **Hide Unread**. |

A group's count counts the sessions it holds in the view you're in: active ones in the main list, archived ones in the
Archive view.

A group's count changes in three cases:

- **Something is running while it's collapsed:** a spinner takes the count's place while any session inside the
  group runs, subgroups included. Open the group, and its sessions show their own spinners, and the group its count.
- **Something waits for your answer:** a question mark takes the count's place, in the same way and before the
  spinner.
- **Something is unread while it's collapsed:** the count turns the unread colour. Open the group, and its sessions
  show their own dots. A session waiting for your answer counts as unread here too.

Inside a group, sessions are listed waiting for your answer and unread first, then running, then the rest, each
newest first. Groups are sorted by name.

## Commands

The command palette lists these under **Session groups**. You can give them shortcuts in **Settings › Shortcuts**.

| Command | What it does |
| --- | --- |
| Move session to group… | Picks a group for the current session, or No group. In the prompt, `/group Work/Client` does the same. |
| New session group… | Creates a group. |
| Search session groups | Puts the keyboard in the section's search field. |
| Session groups settings | Opens **Settings › Session groups**, as **Settings…** in the section's ⋮ menu does. |

## Agent tools

The plugin's server part gives the agent six tools. Because they run on the OpenCode server, they also work in the
terminal, where the section doesn't show. Ask the agent to "move this session to Work/Client" or "list my session
groups". Tools that act on a session use the current one unless they're given a `sessionID`.

| Tool | What it does |
| --- | --- |
| `session_groups_list` | Lists the groups, their default folders and the sessions in each. It can list one group only, and archived sessions and groups and ungrouped sessions too. |
| `session_groups_current` | Tells the session's group and the folder new sessions in it start in. |
| `session_groups_create` | Creates a session in a group, optionally with a first message it starts working on. It uses the calling session's model and the group's default folder, unless it's given a `directory`. |
| `session_groups_move` | Moves a session to a group, creating the group if needed. |
| `session_groups_remove` | Takes a session out of its group. |
| `session_groups_archive` | Archives a session, or restores it with `archived: false`. Restoring a session in an archived group brings the group back too. While the app is open, archiving stops what the session runs, as **Archive** does. When something still runs in the session, OpenCode asks you to allow it first; in `opencode run` and automations, where nobody can answer, the archive is refused, unless `opencode run --auto` approves it. |

The tools read and write the same data as the section, so it updates as soon as the agent changes something. A
subagent's session belongs to its parent session's group.

To keep a tool from agents, turn it off in **Settings › Session groups**, which **Settings…** at the bottom of the
section's ⋮ menu opens. It lists each server's tools under the server's name, and each server keeps its own. **All
tools**, at the top of each list, turns them all off at once, and each tool keeps its own switch for when you turn it
back on. Agents stop seeing a tool that's off from their next step on, also in a reply that's under way, in the
terminal too. The section itself can still do everything the tools do.

### Permissions

The tools that change something check a permission named after the tool first, so OpenCode's
[permission rules](https://opencode.ai/docs/permissions/) in your `opencode.json(c)` can make them ask you first, or
refuse them. OpenCode allows them when no rule names them.

| Action | Resource | Checked |
| --- | --- | --- |
| `session_groups_create` | The folder the new session runs in | Before every session it starts |
| `session_groups_move` | The group the session moves to, such as `Work/Client` | Before it moves a session |
| `session_groups_remove` | The group the session leaves | Before it takes a session out of a group |
| `session_groups_archive` | The session's ID | Before it archives or restores a session |

```jsonc
{
  "permissions": [
    // Ask before an agent starts or archives a session.
    { "action": "session_groups_create", "resource": "*", "effect": "ask" },
    { "action": "session_groups_archive", "resource": "*", "effect": "ask" },
    // Never let an agent move a session into Work or its subgroups.
    { "action": "session_groups_move", "resource": "Work", "effect": "deny" },
    { "action": "session_groups_move", "resource": "Work/*", "effect": "deny" },
  ],
}
```

- **Ask** shows OpenCode's permission prompt, saying what the tool would do. Where nobody can answer, such as
  `opencode run` and automations, the call is refused. `opencode run --auto` approves it, unless a rule denies it.
  **Allow always** saves the folder or group for later calls; archiving doesn't offer it.
- **Deny** refuses the call, and the agent gets OpenCode's error. A `deny` rule with the resource `*` hides the tool
  from agents altogether, as its switch in Settings does.
- **Archiving a session that still runs** asks even without a rule, unless a rule denies it.
- **`session_groups_list` and `session_groups_current`** only read, so they never ask. A `deny` rule with the
  resource `*` hides them too.

To keep every tool from agents, as your own config says rather than each server's Settings, deny them all. Under
`agents.<name>.permissions` instead, it keeps them from that agent only:

```jsonc
{
  "permissions": [{ "action": "session_groups_*", "resource": "*", "effect": "deny" }],
}
```

The switches in Settings are a convenience, not a lock. Anything that reaches the OpenCode server can flip them, such
as an agent's shell command using the server's password from `~/.config/opencode/service.json`. Permission rules hold
whatever the switches say: a tool turned back on still asks, or is refused, as its rules say. To keep agents from
undoing the rules themselves, keep them from editing OpenCode's config and reading its password, and ask before shell
commands, which could do both otherwise:

```jsonc
{
  "permissions": [
    { "action": "session_groups_*", "resource": "*", "effect": "deny" },
    { "action": "edit", "resource": "~/.config/opencode/*", "effect": "deny" },
    { "action": "read", "resource": "~/.config/opencode/service.json", "effect": "deny" },
    { "action": "shell", "resource": "*", "effect": "ask" },
  ],
}
```

## Where data lives

- **A session's group** is saved on the session, in its metadata under the `session-groups` key. Every client of the
  same server sees it.
- **Groups, their default folders, their context and which ones are archived** are saved by the plugin's server
  part, so the section and the agent tools share them, and the server adds the context to each model request. Each
  server keeps its own groups.
- **Which agent tools are off** is saved by the plugin's server part too, on each server.
- **Collapsed groups, whether the Archive view is open, whether the Unread group shows and its grace period, unread
  marks and the list's height** are saved in OpenCode Desktop. The agent tools don't see them. Which sessions show their subagents is kept
  in memory only.
- **Archiving** uses OpenCode's own archive, the same as **Cmd+Shift+S**. OpenCode's archive stops nothing on its
  own: the section stops an archived session's work, so that needs the app open.

While the app is connected to more than one server, the list shows each one under its name, the app's own server
first. A server that loaded its sessions stays listed while the app reconnects to it, marked **Not connected**. A
session moves only between groups on its own server. A new group goes on the server of the session you're in, or use
the ⋯ menu of a server's name.

Earlier versions called groups "folders" and kept them under the `session-folders` metadata key. The plugin still
reads that key, and moves sessions to the new key when it loads.

## Develop

Requires Node 18 or newer.

1. Clone the repository into OpenCode's global plugin folder, where it loads automatically:

   ```sh
   git clone https://github.com/achekulaev/opencode-desktop-session-groups.git \
     ~/.config/opencode/plugins/opencode-desktop-session-groups
   cd ~/.config/opencode/plugins/opencode-desktop-session-groups
   npm install
   ```

   If you installed the published package, remove it first with `opencode plugin remove`, so only one copy loads.

2. Restart OpenCode Desktop once, so its server reads the plugin's `package.json`. After you change a file in `gui/`,
   reload the plugin in **Settings › Extensions › Plugins**, and the app asks you to enable it again. There's nothing
   to build.

   ```sh
   npm run typecheck
   npm test
   ```

The section's code is in `gui/`, which OpenCode Desktop runs as is: `gui/plugin.toml` names the plugin and
`gui/init.js` starts it. It's CommonJS with JSDoc types, which `npm run typecheck` checks against the SDK. The agent
tools are in `src/index.ts`. `@opencode/plugin` is pinned to the SDK version this was built against (2.6.1).

### Demo mode

For screenshots, `npm run demo` makes the section show made-up groups and sessions instead of yours, and
`npm run build` brings yours back. Nothing you do in demo mode reaches your sessions or the section's saved state.
Pick a scene with `DEMO_SCENE=search npm run demo`, or with **Show demo scene…** in the command palette. The scenes are
in `gui/scenes.js`; [AGENTS.md](AGENTS.md) has the details.

## License

[MIT](LICENSE)
