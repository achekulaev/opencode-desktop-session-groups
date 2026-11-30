import { Show, createSignal, onCleanup } from "solid-js"
import type { Context } from "@opencode/plugin/gui"
import { joinPath, nameOf, normalizePath, shortFolder } from "./groups"

export interface GroupDialogOptions {
  readonly title: string
  /** The group the new or edited group sits in. */
  readonly parent?: string
  readonly name: string
  readonly directory: string
  /** The name may hold `/` to make subgroups, as when creating a group. */
  readonly nested: boolean
  readonly submit: string
  /** The edited group's path; undefined when creating one. */
  readonly current?: string
  /** Saves the group. Throw to keep the dialog open with the error's message; an empty message shows none. */
  save(input: { path: string; directory: string | undefined }): Promise<void>
}

/** Opens the dialog that names a group and sets its default folder. Resolves once the dialog closes. */
export function createGroupDialog(
  ctx: Context,
  context: {
    /** Where sessions start when the group sets no folder: its parent's chain, else home. */
    inherited(parent: string | undefined): { directory: string; from?: string } | undefined
    home(): string | undefined
    exists(path: string): boolean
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
    const [error, setError] = createSignal<string>()
    const [busy, setBusy] = createSignal(false)

    const inherited = () => {
      const folder = context.inherited(props.options.parent)
      if (!folder) return "the home folder"
      const shown = shortFolder(folder.directory, home)
      return folder.from ? `${shown}, from ${nameOf(folder.from)}` : `${shown}, the home folder`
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
      setBusy(true)
      setError(undefined)
      try {
        await props.options.save({ path, directory: directory().trim() || undefined })
        props.dialog.close()
      } catch (failure) {
        const text = failure instanceof Error ? failure.message : String(failure)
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
        setError(failure instanceof Error ? failure.message : String(failure))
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
              <Show when={ctx.desktop}>
                <ui.Button variant="neutral" onClick={() => void browse()}>
                  Choose…
                </ui.Button>
              </Show>
            </div>
            <span class="sf-field-hint">
              New sessions in this group start here. Leave it empty to use {inherited()}.
            </span>
          </div>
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
