import type { SessionMetadata } from "@opencode/client"

/** The session metadata key that holds a session's group: `{ "session-groups": { "group": "Work/Client" } }`. */
export const METADATA_KEY = "session-groups"

/** Where the plugin kept a session's group before groups were called folders: `{ "folder": "…" }`. */
const LEGACY_METADATA_KEY = "session-folders"

export interface SessionEntry {
  readonly id: string
  readonly title: string
  readonly directory: string
  /** The last activity: a run starting or finishing, else creation. See `activityTime`. */
  readonly updated: number
  readonly archived?: number
  /** When the session last went idle, and the idle time the user last saw. */
  readonly idle?: number
  readonly viewed?: number
  /** The last run failed. */
  readonly failed?: boolean
  /** Nothing happened in it yet: it never ran, and it's not a fork of another session. */
  readonly empty?: boolean
  /** The model the session last used. */
  readonly model?: { readonly providerID: string; readonly id: string; readonly variant?: string }
  readonly group?: string
}

/** Finished since the user last looked at it, as the app decides it. */
export const isUnread = (entry: SessionEntry) => entry.idle !== undefined && (entry.viewed === undefined || entry.idle > entry.viewed)

/**
 * When a session last did something: a run started or finished, else when it was created. The server's own
 * `updated` time also moves for background changes, such as the app rewriting a session's browser permissions,
 * renames and group moves.
 */
export const activityTime = (time: { created: number; busy?: number; idle?: number }) =>
  Math.max(time.busy ?? 0, time.idle ?? 0) || time.created

export interface GroupNode {
  readonly path: string
  readonly name: string
  readonly groups: GroupNode[]
  readonly sessions: SessionEntry[]
  /** Sessions in this group and every subgroup under it. */
  count: number
}

export interface GroupTree {
  readonly roots: GroupNode[]
  readonly ungrouped: SessionEntry[]
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" })

export const compareNames = (a: string, b: string) => collator.compare(a, b)

/** Trims each `/`-separated segment and drops empty ones; undefined when nothing is left. */
export function normalizePath(input: string): string | undefined {
  const parts = input
    .split("/")
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
  return parts.length > 0 ? parts.join("/") : undefined
}

export function parentOf(path: string): string | undefined {
  const index = path.lastIndexOf("/")
  return index < 0 ? undefined : path.slice(0, index)
}

export const nameOf = (path: string) => path.slice(path.lastIndexOf("/") + 1)

export const joinPath = (parent: string | undefined, name: string) => (parent ? `${parent}/${name}` : name)

/** The path is the root itself or a subgroup under it. */
export const within = (path: string, root: string) => path === root || path.startsWith(`${root}/`)

/** Moves a path that is `within(path, from)` under `to`. */
export const rebase = (path: string, from: string, to: string) => to + path.slice(from.length)

export const displayPath = (path: string) => path.split("/").join(" / ")

/** A folder with the user's home shown as `~`. */
export const shortFolder = (directory: string, home: string | undefined) =>
  home && (directory === home || directory.startsWith(`${home}/`)) ? `~${directory.slice(home.length)}` : directory

/** An error's message. The server's API and RPC calls reject with plain `{ message }` objects, not `Error`s. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message
  const text = error && typeof error === "object" ? (error as { message?: unknown }).message : undefined
  return typeof text === "string" ? text : String(error)
}

/** Expands a leading `~` to the user's home folder. */
export const expandHome = (directory: string, home: string) =>
  directory === "~" ? home : directory.startsWith("~/") ? `${home}${directory.slice(1)}` : directory

/**
 * Where a new session in a group starts: the group's default folder, else its nearest parent group's, else the
 * user's home folder. Ungrouped (`undefined`) always starts at home.
 */
export function resolveFolder(
  defaults: ReadonlyMap<string, string>,
  group: string | undefined,
  home: string,
): { readonly directory: string; readonly from?: string } {
  for (let current = group; current; current = parentOf(current)) {
    const directory = defaults.get(current)
    if (directory) return { directory, from: current }
  }
  return { directory: home }
}

/** The most text a group's context may hold. */
export const MAX_CONTEXT_LENGTH = 100_000

/** The context the group and its parent groups give their sessions, outermost group first. */
export function contextChain(
  contexts: ReadonlyMap<string, string>,
  group: string | undefined,
): { readonly path: string; readonly text: string }[] {
  const chain: { path: string; text: string }[] = []
  for (let current = group; current; current = parentOf(current)) {
    const text = contexts.get(current)
    if (text) chain.unshift({ path: current, text })
  }
  return chain
}

/** Every path with all of its ancestors. */
export function withAncestors(paths: Iterable<string>): Set<string> {
  const all = new Set<string>()
  for (const path of paths) {
    let current: string | undefined = path
    while (current && !all.has(current)) {
      all.add(current)
      current = parentOf(current)
    }
  }
  return all
}

/** The archived group that hides the path: the outermost of the path and its parent groups that's archived. */
export function archivedBy(archived: ReadonlySet<string>, path: string): string | undefined {
  let found: string | undefined
  for (let current: string | undefined = path; current; current = parentOf(current)) if (archived.has(current)) found = current
  return found
}

/** Archive marks to set and to clear, by group path. */
export interface ArchiveChanges {
  readonly archive: readonly string[]
  readonly restore: readonly string[]
}

/**
 * What brings a group back from the archive: clearing its own mark and its parent groups'. A parent group that comes
 * back this way keeps its other subgroups archived, so only the path and the groups above it show again. `known` is
 * every group there is.
 */
export function restoreChanges(archived: ReadonlySet<string>, known: Iterable<string>, path: string): ArchiveChanges {
  const all = withAncestors(known)
  const line = withAncestors([path])
  const archive: string[] = []
  const restore: string[] = []
  for (const group of line) {
    if (!archived.has(group)) continue
    restore.push(group)
    if (group === path) continue
    for (const child of all) if (parentOf(child) === group && !line.has(child) && !archived.has(child)) archive.push(child)
  }
  return { archive, restore }
}

const field = (metadata: unknown, key: string, name: string): string | undefined => {
  if (!metadata || typeof metadata !== "object") return undefined
  const value = (metadata as Record<string, unknown>)[key]
  if (!value || typeof value !== "object") return undefined
  const path = (value as Record<string, unknown>)[name]
  return typeof path === "string" ? normalizePath(path) : undefined
}

/** The session's group, also from where it was kept before groups were called folders. */
export const readGroup = (metadata: unknown): string | undefined =>
  field(metadata, METADATA_KEY, "group") ?? field(metadata, LEGACY_METADATA_KEY, "folder")

/** The metadata still keeps the group where it was kept before groups were called folders. */
export const hasLegacyGroup = (metadata: unknown) =>
  !!metadata && typeof metadata === "object" && LEGACY_METADATA_KEY in metadata

/** The session's metadata with its group set, or removed when `group` is undefined. Other keys are kept. */
export function writeGroup(metadata: SessionMetadata | undefined, group: string | undefined): SessionMetadata {
  const next: SessionMetadata = { ...metadata }
  delete next[LEGACY_METADATA_KEY]
  if (group) next[METADATA_KEY] = { group }
  else delete next[METADATA_KEY]
  return next
}

/**
 * Builds the group tree from the known group paths and the sessions to show. With `prune`, groups that hold no
 * session are dropped unless `keep` says otherwise, as while searching. Sessions sort by `rank`, lowest first, then
 * by their last activity, newest first.
 */
export function buildTree(
  groupPaths: Iterable<string>,
  sessions: readonly SessionEntry[],
  options: { prune?: boolean; keep?: (path: string) => boolean; rank?: (session: SessionEntry) => number } = {},
): GroupTree {
  const nodes = new Map<string, GroupNode>()
  const paths = withAncestors([...groupPaths, ...sessions.flatMap((session) => (session.group ? [session.group] : []))])
  for (const path of paths) nodes.set(path, { path, name: nameOf(path), groups: [], sessions: [], count: 0 })

  const roots: GroupNode[] = []
  for (const node of nodes.values()) {
    const parent = parentOf(node.path)
    const parentNode = parent ? nodes.get(parent) : undefined
    if (parentNode) parentNode.groups.push(node)
    else roots.push(node)
  }

  const ungrouped: SessionEntry[] = []
  for (const session of sessions) {
    const node = session.group ? nodes.get(session.group) : undefined
    if (node) node.sessions.push(session)
    else ungrouped.push(session)
  }

  const ranks = new Map(sessions.map((session) => [session.id, options.rank?.(session) ?? 0]))
  const byOrder = (a: SessionEntry, b: SessionEntry) => ranks.get(a.id)! - ranks.get(b.id)! || b.updated - a.updated
  const finish = (list: GroupNode[]): GroupNode[] => {
    for (const node of list) {
      const kept = finish(node.groups)
      node.groups.splice(0, node.groups.length, ...kept)
      node.sessions.sort(byOrder)
      node.count = node.sessions.length + node.groups.reduce((sum, child) => sum + child.count, 0)
    }
    list.sort((a, b) => compareNames(a.name, b.name))
    if (!options.prune) return list
    return list.filter((node) => node.count > 0 || options.keep?.(node.path) || node.groups.length > 0)
  }

  ungrouped.sort(byOrder)
  return { roots: finish(roots), ungrouped }
}
