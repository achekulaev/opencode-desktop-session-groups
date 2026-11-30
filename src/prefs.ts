import { Schema } from "effect"
import type { Persisted } from "@opencode/plugin/gui"

export const PrefsSchema = Schema.Struct({
  /** Empty groups kept in the desktop app before groups moved to the server part; imported there once, then cleared. */
  groups: Schema.Array(Schema.String),
  /** Collapsed group paths, and `UNGROUPED` for the Ungrouped section. */
  collapsed: Schema.Array(Schema.String),
  showArchived: Schema.Boolean,
  /** Sessions the user marked unread here. Opening one clears its mark. */
  unread: Schema.Array(Schema.String),
  /** The empty groups, as stored before groups were called folders; `migratePrefs` moves them to `groups`. */
  folders: Schema.optional(Schema.Array(Schema.String)),
})

export type Prefs = typeof PrefsSchema.Type

export type PrefsStore = Persisted<Prefs, Prefs>

export const initialPrefs: Prefs = { groups: [], collapsed: [], showArchived: false, unread: [] }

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
