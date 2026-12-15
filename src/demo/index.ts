import { batch, createMemo, createRoot, createSignal, onCleanup } from "solid-js"
import { createStore, produce, reconcile } from "solid-js/store"
import { Command, type Context, type Mutable } from "@opencode/plugin/gui"
import type { DemoHooks, PanelData, ServerData, SessionKey, SessionWriter } from "../data"
import { expandHome, parentOf, rebase, resolveFolder, withAncestors, within, type SessionEntry } from "../groups"
import { initialPrefs, serverPrefs, UNGROUPED, type Prefs, type PrefsStore } from "../prefs"
import type { GroupDefinition } from "../rpc"
import type { SessionIndex } from "../sessions"
import type { GroupSettings } from "../settings"
import type { SubagentEntry, SubagentIndex } from "../subagents"
import { agoMs, type DemoServer, type DemoSubagent, type Scene } from "./scene"
import { scenes } from "./scenes"

const HOUR = 3_600_000

/** What a scene names by title on one server: its sessions' ids. */
interface Built {
  readonly data: ServerData
  readonly ids: ReadonlyMap<string, string>
}

/**
 * The panel's data in demo mode: the made-up servers, sessions and groups of `scenes.ts`, kept in memory. Nothing the
 * panel does reaches a server or the saved prefs. The "Show demo scene…" command switches scenes.
 */
export function createDemoData(ctx: Context): PanelData {
  const [prefsValue, setPrefsValue] = createSignal<Prefs>(initialPrefs)
  const [servers, setServers] = createSignal<readonly ServerData[]>([])
  const [current, setCurrent] = createSignal<SessionKey | undefined>()
  // Picking a scene again types its query again, also when it's the same text.
  const [query, setQuery] = createSignal("", { equals: false })
  let sceneID = ""
  let disposeServers = () => {}
  onCleanup(() => disposeServers())

  const prefs: PrefsStore = {
    get value() {
      return prefsValue()
    },
    ready: () => true,
    update(mutate) {
      const draft = structuredClone(prefsValue()) as Mutable<Prefs>
      mutate(draft)
      setPrefsValue(draft)
    },
    set: (next) => void setPrefsValue(next),
  }

  /** One made-up server; `count` numbers sessions across servers, so their ids stay unique. */
  function createDemoServer(spec: DemoServer, id: string, builtin: boolean, scene: Scene, count: { value: number }): Built {
    const now = Date.now()
    const { home } = spec
    const connected = spec.connected !== false
    const plugin = spec.plugin !== false
    const definitions: GroupDefinition[] = plugin
      ? spec.groups.map((group) => ({
          path: group.path,
          ...(group.directory ? { directory: expandHome(group.directory, home) } : {}),
          ...(group.context ? { context: group.context } : {}),
          ...(group.archived ? { archived: now } : {}),
        }))
      : []
    const defaults = new Map(definitions.flatMap((group) => (group.directory ? [[group.path, group.directory] as const] : [])))
    const ids = new Map<string, string>()
    const roots: Record<string, SessionEntry> = {}
    const children: Record<string, SubagentEntry> = {}
    const running = new Set<string>()
    const waiting = new Set<string>()
    const idFor = (title: string) => {
      const sessionID = `demo_${++count.value}`
      ids.set(title, sessionID)
      return sessionID
    }

    /** `line` is the sessions from the root down to the subagents' parent. */
    const addSubagents = (line: readonly string[], list: readonly DemoSubagent[], directory: string) => {
      for (const subagent of list) {
        const sessionID = idFor(subagent.title)
        // Created in the order the scene lists them.
        children[sessionID] = {
          id: sessionID,
          parentID: line[line.length - 1]!,
          title: subagent.title,
          directory,
          created: count.value,
          updated: now - agoMs(subagent.ago),
        }
        // As in the app, a running subagent shows a spinner on every session above it. One waiting for an answer is
        // running too, and shows a question mark above it instead.
        if (subagent.running || subagent.asking) [...line, sessionID].forEach((item) => running.add(item))
        if (subagent.asking) [...line, sessionID].forEach((item) => waiting.add(item))
        addSubagents([...line, sessionID], subagent.subagents ?? [], directory)
      }
    }

    for (const session of spec.sessions) {
      const sessionID = idFor(session.title)
      const updated = now - agoMs(session.ago)
      const state = session.state ?? "read"
      const directory = session.directory
        ? expandHome(session.directory, home)
        : resolveFolder(defaults, session.group, home).directory
      // Unread: it went idle after you last viewed it. A running session was read before its run started.
      const busy = state === "running" || state === "asking"
      const idle = state === "new" ? undefined : busy ? updated - HOUR : updated
      roots[sessionID] = {
        id: sessionID,
        title: session.title,
        directory,
        updated,
        idle,
        viewed: state === "unread" || state === "failed" ? undefined : idle,
        failed: state === "failed",
        empty: state === "new",
        archived: session.archived ? updated : undefined,
        group: session.group,
      }
      if (busy) running.add(sessionID)
      if (state === "asking") waiting.add(sessionID)
      addSubagents([sessionID], session.subagents ?? [], directory)
    }

    const [sessions, setSessions] = createStore<SessionIndex["state"]>({ byId: roots, status: "ready", refreshing: false })
    const expanded = (scene.expanded ?? []).flatMap((title) => {
      const sessionID = ids.get(title)
      return sessionID ? [[sessionID, true] as const] : []
    })
    const [subs, setSubs] = createStore<{ byId: Record<string, SubagentEntry>; expanded: Record<string, boolean> }>({
      byId: children,
      expanded: Object.fromEntries(expanded),
    })
    const [groups, setGroups] = createStore<{ list: GroupDefinition[] }>({ list: definitions })

    const index: SessionIndex = {
      state: sessions,
      entries: () => Object.values(sessions.byId),
      get: (sessionID) => sessions.byId[sessionID],
      patch(sessionID, fields) {
        if (!sessions.byId[sessionID]) return
        setSessions(produce((draft) => void (draft.byId[sessionID] = { ...draft.byId[sessionID]!, ...fields })))
      },
      remove: (sessionID) => setSessions(produce((draft) => void delete draft.byId[sessionID])),
      ensure: () => Promise.resolve(),
      refresh() {},
    }

    const byParent = createMemo(() => {
      const map = new Map<string, SubagentEntry[]>()
      for (const entry of Object.values(subs.byId)) map.set(entry.parentID, [...(map.get(entry.parentID) ?? []), entry])
      for (const list of map.values()) list.sort((a, b) => a.created - b.created)
      return map
    })

    const subagents: SubagentIndex = {
      get: (sessionID) => subs.byId[sessionID],
      entries: () => Object.values(subs.byId),
      childrenOf: (sessionID) => byParent().get(sessionID) ?? [],
      has: (sessionID) => byParent().has(sessionID),
      isExpanded: (sessionID) => !!subs.expanded[sessionID],
      ensure() {},
      async probe() {},
      toggle: (sessionID) => setSubs("expanded", sessionID, (open) => !open),
      async trace() {},
      async search() {},
      refresh() {},
    }

    const api: ReturnType<GroupSettings["api"]> = {
      list: async () => ({ groups: groups.list, home }),
      async save(path, directory, context) {
        const archived = groups.list.find((item) => item.path === path)?.archived
        const group: GroupDefinition = {
          path,
          ...(directory?.trim() ? { directory: expandHome(directory.trim(), home) } : {}),
          ...(context?.trim() ? { context: context.trim() } : {}),
          ...(archived ? { archived } : {}),
        }
        setGroups("list", (list) => [...list.filter((item) => item.path !== path), group])
        return group
      },
      async rename(from, to) {
        setGroups("list", (list) => {
          const kept = list.filter((item) => !within(item.path, from))
          const moved = list
            .filter((item) => within(item.path, from))
            .map((item) => ({ ...item, path: rebase(item.path, from, to) }))
          // A group merged into an existing one keeps the existing one's settings.
          return [...kept, ...moved.filter((item) => !kept.some((other) => other.path === item.path))]
        })
      },
      async remove(path) {
        const parent = parentOf(path)
        setGroups("list", (list) => {
          const kept = list.filter((item) => !within(item.path, path))
          return parent && !kept.some((item) => item.path === parent) ? [...kept, { path: parent }] : kept
        })
      },
      async import(paths) {
        setGroups("list", (list) => [
          ...list,
          ...paths.filter((path) => !list.some((item) => item.path === path)).map((path) => ({ path })),
        ])
      },
      async archive({ archive, restore }) {
        const at = Date.now()
        setGroups("list", (list) => {
          const next = list.map((item) => {
            if (restore.includes(item.path)) {
              const { archived: _, ...rest } = item
              return rest
            }
            return archive.includes(item.path) && !item.archived ? { ...item, archived: at } : item
          })
          const added = archive.filter((path) => !list.some((item) => item.path === path)).map((path) => ({ path, archived: at }))
          return [...next, ...added]
        })
      },
      onChanged: () => () => {},
    }

    const settings: GroupSettings = {
      api: () => api,
      paths: () => groups.list.map((group) => group.path),
      defaults: createMemo(
        () => new Map(groups.list.flatMap((group) => (group.directory ? [[group.path, group.directory] as const] : []))),
      ),
      contexts: createMemo(
        () => new Map(groups.list.flatMap((group) => (group.context ? [[group.path, group.context] as const] : []))),
      ),
      archived: createMemo(() => new Set(groups.list.flatMap((group) => (group.archived ? [group.path] : [])))),
      home: () => (plugin ? home : undefined),
      missing: () => !plugin,
      ensure: () => Promise.resolve(),
      refresh() {},
    }

    // The panel updates its own copy of a session after each change, so there's nothing else to keep.
    const done = async () => {}
    const writer: SessionWriter = {
      setGroup: done,
      rename: done,
      setArchived: done,
      view: done,
      remove: done,
      async create({ directory, group }) {
        const sessionID = `demo_new_${++count.value}`
        setSessions("byId", sessionID, {
          id: sessionID,
          title: "Untitled session",
          directory,
          updated: Date.now(),
          empty: true,
          group,
        })
        return sessionID
      },
    }

    const data: ServerData = {
      id,
      builtin,
      name: () => spec.name,
      local: () => builtin,
      connected: () => connected,
      index,
      subagents,
      settings,
      prefs: serverPrefs(prefs, id, builtin),
      writer,
      working: () => (connected ? running : new Set()),
      asking: () => (connected ? waiting : new Set()),
      // Only a `new` session or one made in the demo is empty, and nothing happens in either.
      hasContent: async () => false,
    }
    return { data, ids }
  }

  function apply(scene: Scene) {
    const specs = [scene.world, ...(scene.world.servers ?? [])]
    const count = { value: 0 }
    disposeServers()
    const built = createRoot((dispose) => {
      disposeServers = dispose
      return specs.map((spec, at) => createDemoServer(spec, at === 0 ? "demo" : `demo-${at}`, at === 0, scene, count))
    })
    // Each server collapses the scene's groups it has.
    const collapsedOn = (spec: DemoServer) => {
      const paths = withAncestors([
        ...spec.groups.map((group) => group.path),
        ...spec.sessions.flatMap((session) => (session.group ? [session.group] : [])),
      ])
      return [...(scene.collapsed ?? []).filter((path) => paths.has(path)), ...(scene.ungroupedCollapsed ? [UNGROUPED] : [])]
    }
    const currentKey = built.flatMap(({ data, ids }) => {
      const sessionID = ids.get(scene.current)
      return sessionID ? [{ server: data.id, id: sessionID }] : []
    })[0]
    sceneID = scene.id
    batch(() => {
      setServers(built.map((item) => item.data))
      setPrefsValue({
        ...initialPrefs,
        collapsed: collapsedOn(specs[0]!),
        servers: Object.fromEntries(
          built.slice(1).map(({ data }, at) => [data.id, { collapsed: collapsedOn(specs[at + 1]!), unread: [] }]),
        ),
        collapsedServers: built
          .filter(({ data }) => (scene.collapsedServers ?? []).includes(data.name()))
          .map(({ data }) => data.id),
        showArchived: scene.showArchived ?? false,
      })
      setCurrent(currentKey)
      setQuery(scene.query ?? "")
    })
  }

  const demo: DemoHooks = {
    current,
    query,
    // Opening a session reads it, as in the app.
    open(session) {
      setCurrent(session)
      const server = servers().find((item) => item.id === session.server)
      if (!server) return
      const entry = server.index.get(session.id)
      if (entry?.idle !== undefined) server.index.patch(session.id, { viewed: entry.idle })
      if (server.prefs.unread().includes(session.id))
        server.prefs.update((draft) => {
          draft.unread = draft.unread.filter((id) => id !== session.id)
        })
    },
  }

  ctx.add(Command, {
    id: "demo-scene",
    title: "Show demo scene…",
    description: "Pick the scene shown again to reset it",
    group: "Session groups",
    keywords: "demo screenshot scene",
    run: () => void pickScene(),
  })

  async function pickScene() {
    const id = await ctx.dialogs.select({
      title: "Show demo scene",
      current: sceneID,
      options: scenes.map((scene) => ({ title: scene.title, description: scene.description, value: scene.id })),
    })
    const scene = scenes.find((item) => item.id === id)
    if (scene) apply(scene)
  }

  apply(scenes.find((scene) => scene.id === __DEMO_SCENE__) ?? scenes[0]!)

  return { servers, prefs, demo }
}
