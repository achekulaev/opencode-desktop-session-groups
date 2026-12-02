import { For, Match, Show, Switch, createEffect, createMemo, createSignal, on, onCleanup, untrack } from "solid-js"
import type { Context, IconName, PanelProps, SlotMap, UiMenuEntry } from "@opencode/plugin/gui"
import type { Actions } from "./actions"
import type { PanelData } from "./data"
import { buildTree, displayPath, nameOf, shortFolder, type GroupNode, type SessionEntry } from "./groups"
import { UNGROUPED } from "./prefs"
import { MAX_DEPTH, type SubagentEntry } from "./subagents"

const DRAG_TYPE = "application/x-session-groups"
const MINUTE = 60_000
/** How long typing pauses before the search asks the server for matching subagents. */
const SEARCH_DELAY_MS = 250

const basename = (path: string) => path.replace(/\/+$/, "").split("/").pop() ?? path

/** A short age, as the sidebar shows it: now, 5m, 3h, 2d, then a date. */
function age(time: number, now: number, locale: string) {
  const elapsed = Math.max(0, now - time)
  if (elapsed < MINUTE) return "now"
  if (elapsed < 60 * MINUTE) return `${Math.floor(elapsed / MINUTE)}m`
  if (elapsed < 24 * 60 * MINUTE) return `${Math.floor(elapsed / (60 * MINUTE))}h`
  if (elapsed < 7 * 24 * 60 * MINUTE) return `${Math.floor(elapsed / (24 * 60 * MINUTE))}d`
  const date = new Date(time)
  const sameYear = date.getFullYear() === new Date(now).getFullYear()
  return date.toLocaleDateString(locale, sameYear ? { month: "short", day: "numeric" } : { year: "numeric", month: "short" })
}

const flag = (on: boolean | undefined) => (on ? "" : undefined)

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

export function createPanelView(ctx: Context, data: PanelData, actions: Actions, icons: { readonly folderOpen: IconName }) {
  const ui = ctx.ui
  const { index, subagents, settings, demo } = data

  /** A group's folder, open while the group is expanded; on hover it turns into the expand chevron. */
  const Toggle = (props: { open: boolean }) => (
    <span class="sf-toggle">
      <span class="sf-folder">
        <ui.Icon name={props.open ? icons.folderOpen : "folder"} />
      </span>
      <span class="sf-chevron" data-open={flag(props.open)}>
        <ui.Icon name="chevron-right" size="small" />
      </span>
    </span>
  )

  /** Over a session's status slot: shows or hides its subagents, once it's known to have any. */
  const ExpandButton = (props: { id: string }) => {
    const open = () => subagents.isExpanded(props.id)
    return (
      <Show when={subagents.has(props.id)}>
        <button
          type="button"
          class="sf-expand"
          aria-label={open() ? "Hide subagents" : "Show subagents"}
          aria-expanded={open()}
          onClick={() => subagents.toggle(props.id)}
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

  return function SessionsView(props: { panel: PanelProps }) {
    void index.ensure()
    void settings.ensure()
    subagents.ensure()

    const [query, setQuery] = createSignal("")
    if (demo) createEffect(() => setQuery(demo.query()))
    const [drop, setDrop] = createSignal<string | undefined>()
    const [now, setNow] = createSignal(Date.now())
    const timer = setInterval(() => setNow(Date.now()), MINUTE)
    onCleanup(() => clearInterval(timer))

    const term = createMemo(() => query().trim())
    const needle = () => term().toLowerCase()
    const searching = () => needle().length > 0
    const currentID = () => (demo ? demo.current() : props.panel.session.id)

    /**
     * The subagents from a root session down to the given one, top first, with that root session. Undefined for a root
     * session, and while part of the line is unknown.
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
      const id = currentID()
      if (index.state.status === "ready" && !index.get(id)) untrack(() => void subagents.trace(id))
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
    const pinned = createMemo(() => new Set([...(lineOf(currentID())?.line ?? []), ...[...matches().values()].flat()]))

    // Each time the current session changes, its row scrolls into view once it shows, unless the user acts first.
    const [reveal, setReveal] = createSignal<string>()
    createEffect(on(currentID, (id) => setReveal(id)))
    const stopReveal = () => setReveal(undefined)
    const revealRow = (id: () => string, row: () => HTMLElement | undefined) =>
      createEffect(() => {
        if (reveal() !== id()) return
        stopReveal()
        requestAnimationFrame(() => row()?.scrollIntoView({ block: "nearest" }))
      })

    /**
     * Sessions waiting for an answer and unread ones first, then running ones, then the rest. Each counts as its row
     * shows it: a running session that's also unread counts as running.
     */
    const rank = (entry: SessionEntry) =>
      actions.asking(entry.id) ? 0 : actions.working(entry.id) ? 1 : actions.unread(entry) ? 0 : 2

    const tree = createMemo(() => {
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
      return buildTree(actions.knownGroups(), sessions, q ? { prune: true, keep: (path) => groupMatches(nameOf(path)), rank } : { rank })
    })

    const expanded = (key: string) => searching() || !actions.isCollapsed(key)

    /** Unread as its row shows it: a working session shows its spinner instead, and one waiting for an answer counts. */
    const shownUnread = (entry: SessionEntry) =>
      actions.asking(entry.id) || (actions.unread(entry) && !actions.working(entry.id))
    /** Some session in the group, or in any subgroup under it, is unread. */
    const anyUnread = (node: GroupNode): boolean => node.sessions.some(shownUnread) || node.groups.some(anyUnread)
    const ownWorking = (node: GroupNode) => node.sessions.some((entry) => actions.working(entry.id))
    /** Some session in the group, or in any subgroup under it, is working. */
    const anyWorking = (node: GroupNode): boolean => ownWorking(node) || node.groups.some(anyWorking)
    const ownAsking = (node: GroupNode) => node.sessions.some((entry) => actions.asking(entry.id))
    /** Some session in the group, or in any subgroup under it, waits for an answer. */
    const anyAsking = (node: GroupNode): boolean => ownAsking(node) || node.groups.some(anyAsking)

    /** A group's tooltip: its path, and where its new sessions start. */
    const groupHint = (path: string) => {
      const folder = actions.folderFor(path)
      if (!folder) return displayPath(path)
      const where = shortFolder(folder.directory, actions.home())
      const source = folder.from === path ? "" : folder.from ? ` (from ${nameOf(folder.from)})` : " (home folder)"
      return `${displayPath(path)}\nNew sessions start in ${where}${source}`
    }

    // Sessions drag onto groups, or onto Ungrouped to leave their group.
    const accepts = (event: DragEvent) => !!event.dataTransfer?.types.includes(DRAG_TYPE)
    const dropZone = (group: string | undefined) => {
      const key = group ?? UNGROUPED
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
          const id = event.dataTransfer?.getData(DRAG_TYPE)
          if (id && index.get(id)?.group !== group) void actions.move(id, group)
        },
      }
    }

    function SessionRow(rowProps: { entry: SessionEntry; depth: number }) {
      const id = () => rowProps.entry.id
      const unread = () => actions.unread(rowProps.entry)
      const working = () => actions.working(id())
      const asking = () => actions.asking(id())
      const hint = () =>
        [rowProps.entry.title, rowProps.entry.directory, rowProps.entry.archived && "Archived", asking() && "Waiting for your answer"]
          .filter(Boolean)
          .join("\n")
      const items = (): UiMenuEntry[] => [
        unread()
          ? { label: "Mark as read", icon: "outline-eye", onSelect: () => void actions.markRead(id()) }
          : { label: "Mark as unread", icon: "outline-eye-slash", onSelect: () => actions.markUnread(id()) },
        { label: "Rename…", icon: "edit", onSelect: () => void actions.renameSession(id()) },
        { type: "separator" },
        { label: "Move to group…", onSelect: () => void actions.moveWithPicker(id()) },
        ...(rowProps.entry.group
          ? [{ label: "Remove from group", icon: "close" as const, onSelect: () => void actions.move(id(), undefined) }]
          : []),
        { type: "separator" },
        ...(rowProps.entry.archived
          ? [
              { label: "Restore from archive", icon: "outline-undo" as const, onSelect: () => void actions.setArchived(id(), false) },
              { type: "separator" as const },
              { label: "Delete…", icon: "trash" as const, onSelect: () => void actions.deleteSession(id()) },
            ]
          : [
              { label: "Archive", icon: "archive" as const, onSelect: () => void actions.setArchived(id(), true) },
              { label: "File away in group…", icon: "archive" as const, onSelect: () => void actions.fileAway(id()) },
            ]),
      ]
      let row: HTMLDivElement | undefined
      revealRow(id, () => row)
      return (
        <div role="treeitem" aria-current={id() === currentID() ? "true" : undefined} aria-expanded={expandable(id())}>
          <div
            ref={row}
            class="sf-row sf-session"
            style={{ "--sf-depth": String(rowProps.depth) }}
            data-active={flag(id() === currentID())}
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
                event.dataTransfer?.setData(DRAG_TYPE, id())
                if (event.dataTransfer) event.dataTransfer.effectAllowed = "move"
              }}
              onDragEnd={() => setDrop(undefined)}
              onClick={() => actions.open(id())}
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
              <span class="sf-meta sf-trailing">{age(rowProps.entry.updated, now(), ctx.locale.locale())}</span>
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
      const working = () => actions.working(id())
      const asking = () => actions.asking(id())
      let row: HTMLDivElement | undefined
      revealRow(id, () => row)
      return (
        <div role="treeitem" aria-current={id() === currentID() ? "true" : undefined} aria-expanded={expandable(id())}>
          <div
            ref={row}
            class="sf-row sf-session"
            style={{ "--sf-depth": String(rowProps.depth) }}
            data-active={flag(id() === currentID())}
            data-working={flag(working() && !asking())}
            onPointerEnter={() => void subagents.probe(id())}
            onFocusIn={() => void subagents.probe(id())}
          >
            <button
              type="button"
              class="sf-main"
              title={`${rowProps.entry.title}\n${rowProps.entry.directory}${asking() ? "\nWaiting for your answer" : ""}`}
              onClick={() => actions.open(id())}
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
              <span class="sf-meta sf-trailing">{age(rowProps.entry.updated, now(), ctx.locale.locale())}</span>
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
      const items = (): UiMenuEntry[] => [
        { label: "New session", icon: "new-session", onSelect: () => void actions.newSession(path()) },
        { type: "separator" },
        { label: "New subgroup…", icon: "folder-add-left", onSelect: () => void actions.newGroup(path()) },
        { label: "Edit group…", icon: "edit", onSelect: () => void actions.editGroup(path()) },
        { type: "separator" },
        { label: "Delete group…", icon: "trash", onSelect: () => void actions.deleteGroup(path()) },
      ]
      let row: HTMLDivElement | undefined
      return (
        <div role="treeitem" aria-expanded={open()}>
          <div
            ref={row}
            class="sf-row sf-group"
            style={{ "--sf-depth": String(rowProps.depth) }}
            data-drop={flag(drop() === path())}
            data-working={flag(!open() && working() && !asking())}
            {...dropZone(path())}
            onContextMenu={(event) => openRowMenu(event, row)}
          >
            <button
              type="button"
              class="sf-main"
              title={groupHint(path())}
              onClick={() => actions.toggleCollapsed(path())}
            >
              <Toggle open={open()} />
              <span class="sf-label" data-text={rowProps.node.name}>{rowProps.node.name}</span>
              {/* The count, or a question mark while something in the group waits for an answer, or a spinner while
                  something works; on hover the count comes back. */}
              <Show when={rowProps.node.count > 0}>
                <span class="sf-end sf-trailing" data-status={asking() ? "asking" : working() ? "working" : undefined}>
                  <Switch>
                    <Match when={asking()}>
                      <Asking ui={ui} />
                    </Match>
                    <Match when={working()}>
                      <Spinner />
                    </Match>
                  </Switch>
                  <span class="sf-count" data-unread={flag(hiddenUnread())}>
                    {rowProps.node.count}
                  </span>
                </span>
              </Show>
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
      const working = createMemo(() => sectionProps.sessions.some((entry) => actions.working(entry.id)))
      const asking = createMemo(() => sectionProps.sessions.some((entry) => actions.asking(entry.id)))
      const items = (): UiMenuEntry[] => [
        { label: "New session", icon: "new-session", onSelect: () => void actions.newSession(undefined) },
      ]
      let row: HTMLDivElement | undefined
      return (
        <div class="sf-section" role="treeitem" aria-expanded={open()}>
          <div
            ref={row}
            class="sf-row sf-group"
            data-drop={flag(drop() === UNGROUPED)}
            data-working={flag(!open() && working() && !asking())}
            {...dropZone(undefined)}
            onContextMenu={(event) => openRowMenu(event, row)}
          >
            <button
              type="button"
              class="sf-main"
              title={`Sessions in no group. Drop a session here to take it out of its group.\nNew sessions start in ${shortFolder(actions.home() ?? "~", actions.home())}.`}
              onClick={() => actions.toggleCollapsed(UNGROUPED)}
            >
              <Toggle open={open()} />
              <span class="sf-label sf-section-title" data-text="Ungrouped">Ungrouped</span>
              <Show when={sectionProps.sessions.length > 0}>
                <span class="sf-end sf-trailing" data-status={asking() ? "asking" : working() ? "working" : undefined}>
                  <Switch>
                    <Match when={asking()}>
                      <Asking ui={ui} />
                    </Match>
                    <Match when={working()}>
                      <Spinner />
                    </Match>
                  </Switch>
                  <span class="sf-count" data-unread={flag(!open() && sectionProps.sessions.some(shownUnread))}>
                    {sectionProps.sessions.length}
                  </span>
                </span>
              </Show>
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
          <ui.Tooltip value="New group">
            <ui.IconButton icon="folder-add-left" label="New group" variant="ghost" onClick={() => void actions.newGroup()} />
          </ui.Tooltip>
          <ui.Tooltip value={actions.showArchived() ? "Hide archived sessions" : "Show archived sessions"}>
            <ui.IconButton
              icon="archive"
              label="Show archived sessions"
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
              busy={index.state.refreshing}
              onClick={() => {
                index.refresh()
                subagents.refresh()
              }}
            />
          </ui.Tooltip>
        </div>
        <div class="sf-scroll" role="tree" aria-label="Session groups" onScroll={stopReveal}>
          <Switch>
            <Match when={index.state.status === "error"}>
              <div class="sf-empty">
                <p>Could not load sessions.</p>
                <p class="sf-faint">{index.state.error}</p>
                <ui.Button variant="neutral" size="small" onClick={() => index.refresh()}>
                  Try again
                </ui.Button>
              </div>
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
                  No groups yet. Create one with the group button above, then drag sessions onto it or pick
                  “Move to group…” in a session’s menu.
                </div>
              </Show>
              <Show when={!searching() || tree().ungrouped.length > 0}>
                <Ungrouped sessions={tree().ungrouped} />
              </Show>
              <Show when={searching() && tree().roots.length === 0 && tree().ungrouped.length === 0}>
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
    const move = () => void actions.moveWithPicker(props.input.session.id)
    return (
      <Show when={actions.isRoot(props.input.session)}>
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
