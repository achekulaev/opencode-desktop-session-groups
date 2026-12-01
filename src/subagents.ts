import { batch, createMemo, createSignal, onCleanup } from "solid-js"
import { createStore, produce } from "solid-js/store"
import type { SessionInfo } from "@opencode/client"
import { createKeyed, type Context, type ServerRef } from "@opencode/plugin/gui"
import { activityTime } from "./groups"
import { builtinServer, type SessionIndex } from "./sessions"

const PAGE_SIZE = 200

/** The most parents a line of subagents follows, against a loop in the data. */
export const MAX_DEPTH = 32

export interface SubagentEntry {
  readonly id: string
  /** The session that started it: a root session or another subagent. */
  readonly parentID: string
  readonly title: string
  readonly directory: string
  readonly created: number
  /** The last activity, as for root sessions. See `activityTime`. */
  readonly updated: number
}

export type SubagentIndex = ReturnType<typeof createSubagentIndex>

const titleOf = (title: string | undefined) => title?.trim() || "Untitled session"

/**
 * Subagent sessions, loaded only as the panel needs them: whether a session started any, the first time its row is
 * hovered or focused; all of a session's subagents when it's expanded; and the lines of subagents down to the current
 * session and to search matches. Kept current from the server's events. Which sessions are expanded is kept in memory
 * only.
 */
export function createSubagentIndex(ctx: Context, index: SessionIndex) {
  const [state, setState] = createStore<{
    byId: Record<string, SubagentEntry>
    /** Whether the session started at least one subagent, once known. */
    has: Record<string, boolean>
    /** Sessions whose subagents have all loaded. */
    loaded: Record<string, boolean>
    expanded: Record<string, boolean>
  }>({ byId: {}, has: {}, loaded: {}, expanded: {} })
  const [wanted, setWanted] = createSignal(false)
  const probing = new Set<string>()
  const lookups = new Map<string, Promise<SubagentEntry | undefined>>()
  const loads = new Map<string, number>()

  /** Each session's known subagents, in the order they started. Reactive. */
  const byParent = createMemo(() => {
    const map = new Map<string, SubagentEntry[]>()
    for (const entry of Object.values(state.byId)) {
      const list = map.get(entry.parentID)
      if (list) list.push(entry)
      else map.set(entry.parentID, [entry])
    }
    for (const list of map.values()) list.sort((a, b) => a.created - b.created || a.id.localeCompare(b.id))
    return map
  })

  const remember = (info: SessionInfo) => {
    const parentID = info.parentID
    if (!parentID) return
    const known = state.byId[info.id]
    const updated = activityTime(info.time)
    batch(() => {
      setState("byId", info.id, {
        id: info.id,
        parentID,
        title: titleOf(info.title),
        directory: info.location.directory,
        created: info.time.created,
        // A read can land before the server saved the latest run, so the time only moves forward.
        updated: known ? Math.max(known.updated, updated) : updated,
      })
      setState("has", parentID, true)
    })
  }

  const patch = (id: string, fields: Partial<Omit<SubagentEntry, "id" | "parentID">>) => {
    if (state.byId[id]) setState("byId", id, fields)
  }

  const touch = (id: string, at: number) => {
    const entry = state.byId[id]
    if (entry && at > entry.updated) patch(id, { updated: at })
  }

  /** Forgets a deleted session, root or subagent. */
  const remove = (id: string) => {
    const parentID = state.byId[id]?.parentID
    setState(
      produce((draft) => {
        delete draft.byId[id]
        delete draft.has[id]
        delete draft.loaded[id]
        delete draft.expanded[id]
        if (parentID && draft.loaded[parentID] && !Object.values(draft.byId).some((entry) => entry.parentID === parentID))
          draft.has[parentID] = false
      }),
    )
  }

  /** Loads all of the session's subagents, keeping the ones already shown until they're in. */
  const load = async (server: ServerRef, id: string) => {
    const run = (loads.get(id) ?? 0) + 1
    loads.set(id, run)
    const started = Date.now()
    try {
      const found: SessionInfo[] = []
      let page = await server.client.session.list({ parentID: id, limit: PAGE_SIZE })
      for (;;) {
        found.push(...page.data.filter((info) => info.parentID === id))
        const cursor = page.cursor.next
        if (!cursor || page.data.length < PAGE_SIZE) break
        page = await server.client.session.list({ cursor, limit: PAGE_SIZE })
      }
      if (loads.get(id) !== run) return
      const ids = new Set(found.map((info) => info.id))
      // Gone since: deleted while no event reached us. One created during the load arrives by its event.
      const gone = (byParent().get(id) ?? []).filter((entry) => !ids.has(entry.id) && entry.created < started)
      batch(() => {
        gone.forEach((entry) => remove(entry.id))
        found.forEach(remember)
        setState("has", id, found.length > 0)
        setState("loaded", id, true)
      })
    } catch {
      // The server is unreachable; expanding again tries again.
    }
  }

  /** The session's entry, from the app's synced copy or the server; undefined for a root session. */
  const lookup = (server: ServerRef, id: string) => {
    let pending = lookups.get(id)
    if (!pending) {
      pending = (async () => {
        const synced = server.data.session.get(id) as SessionInfo | undefined
        remember(synced ?? (await server.client.session.get({ sessionID: id })))
        return state.byId[id]
      })()
        .catch(() => undefined)
        .finally(() => lookups.delete(id))
      lookups.set(id, pending)
    }
    return pending
  }

  /** Makes sure the session and every subagent above it are known, up to its root session. */
  async function trace(id: string) {
    const server = builtinServer(ctx)
    if (!server) return
    let current: string | undefined = id
    for (let depth = 0; current && !index.get(current) && depth < MAX_DEPTH; depth++)
      current = (state.byId[current] ?? (await lookup(server, current)))?.parentID
  }

  createKeyed(
    () => wanted() && builtinServer(ctx),
    (server) => {
      const listeners = [
        server.data.on("session.created", (event) => {
          const { parentID, sessionID } = event.data
          if (!parentID) return
          batch(() => {
            setState("has", parentID, true)
            if (state.loaded[parentID] || state.expanded[parentID])
              setState("byId", sessionID, {
                id: sessionID,
                parentID,
                title: titleOf(event.data.title),
                directory: event.data.location.directory,
                created: event.created,
                updated: event.created,
              })
          })
        }),
        server.data.on("session.renamed", (event) => patch(event.data.sessionID, { title: titleOf(event.data.title) })),
        server.data.on("session.moved", (event) => patch(event.data.sessionID, { directory: event.data.location.directory })),
        server.data.on("session.deleted", (event) => remove(event.data.sessionID)),
        server.data.on("session.execution.started", (event) => touch(event.data.sessionID, event.created)),
        server.data.on("session.execution.succeeded", (event) => touch(event.data.sessionID, event.created)),
        server.data.on("session.execution.failed", (event) => touch(event.data.sessionID, event.created)),
        server.data.on("session.execution.interrupted", (event) => {
          if (event.data.reason !== "shutdown") touch(event.data.sessionID, event.created)
        }),
      ]
      onCleanup(() => listeners.forEach((off) => off()))
    },
  )

  return {
    get: (id: string): SubagentEntry | undefined => state.byId[id],
    entries: () => Object.values(state.byId),
    /** The session's known subagents, oldest first. Reactive. */
    childrenOf: (id: string): readonly SubagentEntry[] => byParent().get(id) ?? [],
    /** The session started at least one subagent; undefined until that's known. Reactive. */
    has: (id: string): boolean | undefined => state.has[id],
    isExpanded: (id: string) => !!state.expanded[id],
    /** Follows the server's events from now on. */
    ensure() {
      setWanted(true)
    },
    /** Asks the server, once per session, whether it started any subagent. */
    async probe(id: string) {
      const server = builtinServer(ctx)
      if (!server || state.has[id] !== undefined || probing.has(id)) return
      probing.add(id)
      try {
        const page = await server.client.session.list({ parentID: id, limit: 1 })
        if (state.has[id] === undefined) setState("has", id, page.data.some((info) => info.parentID === id))
      } catch {
        // The next hover asks again.
      } finally {
        probing.delete(id)
      }
    },
    /** Shows or hides the session's subagents, loading them as it expands. */
    toggle(id: string) {
      const open = !state.expanded[id]
      setState("expanded", id, open)
      const server = builtinServer(ctx)
      if (open && server) void load(server, id)
    },
    trace,
    /** Asks the server for sessions whose titles match, and keeps the subagents among them with the lines above them. */
    async search(query: string, signal: AbortSignal) {
      const server = builtinServer(ctx)
      if (!server) return
      try {
        let page = await server.client.session.list({ search: query, limit: PAGE_SIZE }, { signal })
        for (;;) {
          const found = page.data.filter((info) => info.parentID)
          batch(() => found.forEach(remember))
          await Promise.all(found.map((info) => trace(info.parentID!)))
          const cursor = page.cursor.next
          if (signal.aborted || !cursor || page.data.length < PAGE_SIZE) break
          page = await server.client.session.list({ cursor, limit: PAGE_SIZE }, { signal })
        }
      } catch {
        // Aborted by the next query, or the server is unreachable: the search shows root sessions only.
      }
    },
    /** Loads the subagents of every expanded session again. */
    refresh() {
      const server = builtinServer(ctx)
      if (!server) return
      for (const [id, open] of Object.entries(state.expanded)) if (open) void load(server, id)
    },
  }
}
