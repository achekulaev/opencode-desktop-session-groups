import { withAncestors } from "../groups"

/** How long ago something last happened: "now", or minutes, hours, days or weeks, such as "5m" or "2w". */
export type Ago = "now" | `${number}${"m" | "h" | "d" | "w"}`

/**
 * How a session's last run went, as its row shows it:
 * - `read`, the default: it finished, and you've seen it.
 * - `unread`: it finished since you last opened it. A dot, and a bold title.
 * - `failed`: unread, and its last run failed. A red dot.
 * - `running`: it's working now. A spinner, and a shimmering title.
 * - `asking`: it's waiting for your answer to a question. A question mark, and a bold title.
 */
export type DemoState = "read" | "unread" | "failed" | "running" | "asking"

export interface DemoGroup {
  readonly path: string
  /** Where its new sessions start; `~` is the world's home folder. */
  readonly directory?: string
  readonly context?: string
}

export interface DemoSubagent {
  readonly title: string
  readonly ago: Ago
  readonly running?: boolean
  /** Waiting for your answer to a question, which marks every session above it too. */
  readonly asking?: boolean
  /** Listed oldest first. */
  readonly subagents?: readonly DemoSubagent[]
}

export interface DemoSession {
  readonly title: string
  /** Its group's path. Without one, it's in Ungrouped. */
  readonly group?: string
  readonly ago: Ago
  readonly state?: DemoState
  readonly archived?: boolean
  /** The folder it runs in, which search shows. Defaults to where new sessions in its group start. */
  readonly directory?: string
  /** Listed oldest first. */
  readonly subagents?: readonly DemoSubagent[]
}

/** Made-up groups and sessions. */
export interface DemoWorld {
  /** The made-up user's home folder. */
  readonly home: string
  /** Groups with a default folder or context, and empty ones. Groups that only hold sessions need no entry. */
  readonly groups: readonly DemoGroup[]
  readonly sessions: readonly DemoSession[]
}

/** A world, and how the panel shows it for one screenshot. Sessions and subagents are named by their titles. */
export interface Scene {
  /** What `DEMO_SCENE` picks the scene by. */
  readonly id: string
  readonly title: string
  readonly description: string
  readonly world: DemoWorld
  /** The session or subagent you're reading, which the panel highlights. */
  readonly current: string
  /** Groups shown collapsed, by path. */
  readonly collapsed?: readonly string[]
  readonly ungroupedCollapsed?: boolean
  /** Sessions and subagents whose subagents show. */
  readonly expanded?: readonly string[]
  readonly showArchived?: boolean
  /** Typed into the search field. */
  readonly query?: string
}

const UNITS = { m: 60_000, h: 3_600_000, d: 86_400_000, w: 604_800_000 }

/** How many milliseconds ago. */
export const agoMs = (ago: Ago) =>
  ago === "now" ? 10_000 : Number(ago.slice(0, -1)) * UNITS[ago.slice(-1) as keyof typeof UNITS]

/** What's wrong with the scene, such as a title that names no session. Empty when nothing is. */
export function sceneProblems(scene: Scene): string[] {
  const problems: string[] = []
  const titles = new Set<string>()
  const parents = new Set<string>()
  const visit = (title: string, subagents: readonly DemoSubagent[] | undefined) => {
    if (titles.has(title)) problems.push(`two sessions are titled "${title}"`)
    titles.add(title)
    if (subagents?.length) parents.add(title)
    subagents?.forEach((subagent) => visit(subagent.title, subagent.subagents))
  }
  scene.world.sessions.forEach((session) => visit(session.title, session.subagents))
  const groups = withAncestors([
    ...scene.world.groups.map((group) => group.path),
    ...scene.world.sessions.flatMap((session) => (session.group ? [session.group] : [])),
  ])
  if (!titles.has(scene.current)) problems.push(`current: no session is titled "${scene.current}"`)
  for (const title of scene.expanded ?? [])
    if (!parents.has(title)) problems.push(`expanded: no session titled "${title}" has subagents`)
  for (const path of scene.collapsed ?? []) if (!groups.has(path)) problems.push(`collapsed: there is no group ${path}`)
  return problems.map((problem) => `${scene.id}: ${problem}`)
}
