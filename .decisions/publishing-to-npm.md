# Publishing to npm

2026-12-17, version 0.8.0.

The user publishes with a security key in the browser, never with a one-time password.

- **Version:** keep `package.json`, `package-lock.json` and `gui/plugin.toml` the same. `npm version patch
  --no-git-tag-version` bumps the first two, edit the manifest by hand, then commit as `Release <version>`.
  `prepublishOnly` runs the typecheck and tests, and fails if the versions differ or demo mode is on.
- **Log in first:** `npm whoami` shows whether npm is logged in. If not, run `npm login --auth-type=web` in the
  background, read the login link from its output, `open` it and ask the user to log in. Logged out, `npm publish`
  fails with a misleading 404.
- **Publish in a terminal:** npm only offers the browser approval when it runs in one. Without one it fails asking
  for a one-time password. Run it as `script -q <log> npm publish --auth-type=web` in the background, read the
  `https://www.npmjs.com/auth/cli/...` link from its output, `open` it and ask the user to approve with their key.
- **Open the link at once:** npm gives up on the approval soon after it shows the link, and says so with a misleading
  404 on `/-/v1/done`. Waiting for the background command to report back is too slow. Run one background command
  that starts the publish, waits for the link to show up in the log, `open`s it and then waits for npm, as on
  2026-12-18 for 0.8.3.
- **Tag:** tag `v<version>` and push the tag when publishing, not when bumping. Ask before publishing; a bump alone
  doesn't mean publish.
- **What's published:** `files` in `package.json` lists `src` and `gui`, so `docs/`, `test/` and `.decisions/` stay
  out. The npm page can show the old README for a few minutes after publishing.
