# Publishing to npm

2026-12-17, version 0.8.0.

The user publishes with a security key in the browser, never with a one-time password.

- **Version:** keep `package.json`, `package-lock.json` and `gui/plugin.toml` the same. `npm version patch
  --no-git-tag-version` bumps the first two, edit the manifest by hand, then commit as `Release <version>`.
  `prepublishOnly` runs the typecheck and tests, and fails if the versions differ or demo mode is on.
- **Log in first:** `npm whoami` shows whether npm is logged in. If not, run `npm login --auth-type=web` in the
  background, read the login link from its output, `open` it and ask the user to log in. Logged out, `npm publish`
  fails with a misleading 404. Hold its input open, as `sleep 600 | npm login --auth-type=web > <log> 2>&1`: with
  its input closed, as the shell tool's is, it prints the link and quits at once at "Press ENTER" (2026-12-21). When
  the browser is already logged in to npmjs.com, opening the link logs npm in with no more to do.
- **Publish in a terminal:** npm only offers the browser approval when it runs in one. Without one it fails asking
  for a one-time password. Run it as `sleep 900 | script -q <log> npm publish --auth-type=web` in the background,
  read the `https://www.npmjs.com/auth/cli/...` link from its output, `open` it and ask the user to approve with
  their key. The `sleep` holds its input open, for the same reason as the login's.
- **Don't wait for the pipeline:** a `sleep … |` pipeline lasts until the `sleep` ends, long after npm is done, so a
  command that waits for it hangs until the shell tool's timeout kills it (2026-12-21, both the login and the
  publish). Wait for npm's own last line in the log instead, `Logged in on` or `+ <name>@<version>` (or an
  `npm error`), then `pkill -f "sleep 600"` or `"sleep 900"`.
- **Open the link at once:** npm gives up on the approval soon after it shows the link, and says so with a misleading
  404 on `/-/v1/done`. Waiting for the background command to report back is too slow. Run one background command
  that starts the publish, waits for the link to show up in the log, `open`s it and then waits for npm, as on
  2026-12-18 for 0.8.3 and 2026-12-21 for 0.9.0.
- **Read the whole link:** the log can hold half the link as it's read. On 2026-12-23, for 0.11.0, a match of
  `auth/cli/[A-Za-z0-9_-]+` opened `…/auth/cli/2b8d3815-d91a-4ba0-a195`, cut before its last part, and the user got a
  404 page; opening the full link from the log then worked. Wait for the `Press ENTER` line after the link, and match
  its whole id, `auth/cli/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`.
- **Tag:** tag `v<version>` and push the tag when publishing, not when bumping. Tag the commit that's published,
  which can come after the `Release` commit when more work went into the same version before it was published, as
  in 0.9.0. Ask before publishing; a bump alone doesn't mean publish.
- **Release notes** (2026-12-23, the user's instruction): every version published gets a GitHub release with notes,
  which the section's **What's new** button opens. AGENTS.md, under Publishing, says how to write and publish them.
- **What's published:** `files` in `package.json` lists `src` and `gui`, so `docs/`, `test/` and `.decisions/` stay
  out. The npm page can show the old README for a few minutes after publishing.
- **Check it's out:** npm's `+ <name>@<version>` comes with "Your package is being processed and may take a few
  minutes". For about a minute after it, `npm view` still gave the old `latest` and a 404 for the new version (0.12.0,
  2026-12-28). That isn't a failed publish: run `npm view <name> dist-tags.latest --prefer-online` again until it
  shows the new version.
