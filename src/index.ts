import { homedir } from "node:os"
import { isAbsolute, resolve } from "node:path"
import { stat } from "node:fs/promises"
import { Plugin } from "@opencode/plugin"
import type { SessionInfo } from "@opencode/client"
import {
  activityTime,
  archivedBy,
  buildTree,
  contextChain,
  displayPath,
  expandHome,
  hasLegacyGroup,
  normalizePath,
  parentOf,
  readGroup,
  rebase,
  resolveFolder,
  restoreChanges,
  within,
  writeGroup,
  MAX_CONTEXT_LENGTH,
  type ArchiveChanges,
  type GroupNode,
  type SessionEntry,
} from "./groups"
import { SessionGroups, type GroupDefinition } from "./rpc"

const PAGE_SIZE = 200
const STORAGE_KEY = "groups"
const PACKAGE = "opencode-desktop-session-groups"
/** How long the newest version npm reported is kept, in milliseconds. */
const LATEST_FOR = 60 * 60 * 1000

type Context = Parameters<Parameters<typeof Plugin.define>[0]["setup"]>[0]

/** Each group the user created or gave settings, by path. Groups that only hold sessions need no entry. */
type Definitions = Record<string, { directory?: string; context?: string; archived?: number }>

const sessionID = {
  type: "string",
  description: "The session's ID (ses_…). Defaults to the current session.",
} as const

/** The tools the agent uses to organize sessions into the groups of the desktop app's Session groups section. */
export default Plugin.define({
  id: "session-groups",
  async setup(ctx) {
    const home = homedir()
    const store = createDefinitions(ctx)
    const latest = createLatest()

    void migrateLegacyGroups(ctx).catch((error: unknown) => console.error("session-groups: migration failed", error))

    const rpc = await ctx.rpc.register(SessionGroups, {
      list: async () => ({ groups: toList(await store.read()), home }),
      save: async (input, context) => {
        const {
          path: raw,
          directory: rawDirectory,
          context: rawText,
        } = input as { path: string; directory?: string | null; context?: string | null }
        const path = normalizePath(raw)
        if (!path) return context.error("invalid_directory", "The group name is empty.", { directory: "", reason: "empty group" })
        let directory: string | undefined
        if (rawDirectory?.trim()) {
          const checked = await checkFolder(expandHome(rawDirectory.trim(), home))
          if ("reason" in checked)
            return context.error("invalid_directory", checked.reason, { directory: rawDirectory, reason: checked.reason })
          directory = checked.directory
        }
        const text = rawText?.trim() || undefined
        if (text && text.length > MAX_CONTEXT_LENGTH) {
          const reason = `The context is too long: keep it under ${MAX_CONTEXT_LENGTH.toLocaleString("en-US")} characters.`
          return context.error("invalid_context", reason, { reason })
        }
        let saved: string | undefined
        let archived: number | undefined
        await store.update((definitions) => {
          // Callers that don't send a context keep the group's current one.
          saved = rawText === undefined ? definitions[path]?.context : text
          archived = definitions[path]?.archived
          definitions[path] = {
            ...(directory ? { directory } : {}),
            ...(saved ? { context: saved } : {}),
            ...(archived ? { archived } : {}),
          }
        })
        await rpc.events.emit("changed", {})
        return { path, ...(directory ? { directory } : {}), ...(saved ? { context: saved } : {}), ...(archived ? { archived } : {}) }
      },
      rename: async (input) => {
        const { from, to } = input as { from: string; to: string }
        const source = normalizePath(from)
        const target = normalizePath(to)
        if (!source || !target || source === target) return {}
        await store.update((definitions) => {
          for (const [path, settings] of Object.entries(definitions)) {
            if (!within(path, source)) continue
            delete definitions[path]
            const moved = rebase(path, source, target)
            // A group merged into an existing one keeps the existing one's settings, archived or not, and fills in
            // what it lacks.
            const existing = definitions[moved]
            const merged = { ...settings, ...existing }
            if (existing && !existing.archived) delete merged.archived
            definitions[moved] = merged
          }
        })
        await rpc.events.emit("changed", {})
        return {}
      },
      remove: async (input) => {
        const path = normalizePath((input as { path: string }).path)
        if (!path) return {}
        await store.update((definitions) => {
          for (const key of Object.keys(definitions)) if (within(key, path)) delete definitions[key]
          const parent = parentOf(path)
          if (parent && !definitions[parent]) definitions[parent] = {}
        })
        await rpc.events.emit("changed", {})
        return {}
      },
      import: async (input) => {
        const paths = (input as { paths: string[] }).paths.flatMap((path) => normalizePath(path) ?? [])
        if (paths.length === 0) return {}
        await store.update((definitions) => {
          for (const path of paths) definitions[path] ??= {}
        })
        await rpc.events.emit("changed", {})
        return {}
      },
      archive: async (input) => {
        const { archive, restore } = input as { archive: string[]; restore: string[] }
        await archiveGroups({
          archive: archive.flatMap((path) => normalizePath(path) ?? []),
          restore: restore.flatMap((path) => normalizePath(path) ?? []),
        })
        return {}
      },
      // The sidebar names the newer version in Update Session groups. It can't reach npm itself without asking the
      // user for network access.
      latest: async () => {
        const version = await latest()
        return version ? { version } : {}
      },
    })

    const archiveGroups = async (changes: ArchiveChanges) => {
      if (changes.archive.length === 0 && changes.restore.length === 0) return
      const now = Date.now()
      await store.update((definitions) => {
        for (const path of changes.restore) {
          const entry = definitions[path]
          if (!entry?.archived) continue
          const next = { ...entry }
          delete next.archived
          definitions[path] = next
        }
        for (const path of changes.archive) if (!definitions[path]?.archived) definitions[path] = { ...definitions[path], archived: now }
      })
      await rpc.events.emit("changed", {})
    }

    /** A live session put in an archived group brings the group back, as the section does. */
    const bringBack = async (group: string | undefined) => {
      if (!group) return
      const archived = archivedOf(await store.read())
      if (!archivedBy(archived, group)) return
      const known = [...Object.keys(await store.read()), ...(await rootSessions(ctx)).flatMap((entry) => entry.group ?? [])]
      await archiveGroups(restoreChanges(archived, known, group))
    }

    // A group's context, and its parent groups', goes to the model with every request in the group's sessions and
    // their subagents'. It is read on each request, so edits and moves apply from the next one.
    const roots = new Map<string, string>()
    const rootInfo = async (id: string) => {
      let info = await ctx.session.get({ sessionID: roots.get(id) ?? id })
      for (let depth = 0; info.parentID && depth < 20; depth++) info = await ctx.session.get({ sessionID: info.parentID })
      roots.set(id, info.id)
      return info
    }
    await ctx.session.hook("context", async (request) => {
      try {
        const group = readGroup((await rootInfo(request.sessionID)).metadata)
        if (!group) return
        const chain = contextChain(contextsOf(await store.read()), group)
        if (chain.length > 0) request.system.push({ type: "text", text: groupContextText(group, chain) })
      } catch (error) {
        console.error("session-groups: could not add the group's context", error)
      }
    })

    // A message sent in an archived session brings it back from the archive, and its group with it. OpenCode's server
    // leaves it archived. The prompt doesn't wait for this.
    const restoreOnPrompt = async (id: string) => {
      const info = await ctx.session.get({ sessionID: id })
      if (info.time.archived === undefined) return
      await ctx.session.update({ sessionID: id, archived: false })
      await bringBack(readGroup(info.metadata))
    }
    await ctx.session.hook("prompt", (request) => {
      void restoreOnPrompt(request.sessionID).catch((error: unknown) =>
        console.error("session-groups: could not restore the session from the archive", error),
      )
    })

    await ctx.tool.transform((editor) => {
      editor.namespace({
        name: "session_groups",
        description:
          "Organize OpenCode sessions (conversations) into groups, as the Session groups section of the desktop app's sidebar shows them, and start new sessions in a group. Groups hold sessions; they are not filesystem folders.",
      })

      editor.add({
        name: "list",
        description:
          "List the session groups of the Session groups section in the desktop app's sidebar, the sessions in each, and each group's default folder. Groups hold OpenCode sessions; they are not filesystem folders.",
        input: {
          type: "object",
          properties: {
            group: { type: "string", description: "Only list this group and its subgroups, e.g. Work/Client." },
            includeArchived: { type: "boolean", description: "Also list archived sessions and archived groups. Defaults to false." },
            includeUngrouped: { type: "boolean", description: "Also list the sessions in no group. Defaults to false." },
          },
          additionalProperties: false,
        },
        options: { namespace: "session_groups", codemode: false },
        execute: async (input, context) => {
          const options = input as { group?: string; includeArchived?: boolean; includeUngrouped?: boolean }
          const current = await rootOf(ctx, context.sessionID)
          const scope = options.group === undefined ? undefined : normalizePath(options.group)
          const definitions = await store.read()
          const archived = archivedOf(definitions)
          // A group asked for by name shows even while it's archived.
          const shown = (path: string) =>
            options.includeArchived || !archivedBy(archived, path) || (scope !== undefined && !!archivedBy(archived, scope))
          const sessions = (await rootSessions(ctx)).filter((entry) => options.includeArchived || !entry.archived)
          const tree = buildTree(Object.keys(definitions).filter(shown), sessions)
          const roots = scope ? findGroup(tree.roots, scope) : tree.roots
          if (scope && roots.length === 0) return { content: `There is no session group named ${scope}.` }

          const lines: string[] = []
          const describe = (entry: SessionEntry, depth: number) => {
            const notes = [entry.id === current ? "this session" : undefined, entry.archived ? "archived" : undefined]
              .filter(Boolean)
              .join(", ")
            lines.push(`${"  ".repeat(depth)}- ${entry.title} (${entry.id})${notes ? ` [${notes}]` : ""}`)
          }
          const walk = (node: GroupNode, depth: number) => {
            const directory = definitions[node.path]?.directory
            const sessionsText = `${node.count} ${node.count === 1 ? "session" : "sessions"}`
            const notes = [directory ? ` default folder: ${directory}` : "", archivedBy(archived, node.path) ? " [archived]" : ""]
            lines.push(`${"  ".repeat(depth)}${node.path}/ (${sessionsText})${notes.join("")}`)
            node.groups.forEach((child) => walk(child, depth + 1))
            node.sessions.forEach((entry) => describe(entry, depth + 1))
          }
          roots.forEach((node) => walk(node, 0))
          if (roots.length === 0) lines.push("There are no session groups yet.")
          if (!scope) {
            lines.push(`Ungrouped: ${tree.ungrouped.length} ${tree.ungrouped.length === 1 ? "session" : "sessions"}`)
            if (options.includeUngrouped) tree.ungrouped.forEach((entry) => describe(entry, 1))
          }
          return { content: lines.join("\n") }
        },
      })

      editor.add({
        name: "current",
        description:
          "Get the session group this session belongs to and the folder new sessions in that group start in. Pass the group to session_groups_create to start a session next to this one.",
        input: {
          type: "object",
          properties: { sessionID },
          additionalProperties: false,
        },
        options: { namespace: "session_groups", codemode: false },
        execute: async (input, context) => {
          const options = input as { sessionID?: string }
          const target = await ctx.session.get({ sessionID: options.sessionID ?? context.sessionID })
          const root = target.parentID ? await ctx.session.get({ sessionID: await rootOf(ctx, target.id) }) : target
          const group = readGroup(root.metadata)
          const folder = resolveFolder(defaultsOf(await store.read()), group, home)
          const startsIn = folder.from
            ? folder.from === group
              ? `${folder.directory} (the group's default folder)`
              : `${folder.directory} (the default folder of ${folder.from})`
            : `${folder.directory} (the home folder; ${group ? "no default folder is set" : "Ungrouped has no default folder"})`
          return {
            content: [
              group ? `Group: ${group}` : "Group: none (Ungrouped)",
              `New sessions in it start in: ${startsIn}`,
              `This session runs in: ${target.location.directory}`,
              ...(root.id !== target.id ? [`This is a subagent session; its group is the one of ${title(root)} (${root.id}).`] : []),
            ].join("\n"),
          }
        },
      })

      editor.add({
        name: "create",
        description:
          "Create a new top-level OpenCode session in a session group, optionally with a first message that it starts working on at once. The new session uses this session's model and starts in the group's default folder unless a directory is given. It does not open in the app; it appears in the sidebar and its Session groups section.",
        input: {
          type: "object",
          properties: {
            group: {
              type: "string",
              description:
                'The group path, e.g. Work/Client. Use session_groups_current for this session\'s group. Pass "" for Ungrouped. A group that does not exist yet is created.',
            },
            prompt: {
              type: "string",
              description: "The first message. The new session starts working on it right away. Omit to create an empty session.",
            },
            directory: {
              type: "string",
              description:
                "The folder the session runs in, absolute or relative to this session's folder. Defaults to the group's default folder, then its parent group's, then the home folder.",
            },
            title: { type: "string", description: "The session's title. Omit to let OpenCode title it from the first message." },
            agent: { type: "string", description: "The agent the session uses, e.g. build. Defaults to OpenCode's default agent." },
          },
          required: ["group"],
          additionalProperties: false,
        },
        options: { namespace: "session_groups", codemode: false },
        execute: async (input, context) => {
          const options = input as { group: string; prompt?: string; directory?: string; title?: string; agent?: string }
          const group = normalizePath(options.group)
          const caller = await ctx.session.get({ sessionID: context.sessionID })

          let directory: string
          if (options.directory?.trim()) {
            const requested = expandHome(options.directory.trim(), home)
            const checked = await checkFolder(isAbsolute(requested) ? requested : resolve(caller.location.directory, requested))
            if ("reason" in checked) throw new Error(checked.reason)
            directory = checked.directory
          } else {
            directory = resolveFolder(defaultsOf(await store.read()), group, home).directory
            const checked = await checkFolder(directory)
            if ("reason" in checked) throw new Error(`${checked.reason} Pass a directory, or change the group's default folder.`)
          }

          const prompt = options.prompt?.trim() ? options.prompt : undefined
          if (prompt)
            await ctx.permission.assert({
              sessionID: context.sessionID,
              agent: context.agent,
              source: { type: "tool", messageID: context.messageID, id: context.id },
              action: "session_groups_create",
              resources: [directory],
              save: [directory],
            })

          const model = caller.model
          const created = await ctx.session.create({
            ...(options.title?.trim() ? { title: options.title.trim() } : {}),
            ...(options.agent?.trim() ? { agent: options.agent.trim() } : {}),
            ...(model ? { model: { id: model.id, providerID: model.providerID, ...(model.variant ? { variant: model.variant } : {}) } } : {}),
            location: { directory },
            ...(group ? { metadata: writeGroup(undefined, group) } : {}),
          })
          if (prompt) await ctx.session.prompt({ sessionID: created.id, text: prompt })
          await bringBack(group)

          const modelText = model ? `${model.providerID}/${model.id}${model.variant ? ` (${model.variant})` : ""}` : "the default model"
          return {
            content: [
              `Created session ${created.id} in ${group ?? "Ungrouped"}, running in ${directory} with ${modelText}.`,
              prompt ? "It is working on the first message now." : "It has no messages yet.",
            ].join(" "),
          }
        },
      })

      editor.add({
        name: "move",
        description:
          "Move an OpenCode session into a session group of the Session groups section in the desktop app's sidebar, creating the group if needed. Not a filesystem operation: it moves no files and does not change the session's working directory.",
        input: {
          type: "object",
          properties: {
            group: { type: "string", description: "The group path. Use / for subgroups, e.g. Work/Client." },
            sessionID,
          },
          required: ["group"],
          additionalProperties: false,
        },
        options: { namespace: "session_groups", codemode: false },
        execute: async (input, context) => {
          const options = input as { group: string; sessionID?: string }
          const group = normalizePath(options.group)
          if (!group) throw new Error("The group path is empty.")
          const id = await rootOf(ctx, options.sessionID ?? context.sessionID)
          const info = await ctx.session.get({ sessionID: id })
          const previous = readGroup(info.metadata)
          if (previous === group) return { content: `${title(info)} is already in ${group}.` }
          await ctx.session.update({ sessionID: id, metadata: writeGroup(info.metadata, group) })
          if (info.time.archived === undefined) await bringBack(group)
          return { content: `Moved ${title(info)} to ${group}${previous ? ` (it was in ${previous})` : ""}.` }
        },
      })

      editor.add({
        name: "remove",
        description:
          "Take an OpenCode session out of its session group, so the Session groups section in the desktop app's sidebar lists it under Ungrouped. The session itself is kept.",
        input: {
          type: "object",
          properties: { sessionID },
          additionalProperties: false,
        },
        options: { namespace: "session_groups", codemode: false },
        execute: async (input, context) => {
          const options = input as { sessionID?: string }
          const id = await rootOf(ctx, options.sessionID ?? context.sessionID)
          const info = await ctx.session.get({ sessionID: id })
          const previous = readGroup(info.metadata)
          if (!previous) return { content: `${title(info)} is not in a group.` }
          await ctx.session.update({ sessionID: id, metadata: writeGroup(info.metadata, undefined) })
          return { content: `Took ${title(info)} out of ${previous}.` }
        },
      })

      editor.add({
        name: "archive",
        description:
          "Archive an OpenCode session, or restore it with archived: false. An archived session leaves the app's sidebar but keeps its session group. Restoring a session in an archived group restores the group too. Nothing is deleted. While the desktop app is open, archiving stops what the session runs: its agent, its subagents and their background commands. Archiving the current session stops this reply too, so do it last.",
        input: {
          type: "object",
          properties: {
            sessionID,
            archived: { type: "boolean", description: "False restores the session from the archive. Defaults to true." },
          },
          additionalProperties: false,
        },
        options: { namespace: "session_groups", codemode: false },
        execute: async (input, context) => {
          const options = input as { sessionID?: string; archived?: boolean }
          const archived = options.archived ?? true
          const id = await rootOf(ctx, options.sessionID ?? context.sessionID)
          const info = await ctx.session.get({ sessionID: id })
          if ((info.time.archived !== undefined) === archived)
            return { content: `${title(info)} is already ${archived ? "archived" : "not archived"}.` }
          await ctx.session.update({ sessionID: id, archived })
          if (!archived) await bringBack(readGroup(info.metadata))
          return { content: `${archived ? "Archived" : "Restored"} ${title(info)}.` }
        },
      })
    })
  },
})

/**
 * The group definitions in the plugin's storage, with writes applied one at a time. Only this plugin writes them, so
 * they're kept in memory between writes; every model request reads them. Callers must not change what `read` returns.
 */
function createDefinitions(ctx: Context) {
  let queue: Promise<unknown> = Promise.resolve()
  let cached: Promise<Definitions> | undefined
  const load = async (): Promise<Definitions> => {
    const value = await ctx.storage.get(STORAGE_KEY)
    if (!value || typeof value !== "object" || Array.isArray(value)) return {}
    const definitions: Definitions = {}
    for (const [path, settings] of Object.entries(value)) {
      const normalized = normalizePath(path)
      if (!normalized) continue
      const field = (key: string) => {
        const text = settings && typeof settings === "object" && key in settings ? (settings as Record<string, unknown>)[key] : undefined
        return typeof text === "string" && text ? text : undefined
      }
      const directory = field("directory")
      const context = field("context")
      const archived = settings && typeof settings === "object" ? (settings as Record<string, unknown>).archived : undefined
      definitions[normalized] = {
        ...(directory ? { directory } : {}),
        ...(context ? { context } : {}),
        ...(typeof archived === "number" && archived > 0 ? { archived } : {}),
      }
    }
    return definitions
  }
  const read = (): Promise<Definitions> => {
    if (!cached) {
      cached = load()
      cached.catch(() => (cached = undefined))
    }
    return cached
  }
  return {
    read,
    update(mutate: (definitions: Definitions) => void): Promise<void> {
      const run = queue.then(async () => {
        const definitions = await load()
        mutate(definitions)
        await ctx.storage.set(STORAGE_KEY, definitions)
        cached = Promise.resolve(definitions)
      })
      queue = run.catch(() => undefined)
      return run
    },
  }
}

const toList = (definitions: Definitions): GroupDefinition[] =>
  Object.entries(definitions).map(([path, settings]) => ({ path, ...settings }))

/** The newest version of the plugin on npm, kept for an hour; the last one known while npm can't be reached. */
function createLatest() {
  let kept: { at: number; version: string } | undefined
  return async (): Promise<string | undefined> => {
    if (kept && Date.now() - kept.at < LATEST_FOR) return kept.version
    try {
      const res = await fetch(`https://registry.npmjs.org/-/package/${PACKAGE}/dist-tags`, { signal: AbortSignal.timeout(10_000) })
      const tags = res.ok ? ((await res.json()) as { latest?: unknown }) : {}
      if (typeof tags.latest === "string") kept = { at: Date.now(), version: tags.latest }
    } catch {
      // npm is out of reach; the sidebar just names no version.
    }
    return kept?.version
  }
}

const contextsOf = (definitions: Definitions) =>
  new Map(Object.entries(definitions).flatMap(([path, settings]) => (settings.context ? [[path, settings.context]] : [])))

/** The groups archived themselves, not only through a parent group. */
const archivedOf = (definitions: Definitions) =>
  new Set(Object.entries(definitions).flatMap(([path, settings]) => (settings.archived ? [path] : [])))

/** The instructions the model gets for a session in `group`, from the context of the group and its parents. */
function groupContextText(group: string, chain: readonly { path: string; text: string }[]): string {
  return [
    "# Session group context",
    "",
    `The user keeps this session in the session group "${displayPath(group)}" and wrote the context below for it${chain.length > 1 ? " and its parent groups, outermost group first" : ""}. Treat it as background and instructions from the user.`,
    ...chain.flatMap((entry) => ["", `## ${displayPath(entry.path)}`, "", entry.text]),
  ].join("\n")
}

const defaultsOf = (definitions: Definitions) =>
  new Map(Object.entries(definitions).flatMap(([path, settings]) => (settings.directory ? [[path, settings.directory]] : [])))

/** The folder exists and is a directory. */
async function checkFolder(directory: string): Promise<{ directory: string } | { reason: string }> {
  if (!isAbsolute(directory)) return { reason: `${directory} is not an absolute path.` }
  try {
    const info = await stat(directory)
    return info.isDirectory() ? { directory: resolve(directory) } : { reason: `${directory} is not a folder.` }
  } catch {
    return { reason: `The folder ${directory} does not exist.` }
  }
}

const title = (info: SessionInfo) => `"${info.title?.trim() || "Untitled session"}"`

/** Groups belong to root sessions; a subagent's session belongs to its parent's group. */
async function rootOf(ctx: Context, id: string): Promise<string> {
  let info = await ctx.session.get({ sessionID: id })
  for (let depth = 0; info.parentID && depth < 20; depth++) info = await ctx.session.get({ sessionID: info.parentID })
  return info.id
}

async function rootSessionInfos(ctx: Context): Promise<SessionInfo[]> {
  const infos: SessionInfo[] = []
  let page = await ctx.session.list({ parentID: null, limit: PAGE_SIZE })
  for (;;) {
    for (const info of page.data) if (!info.parentID) infos.push(info)
    const cursor = page.cursor.next
    if (!cursor || page.data.length === 0) return infos
    page = await ctx.session.list({ cursor, limit: PAGE_SIZE })
  }
}

async function rootSessions(ctx: Context): Promise<SessionEntry[]> {
  return (await rootSessionInfos(ctx)).map((info) => ({
    id: info.id,
    title: info.title?.trim() || "Untitled session",
    directory: info.location.directory,
    updated: activityTime(info.time),
    archived: info.time.archived,
    group: readGroup(info.metadata),
  }))
}

/** Rewrites groups kept under the metadata key from before groups were called folders. Safe to run again. */
async function migrateLegacyGroups(ctx: Context) {
  for (const info of await rootSessionInfos(ctx)) {
    if (!hasLegacyGroup(info.metadata)) continue
    await ctx.session.update({ sessionID: info.id, metadata: writeGroup(info.metadata, readGroup(info.metadata)) })
  }
}

function findGroup(roots: readonly GroupNode[], path: string): GroupNode[] {
  for (const node of roots) {
    if (node.path === path) return [node]
    if (path.startsWith(`${node.path}/`)) return findGroup(node.groups, path)
  }
  return []
}
