import { createMemo } from "solid-js"
import type { SessionInfo } from "@opencode/client"
import type { Context } from "@opencode/plugin/gui"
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

/**
 * Sessions that are running, or whose subagents are, as the app's sidebar decides it for root sessions: a running
 * session and every session above it, up to its root. Reactive.
 */
function createWorkingSessions(ctx: Context) {
  return createMemo(() => {
    const working = new Set<string>()
    const data = builtinServer(ctx)?.data
    if (!data) return working
    const busy = (id: string) =>
      data.session.status(id) === "running" || data.session.pending.list(id).some((item) => item.type !== "synthetic")
    const add = (id: string) => {
      for (let current: string | undefined = id; current && !working.has(current); ) {
        working.add(current)
        current = (data.session.get(current) as SessionInfo | undefined)?.parentID
      }
    }
    for (const info of data.session.list()) if (busy(info.id)) add(info.id)
    for (const id of data.session.active()) add(id)
    return working
  })
}
