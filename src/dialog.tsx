import { Show, createSignal, onCleanup } from "solid-js"
import type { Context } from "@opencode/plugin/gui"
import { displayPath, errorMessage, joinPath, MAX_CONTEXT_LENGTH, nameOf, normalizePath, shortFolder } from "./groups"

export interface GroupDialogOptions {
  readonly title: string
  /** The group the new or edited group sits in. */
  readonly parent?: string
  readonly name: string
  readonly directory: string
  readonly context: string
  /** The name may hold `/` to make subgroups, as when creating a group. */
  readonly nested: boolean
  readonly submit: string
  /** The edited group's path; undefined when creating one. */
  readonly current?: string
  /** Saves the group. Throw to keep the dialog open with the error's message; an empty message shows none. */
  save(input: { path: string; directory: string | undefined; context: string | undefined }): Promise<void>
}

/** Opens the dialog that names a group and sets its default folder and context. Resolves once the dialog closes. */
export function createGroupDialog(
  ctx: Context,
  context: {
    /** Where sessions start when the group sets no folder: its parent's chain, else home. */
    inherited(parent: string | undefined): { directory: string; from?: string } | undefined
    /** The context the group's parents give its sessions, outermost first. */
    contexts(parent: string | undefined): readonly { path: string; text: string }[]
    home(): string | undefined
    exists(path: string): boolean
    /** The folder picker can choose the server's folders: its paths are this machine's. */
    browsable(): boolean
  },
) {
  const ui = ctx.ui

  return (options: GroupDialogOptions) =>
    new Promise<void>((resolve) => {
      ctx.dialogs.open((dialog) => <GroupDialog dialog={dialog} options={options} onClosed={resolve} />)
    })

  function GroupDialog(props: { dialog: { close(): void }; options: GroupDialogOptions; onClosed(): void }) {
    onCleanup(() => props.onClosed())
    const home = context.home()
    const [name, setName] = createSignal(props.options.name)
    const [directory, setDirectory] = createSignal(shortFolder(props.options.directory, home))
    const [text, setText] = createSignal(props.options.context)
    const [error, setError] = createSignal<string>()
    const [busy, setBusy] = createSignal(false)

    const inherited = () => {
      const folder = context.inherited(props.options.parent)
      if (!folder) return "the home folder"
      const shown = shortFolder(folder.directory, home)
      return folder.from ? `${shown}, from ${nameOf(folder.from)}` : `${shown}, the home folder`
    }

    const inheritedContext = () => {
      const chain = context.contexts(props.options.parent)
      if (chain.length === 0) return ""
      return ` It comes after the context of ${chain.map((entry) => displayPath(entry.path)).join(", then ")}.`
    }

    const pathOf = (): string | { error: string } => {
      const raw = name().trim()
      if (!raw) return { error: "Give the group a name." }
      if (!props.options.nested && raw.includes("/")) return { error: "A group name can't contain /." }
      const path = normalizePath(joinPath(props.options.parent, raw))
      if (!path) return { error: "Give the group a name." }
      if (!props.options.current && context.exists(path)) return { error: `A group named ${nameOf(path)} already exists.` }
      return path
    }

    const submit = async () => {
      if (busy()) return
      const path = pathOf()
      if (typeof path !== "string") return void setError(path.error)
      if (text().trim().length > MAX_CONTEXT_LENGTH)
        return void setError(`The context is too long: keep it under ${MAX_CONTEXT_LENGTH.toLocaleString()} characters.`)
      setBusy(true)
      setError(undefined)
      try {
        await props.options.save({ path, directory: directory().trim() || undefined, context: text().trim() || undefined })
        props.dialog.close()
      } catch (failure) {
        const text = errorMessage(failure)
        if (text) setError(text)
      } finally {
        setBusy(false)
      }
    }

    const browse = async () => {
      try {
        const [picked] = (await ctx.desktop?.pick({ directory: true, title: "Default folder" })) ?? []
        if (picked) setDirectory(shortFolder(picked, home))
      } catch (failure) {
        setError(errorMessage(failure))
      }
    }

    return (
      <ui.Dialog
        title={props.options.title}
        footer={
          <>
            <ui.Button variant="ghost" onClick={() => props.dialog.close()}>
              Cancel
            </ui.Button>
            <ui.Button variant="contrast" busy={busy()} onClick={() => void submit()}>
              {props.options.submit}
            </ui.Button>
          </>
        }
      >
        <div class="sf-dialog">
          <label class="sf-field">
            <span class="sf-field-label">Name</span>
            <ui.TextInput
              label="Name"
              placeholder={props.options.nested ? "Group name, or Parent/Group" : "Group name"}
              value={name()}
              onInput={(value) => {
                setName(value)
                setError(undefined)
              }}
              onSubmit={() => void submit()}
              autofocus
            />
          </label>
          <div class="sf-field">
            <span class="sf-field-label">Default folder</span>
            <div class="sf-field-row">
              <ui.TextInput
                class="sf-grow"
                label="Default folder"
                placeholder={`Inherit: ${inherited()}`}
                value={directory()}
                onInput={(value) => {
                  setDirectory(value)
                  setError(undefined)
                }}
                onSubmit={() => void submit()}
              />
              <Show when={ctx.desktop && context.browsable()}>
                <ui.Button variant="neutral" onClick={() => void browse()}>
                  Choose…
                </ui.Button>
              </Show>
            </div>
            <span class="sf-field-hint">
              New sessions in this group start here. Leave it empty to use {inherited()}.
            </span>
          </div>
          <label class="sf-field">
            <span class="sf-field-label">Context</span>
            <textarea
              class="sf-textarea"
              aria-label="Context"
              rows={6}
              placeholder="What every session in this group should know: the project, where its code lives, how to work on it…"
              value={text()}
              onInput={(event) => {
                setText(event.currentTarget.value)
                setError(undefined)
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.isComposing || !(event.metaKey || event.ctrlKey)) return
                event.preventDefault()
                void submit()
              }}
            />
            <span class="sf-field-hint">
              Sessions in this group and its subgroups get this with every message, as instructions the chat doesn't
              show.{inheritedContext()}
            </span>
          </label>
          <Show when={error()}>
            <p class="sf-field-error" role="alert">
              {error()}
            </p>
          </Show>
        </div>
      </ui.Dialog>
    )
  }
}
