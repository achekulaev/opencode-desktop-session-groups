import { For, Match, Show, Switch, createEffect, createMemo, createSignal, mapArray, on, onCleanup, untrack } from "solid-js"
import type { Context, IconName, PanelProps, SlotMap, UiMenuEntry } from "@opencode/plugin/gui"
import type { Actions, ServerActions } from "./actions"
import type { PanelData, SessionKey } from "./data"
import { buildTree, displayPath, nameOf, shortFolder, type GroupNode, type GroupTree, type SessionEntry } from "./groups"
import { UNGROUPED } from "./prefs"
import { MAX_DEPTH, type SubagentEntry } from "./subagents"

const DRAG_TYPE = "application/x-session-groups"
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const WEEK = 7 * DAY
/** How long typing pauses before the search asks the server for matching subagents. */
const SEARCH_DELAY_MS = 250

const basename = (path: string) => path.replace(/\/+$/, "").split("/").pop() ?? path

/** A short age, as the sidebar shows it: now, 5m, 3h, 2d, then a date. */
function age(time: number, now: number, locale: string) {
  const elapsed = Math.max(0, now - time)
  if (elapsed < MINUTE) return "now"
  if (elapsed < 60 * MINUTE) return `${Math.floor(elapsed / MINUTE)}m`
  if (elapsed < DAY) return `${Math.floor(elapsed / (60 * MINUTE))}h`
  if (elapsed < WEEK) return `${Math.floor(elapsed / DAY)}d`
  const date = new Date(time)
  const sameYear = date.getFullYear() === new Date(now).getFullYear()
  return date.toLocaleDateString(locale, sameYear ? { month: "short", day: "numeric" } : { year: "numeric", month: "short" })
}

/** Which colour an age takes: under 5 minutes, under 15, under a day, or old enough to show as a date. */
function recency(time: number, now: number) {
  const elapsed = Math.max(0, now - time)
  if (elapsed < 5 * MINUTE) return "fresh"
  if (elapsed < 15 * MINUTE) return "recent"
  if (elapsed < DAY) return "day"
  if (elapsed >= WEEK) return "old"
  return undefined
}

const flag = (on: boolean | undefined) => (on ? "" : undefined)

/** A key for a session that is unique across servers. */
const keyOf = (server: string, id: string) => `${server}\n${id}`

/** The app's own activity ring, styled by the app, as its sidebar shows a working session. */
export const Spinner = (props: { size?: number }) => (
  <span
    class="sf-working"
    data-component="activity-ring"
    data-slot="spinner-dots"
    role="img"
    aria-label="Working"
    style={{
      width: `${props.size ?? 14}px`,
      height: `${props.size ?? 14}px`,
      "--spinner-width": `${props.size ?? 14}px`,
      "--spinner-height": `${props.size ?? 14}px`,
    }}
  />
)

/** In the spinner's place while a session waits for the user to answer its question. */
export const Asking = (props: { ui: Context["ui"] }) => (
  <span class="sf-asking" role="img" aria-label="Waiting for your answer">
    <props.ui.Icon name="help" size="small" />
  </span>
)

/** Opens the row's ⋯ menu on right-click, as pressing the ⋯ button does. */
function openRowMenu(event: MouseEvent, row: HTMLElement | undefined) {
  const trigger = row?.querySelector<HTMLElement>(".sf-actions [aria-haspopup]")
  if (!trigger) return
  event.preventDefault()
  trigger.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, button: 0, pointerType: "mouse" }))
}

/** What a server section sums up while it's collapsed, as a group row does. */
interface Summary {
  readonly count: number
  readonly unread: boolean
  readonly working: boolean
  readonly asking: boolean
}

export function createPanelView(ctx: Context, data: PanelData, actions: Actions, icons: { readonly folderOpen: IconName }) {
  const ui = ctx.ui
  const { demo } = data

  /** A group's folder, open while the group is expanded; on hover it turns into the expand chevron. */
  const Toggle = (props: { open: boolean; icon?: IconName }) => (
    <span class="sf-toggle">
      <span class="sf-folder">
        <ui.Icon name={props.icon ?? (props.open ? icons.folderOpen : "folder")} />
      </span>
      <span class="sf-chevron" data-open={flag(props.open)}>
        <ui.Icon name="chevron-right" size="small" />
      </span>
    </span>
  )

  /** The end of a group's row: its count, or a question mark or spinner in its place; on hover the count comes back. */
  const RowEnd = (props: { count: number; unread: boolean; working: boolean; asking: boolean }) => (
    <Show when={props.count > 0}>
      <span class="sf-end sf-trailing" data-status={props.asking ? "asking" : props.working ? "working" : undefined}>
        <Switch>
          <Match when={props.asking}>
            <Asking ui={ui} />
          </Match>
          <Match when={props.working}>
            <Spinner />
          </Match>
        </Switch>
        <span class="sf-count" data-unread={flag(props.unread)}>
          {props.count}
        </span>
      </span>
    </Show>
  )

  return function SessionsView(props: { panel: PanelProps }) {
    const [query, setQuery] = createSignal("")
    if (demo) createEffect(() => setQuery(demo.query()))
    /** The drop target the dragged session is over: its server and group, or `UNGROUPED`. */
    const [drop, setDrop] = createSignal<string | undefined>()
    /** The session being dragged from this panel; a session can only move to a group on its own server. */
    const [dragged, setDragged] = createSignal<SessionKey | undefined>()
    const [now, setNow] = createSignal(Date.now())
    const timer = setInterval(() => setNow(Date.now()), MINUTE)
    onCleanup(() => clearInterval(timer))

    const term = createMemo(() => query().trim())
    const needle = () => term().toLowerCase()
    const searching = () => needle().length > 0
    const current = (): SessionKey | undefined =>
      demo ? demo.current() : { server: props.panel.session.server.id, id: props.panel.session.id }
    const currentKey = () => {
      const session = current()
      return session ? keyOf(session.server, session.id) : ""
    }

    // Each time the current session changes, its row scrolls into view once it shows, unless the user acts first.
    const [reveal, setReveal] = createSignal<string>()
    createEffect(on(currentKey, (key) => setReveal(key)))
    const stopReveal = () => setReveal(undefined)
    const revealRow = (key: () => string, row: () => HTMLElement | undefined) =>
      createEffect(() => {
        if (reveal() !== key()) return
        stopReveal()
        requestAnimationFrame(() => row()?.scrollIntoView({ block: "nearest" }))
      })

    const views = mapArray(actions.servers, (server) => createServerView(server))

    /** The sessions and groups of one server, and the rows that show them. */
    function createServerView(server: ServerActions) {
      const { index, subagents, settings } = server.data
      void index.ensure()
      void settings.ensure()
      subagents.ensure()

      /** The session you're reading, when it's on this server. */
      const here = () => {
        const session = current()
        return session?.server === server.id ? session.id : undefined
      }
      const rowKey = (id: string) => keyOf(server.id, id)

      /** Over a session's status slot: shows or hides its subagents, once it's known to have any. */
      const ExpandButton = (buttonProps: { id: string }) => {
        const open = () => subagents.isExpanded(buttonProps.id)
        return (
          <Show when={subagents.has(buttonProps.id)}>
            <button
              type="button"
              class="sf-expand"
              aria-label={open() ? "Hide subagents" : "Show subagents"}
              aria-expanded={open()}
              onClick={() => subagents.toggle(buttonProps.id)}
            >
              <span class="sf-chevron" data-open={flag(open())}>
                <ui.Icon name="chevron-right" size="small" />
              </span>
            </button>
          </Show>
        )
      }

      /** A session row's tree item is expanded while its subagents are, once it's known to have any. */
      const expandable = (id: string) => (subagents.has(id) ? subagents.isExpanded(id) : undefined)

      /**
       * The subagents from a root session down to the given one, top first, with that root session. Undefined for a
       * root session, and while part of the line is unknown.
       */
      const lineOf = (id: string) => {
        const line: string[] = []
        for (let entry = subagents.get(id); entry && line.length < MAX_DEPTH; entry = subagents.get(entry.parentID)) {
          line.unshift(entry.id)
          if (index.get(entry.parentID)) return { root: entry.parentID, line }
        }
        return undefined
      }

      // The current session is a subagent: find the subagents above it, to show it under its root session.
      createEffect(() => {
        const id = here()
        if (id && index.state.status === "ready" && !index.get(id)) untrack(() => void subagents.trace(id))
      })

      // Subagents aren't in the index, so a search also asks the server for matching ones.
      createEffect(() => {
        const q = term()
        if (!q) return
        const controller = new AbortController()
        const delay = setTimeout(() => void subagents.search(q, controller.signal), SEARCH_DELAY_MS)
        onCleanup(() => {
          clearTimeout(delay)
          controller.abort()
        })
      })

      /** Subagents whose titles match the search, with the subagents above them, by their root session. */
      const matches = createMemo(() => {
        const q = needle()
        const byRoot = new Map<string, string[]>()
        if (!q) return byRoot
        for (const entry of subagents.entries()) {
          if (!entry.title.toLowerCase().includes(q)) continue
          const found = lineOf(entry.id)
          if (found) byRoot.set(found.root, [...(byRoot.get(found.root) ?? []), ...found.line])
        }
        return byRoot
      })

      /** Subagents that show under a collapsed session: the line down to the current session, and to search matches. */
      const pinned = createMemo(() => {
        const id = here()
        return new Set([...((id && lineOf(id)?.line) || []), ...[...matches().values()].flat()])
      })

      /**
       * Sessions waiting for an answer and unread ones first, then running ones, then the rest. Each counts as its row
       * shows it: a running session that's also unread counts as running.
       */
      const rank = (entry: SessionEntry) =>
        server.asking(entry.id) ? 0 : server.working(entry.id) ? 1 : server.unread(entry) ? 0 : 2

      const tree = createMemo((): GroupTree => {
        const q = needle()
        const groupMatches = (path: string) => path.toLowerCase().split("/").some((name) => name.includes(q))
        // While searching, a root session also shows for its matching subagents.
        const sessions = index
          .entries()
          .filter((entry) =>
            q
              ? entry.title.toLowerCase().includes(q) ||
                basename(entry.directory).toLowerCase().includes(q) ||
                (entry.group !== undefined && groupMatches(entry.group)) ||
                matches().has(entry.id)
              : actions.showArchived() || !entry.archived,
          )
        // An archived group still shows while it holds a session that isn't archived, such as one restored in the app.
        const groups =
          q || actions.showArchived() ? server.knownGroups() : server.knownGroups().filter((path) => !server.isGroupArchived(path))
        return buildTree(groups, sessions, q ? { prune: true, keep: (path) => groupMatches(nameOf(path)), rank } : { rank })
      })

      const empty = () => tree().roots.length === 0 && tree().ungrouped.length === 0

      const expanded = (key: string) => searching() || !server.isCollapsed(key)

      /** Unread as its row shows it: a working session shows its spinner instead, and one waiting for an answer counts. */
      const shownUnread = (entry: SessionEntry) =>
        server.asking(entry.id) || (server.unread(entry) && !server.working(entry.id))
      /** Some session in the group, or in any subgroup under it, is unread. */
      const anyUnread = (node: GroupNode): boolean => node.sessions.some(shownUnread) || node.groups.some(anyUnread)
      const ownWorking = (node: GroupNode) => node.sessions.some((entry) => server.working(entry.id))
      /** Some session in the group, or in any subgroup under it, is working. */
      const anyWorking = (node: GroupNode): boolean => ownWorking(node) || node.groups.some(anyWorking)
      const ownAsking = (node: GroupNode) => node.sessions.some((entry) => server.asking(entry.id))
      /** Some session in the group, or in any subgroup under it, waits for an answer. */
      const anyAsking = (node: GroupNode): boolean => ownAsking(node) || node.groups.some(anyAsking)

      /** Everything the server's section holds, summed up as a collapsed group's row shows it. */
      const summary = createMemo((): Summary => {
        const { roots, ungrouped } = tree()
        return {
          count: roots.reduce((sum, node) => sum + node.count, 0) + ungrouped.length,
          unread: roots.some(anyUnread) || ungrouped.some(shownUnread),
          working: roots.some(anyWorking) || ungrouped.some((entry) => server.working(entry.id)),
          asking: roots.some(anyAsking) || ungrouped.some((entry) => server.asking(entry.id)),
        }
      })

      /** A group's tooltip: its path, whether it's archived, and where its new sessions start. */
      const groupHint = (path: string) => {
        const lines = [displayPath(path)]
        if (server.isGroupArchived(path)) lines.push("Archived")
        const folder = server.folderFor(path)
        if (folder) {
          const where = shortFolder(folder.directory, server.home())
          const source = folder.from === path ? "" : folder.from ? ` (from ${nameOf(folder.from)})` : " (home folder)"
          lines.push(`New sessions start in ${where}${source}`)
        }
        return lines.join("\n")
      }

      // Sessions drag onto groups, or onto Ungrouped to leave their group, on their own server only. A drag from
      // another window has no `dragged`, so its drop checks the server it carries.
      const accepts = (event: DragEvent) =>
        !!event.dataTransfer?.types.includes(DRAG_TYPE) && (dragged() === undefined || dragged()!.server === server.id)
      const dropZone = (group: string | undefined) => {
        const key = `${server.id}\u0000${group ?? UNGROUPED}`
        return {
          onDragOver(event: DragEvent) {
            if (!accepts(event)) return
            event.preventDefault()
            event.dataTransfer!.dropEffect = "move"
            if (drop() !== key) setDrop(key)
          },
          onDragLeave(event: DragEvent) {
            const next = event.relatedTarget as Node | null
            if (next && (event.currentTarget as HTMLElement).contains(next)) return
            if (drop() === key) setDrop(undefined)
          },
          onDrop(event: DragEvent) {
            if (!accepts(event)) return
            event.preventDefault()
            setDrop(undefined)
            const [from, id] = (event.dataTransfer?.getData(DRAG_TYPE) ?? "").split("\n")
            if (from === server.id && id && index.get(id)?.group !== group) void server.move(id, group)
          },
        }
      }
      const dropping = (group: string | undefined) => drop() === `${server.id}\u0000${group ?? UNGROUPED}`

      function SessionRow(rowProps: { entry: SessionEntry; depth: number }) {
        const id = () => rowProps.entry.id
        const unread = () => server.unread(rowProps.entry)
        const working = () => server.working(id())
        const asking = () => server.asking(id())
        const hint = () =>
          [rowProps.entry.title, rowProps.entry.directory, rowProps.entry.archived && "Archived", asking() && "Waiting for your answer"]
            .filter(Boolean)
            .join("\n")
        const items = (): UiMenuEntry[] => [
          unread()
            ? { label: "Mark as read", icon: "outline-eye", onSelect: () => void server.markRead(id()) }
            : { label: "Mark as unread", icon: "outline-eye-slash", onSelect: () => server.markUnread(id()) },
          { label: "Rename…", icon: "edit", onSelect: () => void server.renameSession(id()) },
          { type: "separator" },
          { label: "Move to group…", icon: "outline-square-arrow", onSelect: () => void server.moveWithPicker(id()) },
          ...(rowProps.entry.group
            ? [{ label: "Remove from group", icon: "close" as const, onSelect: () => void server.move(id(), undefined) }]
            : []),
          { type: "separator" },
          ...(rowProps.entry.archived
            ? [
                { label: "Restore from archive", icon: "outline-undo" as const, onSelect: () => void server.setArchived(id(), false) },
                { type: "separator" as const },
                { label: rowProps.entry.empty ? "Delete" : "Delete…", icon: "trash" as const, onSelect: () => void server.deleteSession(id()) },
              ]
            : rowProps.entry.empty
              ? // Nothing to keep in a session that never ran, so there's no archiving it.
                [{ label: "Delete", icon: "trash" as const, onSelect: () => void server.deleteSession(id()) }]
              : [
                  { label: "Archive", icon: "archive" as const, onSelect: () => void server.setArchived(id(), true) },
                  { label: "File away in group…", icon: "archive" as const, onSelect: () => void server.fileAway(id()) },
                ]),
        ]
        let row: HTMLDivElement | undefined
        revealRow(() => rowKey(id()), () => row)
        return (
          <div role="treeitem" aria-current={id() === here() ? "true" : undefined} aria-expanded={expandable(id())}>
            <div
              ref={row}
              class="sf-row sf-session"
              style={{ "--sf-depth": String(rowProps.depth) }}
              data-active={flag(id() === here())}
              data-archived={flag(!!rowProps.entry.archived)}
              data-unread={flag(shownUnread(rowProps.entry))}
              data-working={flag(working() && !asking())}
              onContextMenu={(event) => openRowMenu(event, row)}
              onPointerEnter={() => void subagents.probe(id())}
              onFocusIn={() => void subagents.probe(id())}
            >
              <button
                type="button"
                class="sf-main"
                title={hint()}
                draggable={true}
                onDragStart={(event) => {
                  setDragged({ server: server.id, id: id() })
                  event.dataTransfer?.setData(DRAG_TYPE, `${server.id}\n${id()}`)
                  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move"
                }}
                onDragEnd={() => {
                  setDrop(undefined)
                  setDragged(undefined)
                }}
                onClick={() => server.open(id())}
              >
                {/* Under the group's folder icon: a question mark while waiting for an answer, a spinner while working,
                    else a dot, orange when unread. */}
                <span class="sf-status">
                  <Switch
                    fallback={
                      <Show when={unread()} fallback={<span class="sf-idle" aria-hidden="true" />}>
                        <span
                          class="sf-unread"
                          data-failed={flag(rowProps.entry.failed)}
                          role="img"
                          aria-label={rowProps.entry.failed ? "Unread, failed" : "Unread"}
                        />
                      </Show>
                    }
                  >
                    <Match when={asking()}>
                      <Asking ui={ui} />
                    </Match>
                    <Match when={working()}>
                      <Spinner />
                    </Match>
                  </Switch>
                </span>
                <span class="sf-label" data-text={rowProps.entry.title}>{rowProps.entry.title}</span>
                <Show when={searching()}>
                  <span class="sf-meta sf-project">{basename(rowProps.entry.directory)}</span>
                </Show>
                <span class="sf-meta sf-trailing" data-age={recency(rowProps.entry.updated, now())}>
                  {age(rowProps.entry.updated, now(), ctx.locale.locale())}
                </span>
              </button>
              <ExpandButton id={id()} />
              <div class="sf-actions">
                <ui.Menu label="Session actions" trigger="icon" icon="outline-dots" placement="bottom-end" items={items()} />
              </div>
            </div>
            <Subagents parent={id()} depth={rowProps.depth + 1} />
          </div>
        )
      }

      /** A subagent's session: no menu, no dragging, and never unread. */
      function SubagentRow(rowProps: { entry: SubagentEntry; depth: number }) {
        const id = () => rowProps.entry.id
        const working = () => server.working(id())
        const asking = () => server.asking(id())
        let row: HTMLDivElement | undefined
        revealRow(() => rowKey(id()), () => row)
        return (
          <div role="treeitem" aria-current={id() === here() ? "true" : undefined} aria-expanded={expandable(id())}>
            <div
              ref={row}
              class="sf-row sf-session"
              style={{ "--sf-depth": String(rowProps.depth) }}
              data-active={flag(id() === here())}
              data-working={flag(working() && !asking())}
              onPointerEnter={() => void subagents.probe(id())}
              onFocusIn={() => void subagents.probe(id())}
            >
              <button
                type="button"
                class="sf-main"
                title={`${rowProps.entry.title}\n${rowProps.entry.directory}${asking() ? "\nWaiting for your answer" : ""}`}
                onClick={() => server.open(id())}
              >
                {/* A question mark while it or one of its own subagents waits for an answer, a spinner while one works,
                    else a faint dot. */}
                <span class="sf-status">
                  <Switch fallback={<span class="sf-idle" aria-hidden="true" />}>
                    <Match when={asking()}>
                      <Asking ui={ui} />
                    </Match>
                    <Match when={working()}>
                      <Spinner />
                    </Match>
                  </Switch>
                </span>
                <span class="sf-label" data-text={rowProps.entry.title}>{rowProps.entry.title}</span>
                <span class="sf-meta sf-trailing" data-age={recency(rowProps.entry.updated, now())}>
                  {age(rowProps.entry.updated, now(), ctx.locale.locale())}
                </span>
              </button>
              <ExpandButton id={id()} />
            </div>
            <Subagents parent={id()} depth={rowProps.depth + 1} />
          </div>
        )
      }

      /** A session's subagents: all of them while it's expanded, else only the pinned ones. */
      function Subagents(listProps: { parent: string; depth: number }) {
        const shown = createMemo(() => {
          const all = subagents.childrenOf(listProps.parent)
          return subagents.isExpanded(listProps.parent) ? all : all.filter((entry) => pinned().has(entry.id))
        })
        return (
          <Show when={shown().length > 0}>
            <div role="group">
              <For each={shown()}>{(entry) => <SubagentRow entry={entry} depth={listProps.depth} />}</For>
            </div>
          </Show>
        )
      }

      function GroupRow(rowProps: { node: GroupNode; depth: number }) {
        const path = () => rowProps.node.path
        const open = () => expanded(path())
        // Expanded, the subgroups show their own spinners; collapsed, the group shows theirs too. The same goes for
        // question marks, which take the spinner's place.
        const working = createMemo(() => (open() ? ownWorking(rowProps.node) : anyWorking(rowProps.node)))
        const asking = createMemo(() => (open() ? ownAsking(rowProps.node) : anyAsking(rowProps.node)))
        // A collapsed group hides its rows, so its count shows when anything inside is unread.
        const hiddenUnread = createMemo(() => !open() && anyUnread(rowProps.node))
        const archived = () => server.isGroupArchived(path())
        const items = (): UiMenuEntry[] => [
          { label: "New session", icon: "new-session", onSelect: () => void server.newSession(path()) },
          { type: "separator" },
          { label: "New subgroup…", icon: "folder-add-left", onSelect: () => void server.newGroup(path()) },
          { label: "Edit group…", icon: "edit", onSelect: () => void server.editGroup(path()) },
          { type: "separator" },
          archived()
            ? { label: "Restore group", icon: "outline-undo", onSelect: () => void server.restoreGroup(path()) }
            : { label: "Archive group", icon: "archive", onSelect: () => void server.archiveGroup(path()) },
          { label: "Delete group…", icon: "trash", onSelect: () => void server.deleteGroup(path()) },
        ]
        let row: HTMLDivElement | undefined
        return (
          <div role="treeitem" aria-expanded={open()}>
            <div
              ref={row}
              class="sf-row sf-group"
              style={{ "--sf-depth": String(rowProps.depth) }}
              data-drop={flag(dropping(path()))}
              data-archived={flag(archived())}
              data-working={flag(!open() && working() && !asking())}
              {...dropZone(path())}
              onContextMenu={(event) => openRowMenu(event, row)}
            >
              <button
                type="button"
                class="sf-main"
                title={groupHint(path())}
                onClick={() => server.toggleCollapsed(path())}
              >
                <Toggle open={open()} />
                <span class="sf-label" data-text={rowProps.node.name}>{rowProps.node.name}</span>
                {/* The count, or a question mark while something in the group waits for an answer, or a spinner while
                    something works; on hover the count comes back. */}
                <RowEnd count={rowProps.node.count} unread={hiddenUnread()} working={working()} asking={asking()} />
              </button>
              <div class="sf-actions">
                <ui.Menu label="Group actions" trigger="icon" icon="outline-dots" placement="bottom-end" items={items()} />
              </div>
            </div>
            <Show when={open()}>
              <div role="group">
                <For each={rowProps.node.groups}>{(child) => <GroupRow node={child} depth={rowProps.depth + 1} />}</For>
                <For each={rowProps.node.sessions}>{(entry) => <SessionRow entry={entry} depth={rowProps.depth + 1} />}</For>
              </div>
            </Show>
          </div>
        )
      }

      function Ungrouped(sectionProps: { sessions: readonly SessionEntry[] }) {
        const open = () => expanded(UNGROUPED)
        const working = createMemo(() => sectionProps.sessions.some((entry) => server.working(entry.id)))
        const asking = createMemo(() => sectionProps.sessions.some((entry) => server.asking(entry.id)))
        const items = (): UiMenuEntry[] => [
          { label: "New session", icon: "new-session", onSelect: () => void server.newSession(undefined) },
        ]
        let row: HTMLDivElement | undefined
        return (
          <div class="sf-section" role="treeitem" aria-expanded={open()}>
            <div
              ref={row}
              class="sf-row sf-group"
              data-drop={flag(dropping(undefined))}
              data-working={flag(!open() && working() && !asking())}
              {...dropZone(undefined)}
              onContextMenu={(event) => openRowMenu(event, row)}
            >
              <button
                type="button"
                class="sf-main"
                title={`Sessions in no group. Drop a session here to take it out of its group.\nNew sessions start in ${shortFolder(server.home() ?? "~", server.home())}.`}
                onClick={() => server.toggleCollapsed(UNGROUPED)}
              >
                <Toggle open={open()} />
                <span class="sf-label sf-section-title" data-text="Ungrouped">Ungrouped</span>
                <RowEnd
                  count={sectionProps.sessions.length}
                  unread={!open() && sectionProps.sessions.some(shownUnread)}
                  working={working()}
                  asking={asking()}
                />
              </button>
              <div class="sf-actions">
                <ui.Menu label="Ungrouped actions" trigger="icon" icon="outline-dots" placement="bottom-end" items={items()} />
              </div>
            </div>
            <Show when={open()}>
              <div role="group">
                <For each={sectionProps.sessions}>{(entry) => <SessionRow entry={entry} depth={1} />}</For>
              </div>
            </Show>
          </div>
        )
      }

      /** Could not load sessions, with a button to try again. */
      const LoadError = () => (
        <div class="sf-empty">
          <p>Could not load sessions.</p>
          <p class="sf-faint">{index.state.error}</p>
          <ui.Button variant="neutral" size="small" onClick={() => index.refresh()}>
            Try again
          </ui.Button>
        </div>
      )

      /** The server's groups and sessions, as the panel showed them before it listed other servers. */
      const Body = () => (
        <Switch>
          <Match when={index.state.status === "error"}>
            <LoadError />
          </Match>
          <Match when={index.state.status !== "ready"}>
            <div class="sf-center">
              <ui.Loader />
            </div>
          </Match>
          <Match when={true}>
            <For each={tree().roots}>{(node) => <GroupRow node={node} depth={0} />}</For>
            <Show when={!searching() && tree().roots.length === 0}>
              <div class="sf-empty">
                No groups yet. Create one with the group button above, then drag sessions onto it or pick “Move to
                group…” in a session’s menu.
              </div>
            </Show>
            <Show when={!searching() || tree().ungrouped.length > 0}>
              <Ungrouped sessions={tree().ungrouped} />
            </Show>
            <Show when={searching() && empty()}>
              <div class="sf-empty">Nothing matches “{query().trim()}”.</div>
            </Show>
          </Match>
        </Switch>
      )

      /** The server's groups and sessions inside its section, while the panel lists more than one server. */
      const SectionBody = () => (
        <Switch>
          <Match when={index.state.status === "ready"}>
            <Show when={settings.missing() && !searching()}>
              <div class="sf-note">
                The plugin isn’t installed on this server, so its groups have no default folder or context, and empty
                groups aren’t kept.
              </div>
            </Show>
            <For each={tree().roots}>{(node) => <GroupRow node={node} depth={0} />}</For>
            <Show when={!searching() || tree().ungrouped.length > 0}>
              <Ungrouped sessions={tree().ungrouped} />
            </Show>
          </Match>
          <Match when={!server.data.connected()}>
            <div class="sf-note">Not connected. Its sessions show once the app connects to it.</div>
          </Match>
          <Match when={index.state.status === "error"}>
            <LoadError />
          </Match>
          <Match when={true}>
            <div class="sf-center">
              <ui.Loader />
            </div>
          </Match>
        </Switch>
      )

      return { server, tree, empty, summary, Body, SectionBody }
    }

    type ServerView = ReturnType<typeof createServerView>

    /** A server's name, with its groups and sessions under it. */
    function ServerSection(sectionProps: { view: ServerView }) {
      const view = sectionProps.view
      const server = view.server
      const open = () => searching() || !actions.isServerCollapsed(server.id)
      // Collapsed, the section sums up what it holds, as a collapsed group does.
      const working = () => !open() && view.summary().working
      const asking = () => !open() && view.summary().asking
      const hint = () => {
        const lines = [server.name()]
        if (!server.data.connected()) lines.push("Not connected")
        else if (server.data.settings.missing()) lines.push("The plugin isn't installed on this server")
        const home = server.home()
        if (home) lines.push(`Ungrouped sessions start in ${home}`)
        return lines.join("\n")
      }
      const items = (): UiMenuEntry[] => [
        { label: "New session", icon: "new-session", onSelect: () => void server.newSession(undefined) },
        { label: "New group…", icon: "folder-add-left", onSelect: () => void server.newGroup() },
      ]
      let row: HTMLDivElement | undefined
      return (
        <Show when={!searching() || !view.empty()}>
          <div class="sf-server" role="treeitem" aria-expanded={open()}>
            <div
              ref={row}
              class="sf-row sf-group sf-server-row"
              data-working={flag(working() && !asking())}
              onContextMenu={(event) => openRowMenu(event, row)}
            >
              <button
                type="button"
                class="sf-main"
                title={hint()}
                onClick={() => actions.toggleServerCollapsed(server.id)}
              >
                <Toggle open={open()} icon="server" />
                <span class="sf-label" data-text={server.name()}>{server.name()}</span>
                <Show when={!server.data.connected()}>
                  <span class="sf-meta sf-offline">Not connected</span>
                </Show>
                <RowEnd
                  count={view.summary().count}
                  unread={!open() && view.summary().unread}
                  working={working()}
                  asking={asking()}
                />
              </button>
              <div class="sf-actions">
                <ui.Menu label="Server actions" trigger="icon" icon="outline-dots" placement="bottom-end" items={items()} />
              </div>
            </div>
            <Show when={open()}>
              <div role="group">
                <view.SectionBody />
              </div>
            </Show>
          </div>
        </Show>
      )
    }

    /** Where the group button makes a group: the server of the session you're in, else the app's own. */
    const target = () => {
      const session = current()
      const servers = actions.servers()
      return servers.find((server) => server.id === session?.server) ?? servers[0]
    }

    return (
      <div class="sf-root" onPointerDown={stopReveal} onKeyDown={stopReveal}>
        <div class="sf-toolbar">
          <input
            class="sf-search"
            type="search"
            placeholder="Search sessions and groups"
            aria-label="Search sessions and groups"
            value={query()}
            onInput={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape" || !query()) return
              event.stopPropagation()
              setQuery("")
            }}
          />
          <ui.Tooltip value={actions.multiple() && target() ? `New group on ${target()!.name()}` : "New group"}>
            <ui.IconButton icon="folder-add-left" label="New group" variant="ghost" onClick={() => void target()?.newGroup()} />
          </ui.Tooltip>
          <ui.Tooltip value={actions.showArchived() ? "Hide archived sessions and groups" : "Show archived sessions and groups"}>
            <ui.IconButton
              icon="archive"
              label="Show archived sessions and groups"
              variant="ghost"
              pressed={actions.showArchived()}
              onClick={() => actions.toggleArchived()}
            />
          </ui.Tooltip>
          <ui.Tooltip value="Refresh">
            <ui.IconButton
              icon="refresh"
              label="Refresh"
              variant="ghost"
              busy={actions.servers().some((server) => server.data.index.state.refreshing)}
              onClick={() => actions.refresh()}
            />
          </ui.Tooltip>
        </div>
        <div class="sf-scroll" role="tree" aria-label="Session groups" onScroll={stopReveal}>
          <Switch>
            <Match when={views().length === 0}>
              <div class="sf-center">
                <ui.Loader />
              </div>
            </Match>
            <Match when={!actions.multiple()}>
              <For each={views()}>{(view) => <view.Body />}</For>
            </Match>
            <Match when={true}>
              <For each={views()}>{(view) => <ServerSection view={view} />}</For>
              <Show when={searching() && views().every((view) => view.empty())}>
                <div class="sf-empty">Nothing matches “{query().trim()}”.</div>
              </Show>
            </Match>
          </Switch>
        </div>
      </div>
    )
  }
}

/** The current session's group in its header; a click moves the session. */
export function createHeaderGroup(ctx: Context, actions: Actions) {
  const ui = ctx.ui

  return function HeaderGroup(props: { input: SlotMap["session.header"] }) {
    const group = () => actions.groupOf(props.input.session)
    const hint = () => {
      const path = group()
      return path ? `In ${displayPath(path)}. Click to move.` : "Move to a group"
    }
    const move = () => void actions.forSession(props.input.session)?.moveWithPicker(props.input.session.id)
    return (
      <Show when={actions.isRoot(props.input.session) && actions.forSession(props.input.session)}>
        <Show
          when={!props.input.compact && group()}
          fallback={
            <ui.Tooltip value={hint()}>
              <ui.IconButton icon="folder" label={hint()} variant="ghost-muted" size="small" onClick={move} />
            </ui.Tooltip>
          }
        >
          {(path) => (
            <ui.Tooltip value={hint()}>
              <ui.Button variant="ghost-muted" size="small" icon="folder" onClick={move}>
                {nameOf(path())}
              </ui.Button>
            </ui.Tooltip>
          )}
        </Show>
      </Show>
    )
  }
}
