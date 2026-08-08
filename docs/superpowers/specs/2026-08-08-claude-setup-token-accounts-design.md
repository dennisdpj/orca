# Claude Setup-Token Accounts

## Goal

Add a macOS-first Claude account type that stores an Anthropic `claude setup-token` in macOS Keychain and injects it into newly launched Claude processes as `CLAUDE_CODE_OAUTH_TOKEN`. This avoids copying or refreshing Claude browser-login credentials while preserving Orca's existing account-switching UX.

## Scope

- Add setup-token accounts on macOS.
- Keep existing browser-login accounts and system-default behavior unchanged.
- Apply account changes only to new Claude processes; running processes retain their launch environment.
- Keep setup tokens out of Orca settings, `~/.claude`, Claude credential Keychain services, logs, errors, and snapshots.
- Disable setup-token account creation on Linux, Windows, WSL, and remote account views for this first version.
- Leave the Vercel sandbox harness unchanged.

## Account Model

Extend `ClaudeManagedAccount.authMethod` with `setup-token` and add an optional `label`. To preserve remote-wire compatibility, the existing required `email` field remains a string and is empty for setup-token accounts. A setup-token account stores its UUID, label, timestamps, runtime, and auth method in settings; organization fields remain empty. Account rows display the label for setup-token accounts and retain the existing email display for browser-login accounts.

The token is stored separately in macOS Keychain under service `Orca Claude Code Setup Tokens`, with the account UUID as the Keychain account. Existing `security` command wrappers provide read, write, and delete operations. Removing a setup-token account deletes that Keychain item.

## Add-Account Flow

The current **Add Account** button becomes a `DropdownMenu` with:

1. **Browser login** — invokes the existing flow unchanged.
2. **Setup token** — opens a compact `Dialog` with a friendly-label input and password input.

The dialog links to Anthropic's setup-token documentation. Both fields are trimmed and required. Submission writes the token to Keychain before adding account metadata. If metadata persistence fails, Orca deletes the newly written Keychain item. The token is never validated by a network call; an invalid or expired token fails when Claude uses it.

On unsupported platforms and remote account views, the setup-token action is disabled with visible explanatory copy. Browser login retains its current availability rules.

## Launch Behavior

`ClaudeRuntimeAuthPreparation.envPatch` gains an optional `CLAUDE_CODE_OAUTH_TOKEN`. When the selected account uses `setup-token`, runtime preparation:

1. Reads the token from Keychain.
2. Does not read, refresh, materialize, or overwrite managed subscription credentials.
3. Returns `stripAuthEnv: true` and an environment patch containing the selected token.
4. Uses provenance containing only the account UUID and auth method, never the token.

`applyClaudeEnvPatch` first removes inherited Anthropic authentication variables, then applies the selected setup token. This guarantees that the selected account wins without leaking a prior shell credential.

Switching from a browser-login account restores the saved system-default credential state through the existing transition path before setup-token injection. Switching away from a setup-token account only changes future launch preparation; it has no shared credential state to restore.

If the selected account's Keychain item is missing or unreadable, preparation throws a clear account-specific error. It must not fall back to system-default or another managed account.

The same preparation object is used by normal PTYs, commit-message generation, and Claude rate-limit requests, so all new Claude processes consistently use the selected setup-token account.

## Security

- Renderer-to-main IPC accepts the token only for the add operation and never returns it.
- Token values are excluded from settings, account summaries, provenance, telemetry, and error messages.
- Keychain reads occur immediately before process preparation; tokens are not cached in settings or module-level state.
- Existing PTYs keep their original process environment, matching Orca's current session-pinning behavior.
- Environment injection necessarily makes the token readable to processes inside that Claude session; this is Anthropic's documented CLI mechanism.

## Tests

- Keychain helpers write, read, and delete setup tokens using the dedicated service.
- Adding a setup-token account stores only metadata and rolls back Keychain storage on failure.
- Removing the account deletes its token.
- Environment application strips inherited Claude/Anthropic auth and applies the selected token.
- Runtime preparation injects the selected token without writing shared Claude credentials.
- Missing Keychain tokens fail closed without fallback.
- Selecting another account affects later preparations while an already-produced preparation remains unchanged.
- Renderer tests cover the add-method menu, required inputs, supported-platform gating, and token-free account summaries.

## Fork Maintenance

`dennisdpj/orca` is the fork. Its `main` branch mirrors `stablyai/orca/main`; this feature lives on `feat/claude-setup-token-accounts`. The implementation remains a focused commit series suitable for rebasing and an upstream pull request. Updates use `git fetch upstream`, `git rebase upstream/main`, and the focused Claude account test suite before pushing the feature branch.
