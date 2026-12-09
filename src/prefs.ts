import { Schema } from "effect"
import type { Persisted } from "@opencode/plugin/gui"

const ServerPrefsSchema = Schema.Struct({
  /** Collapsed group paths, and `UNGROUPED` for the Ungrouped section. */
  collapsed: Schema.Array(Schema.String),
  /** Sessions the user marked unread here. Opening one clears its mark. */
  unread: Schema.Array(Schema.String),
})

export const PrefsSchema = Schema.Struct({
  /** Empty groups kept in the desktop app before groups moved to the server part; imported there once, then cleared. */
  groups: Schema.Array(Schema.String),
  /** The app's own server's collapsed group paths, and `UNGROUPED` for its Ungrouped section. */
  collapsed: Schema.Array(Schema.String),
  showArchived: Schema.Boolean,
  /** Sessions of the app's own server the user marked unread here. Opening one clears its mark. */
  unread: Schema.Array(Schema.String),
  /** Every other server's collapsed groups and unread marks, by server id. */
  servers: Schema.Record(Schema.String, ServerPrefsSchema),
  /** Server sections shown collapsed, by server id, while the panel lists more than one server. */
  collapsedServers: Schema.Array(Schema.String),
  /** The empty groups, as stored before groups were called folders; `migratePrefs` moves them to `groups`. */
  folders: Schema.optional(Schema.Array(Schema.String)),
})

export type Prefs = typeof PrefsSchema.Type

export type PrefsStore = Persisted<Prefs, Prefs>

export const initialPrefs: Prefs = {
  groups: [],
  collapsed: [],
  showArchived: false,
  unread: [],
  servers: {},
  collapsedServers: [],
}

/** Where the prefs were kept before the plugin was renamed from session folders to session groups. */
export const LEGACY_PREFS_KEY = "plugin.session-folders.prefs"

/** The Ungrouped section's key in `collapsed`; no group path can contain a NUL. */
export const UNGROUPED = "\u0000ungrouped"

const LEGACY_UNGROUPED = "\u0000unfiled"

/** Moves prefs imported from before the rename into their current fields. */
export function migratePrefs(prefs: PrefsStore) {
  const { folders, collapsed } = prefs.value
  if (folders === undefined && !collapsed.includes(LEGACY_UNGROUPED)) return
  prefs.update((draft) => {
    draft.groups = [...new Set([...draft.groups, ...(draft.folders ?? [])])]
    draft.collapsed = draft.collapsed.map((key) => (key === LEGACY_UNGROUPED ? UNGROUPED : key))
    delete draft.folders
  })
}

/** One server's collapsed groups and unread marks. */
export interface ServerPrefs {
  /** Reactive. */
  collapsed(): readonly string[]
  /** Reactive. */
  unread(): readonly string[]
  update(mutate: (draft: { collapsed: string[]; unread: string[] }) => void): void
}

const NONE: readonly string[] = []

/**
 * The server's collapsed groups and unread marks. The app's own server keeps them where they were kept before the
 * panel listed other servers.
 */
export function serverPrefs(prefs: PrefsStore, server: string, builtin: boolean): ServerPrefs {
  if (builtin)
    return {
      collapsed: () => prefs.value.collapsed,
      unread: () => prefs.value.unread,
      update(mutate) {
        prefs.update((draft) => {
          mutate(draft)
        })
      },
    }
  return {
    collapsed: () => prefs.value.servers[server]?.collapsed ?? NONE,
    unread: () => prefs.value.servers[server]?.unread ?? NONE,
    update(mutate) {
      prefs.update((draft) => {
        const entry = (draft.servers[server] ??= { collapsed: [], unread: [] })
        mutate(entry)
        if (entry.collapsed.length === 0 && entry.unread.length === 0) delete draft.servers[server]
      })
    },
  }
}
