import { createEffect, createMemo, untrack } from "solid-js"
import type { SessionInfo } from "@opencode/client"
import type { Context, ServerRef } from "@opencode/plugin/gui"
import { writeGroup, type SessionEntry } from "./groups"
import type { PrefsStore } from "./prefs"
import { builtinServer, createSessionIndex, type SessionIndex } from "./sessions"
import { createGroupSettings, type GroupSettings } from "./settings"
import { createSubagentIndex, type SubagentIndex } from "./subagents"

/** The changes the panel makes to sessions. The panel updates its own copy of a session after each one. */
export interface SessionWriter {
  /** Writes the group into the session's metadata, keeping every other metadata key. */
  setGroup(sessionID: string, group: string | undefined): Promise<void>
  rename(sessionID: string, title: string): Promise<void>
  setArchived(sessionID: string, archived: boolean): Promise<void>
  /** Marks the session seen as it was when it went idle at `idle`. */
  view(sessionID: string, idle: number): Promise<void>
  /** Deletes the session with its messages and subagent sessions. */
  remove(sessionID: string): Promise<void>
  /** Creates an empty session; resolves its id. */
  create(input: { directory: string; group?: string; model?: SessionEntry["model"] }): Promise<string>
}

/** Demo mode only: what stands in for the session you're reading, opening a session and the search field. */
export interface DemoHooks {
  /** The session the panel highlights as the one you're reading. Reactive. */
  readonly current: () => string
  /** What a click on a session does instead of opening its tab. */
  readonly open: (sessionID: string) => void
  /** What the scene types into the search field. Reactive. */
  readonly query: () => string
}

/** Where the panel's sessions, groups and prefs come from, and where its changes go. */
export interface PanelData {
  readonly index: SessionIndex
  readonly subagents: SubagentIndex
  readonly settings: GroupSettings
  readonly prefs: PrefsStore
  readonly writer: SessionWriter
  /** Sessions that are running, or whose subagents are. Reactive. */
  readonly working: () => ReadonlySet<string>
  /** Sessions waiting for the user to answer a question, or whose subagents are. Reactive. */
  readonly asking: () => ReadonlySet<string>
  readonly demo?: DemoHooks
}

/** The app's own server's sessions and the plugin's server part's groups. */
export function createLiveData(ctx: Context, prefs: PrefsStore): PanelData {
  const index = createSessionIndex(ctx)
  return {
    index,
    subagents: createSubagentIndex(ctx, index),
    settings: createGroupSettings(ctx, prefs),
    prefs,
    working: createWorkingSessions(ctx),
    asking: createAskingSessions(ctx, index),
    writer: {
      async setGroup(sessionID, group) {
        const info = await ctx.client.session.get({ sessionID })
        await ctx.client.session.update({ sessionID, metadata: writeGroup(info.metadata, group) })
      },
      async rename(sessionID, title) {
        await ctx.client.session.update({ sessionID, title })
      },
      async setArchived(sessionID, archived) {
        await ctx.client.session.update({ sessionID, archived })
      },
      async view(sessionID, idle) {
        await ctx.client.session.view({ sessionID, idle })
      },
      async remove(sessionID) {
        await ctx.client.session.remove({ sessionID })
      },
      async create({ directory, group, model }) {
        const created = await ctx.client.session.create({
          location: { directory },
          ...(model ? { model } : {}),
          ...(group ? { metadata: writeGroup(undefined, group) } : {}),
        })
        return created.id
      },
    },
  }
}

/** The sessions, and every session above each of them up to its root. */
function withParents(data: ServerRef["data"], ids: Iterable<string>) {
  const found = new Set<string>()
  for (const id of ids)
    for (let current: string | undefined = id; current && !found.has(current); ) {
      found.add(current)
      current = (data.session.get(current) as SessionInfo | undefined)?.parentID
    }
  return found
}

/**
 * Sessions that are running, or whose subagents are, as the app's sidebar decides it for root sessions: a running
 * session and every session above it, up to its root. Reactive.
 */
function createWorkingSessions(ctx: Context) {
  return createMemo(() => {
    const data = builtinServer(ctx)?.data
    if (!data) return new Set<string>()
    const busy = (id: string) =>
      data.session.status(id) === "running" || data.session.pending.list(id).some((item) => item.type !== "synthetic")
    const running = data.session.list().flatMap((info) => (busy(info.id) ? [info.id] : []))
    return withParents(data, [...running, ...data.session.active()])
  })
}

/** The forms that ask the user something, as the app's sidebar counts them. */
const QUESTION_KINDS = new Set(["question", "mcp-elicitation", "websearch.provider"])

/**
 * Sessions with a question waiting for the user's answer, and every session above them, up to their root. Reactive.
 */
function createAskingSessions(ctx: Context, index: SessionIndex) {
  // The app reads the questions of open tabs only, and hears of new ones as they're asked. A running session may have
  // asked before this window connected, so the panel reads its questions too, and a reconnect reads them again.
  createEffect(() => {
    const server = builtinServer(ctx)
    if (!server?.connected || index.state.status === "idle") return
    const { form } = server.data.session
    const ids = new Set([...server.data.session.active(), ...form.sessions()])
    untrack(() => ids.forEach((id) => void form.sync(id).catch(() => {})))
  })
  return createMemo(() => {
    const data = builtinServer(ctx)?.data
    if (!data) return new Set<string>()
    const { form } = data.session
    return withParents(
      data,
      form.sessions().filter((id) => form.list(id)?.some((item) => QUESTION_KINDS.has(String(item.metadata?.kind)))),
    )
  })
}
