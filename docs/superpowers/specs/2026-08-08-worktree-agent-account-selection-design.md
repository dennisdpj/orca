# Worktree Agent Account Selection

## Goal

Let a user choose the Claude account for the agent launched while creating a worktree. The choice is pinned to that agent process and does not change Orca's globally active Claude account.

This first slice supports Claude worktrees that run on the local Mac. Remote, SSH, VM, Windows, and WSL account selection remain unchanged. Codex receives the same UX later, after the Claude path is proven.

## Composer UX

When the selected agent is Claude, the create-worktree composer shows a **Claude Account** field immediately below **Agent**. The field is hidden for blank terminals and other agents.

The initial value is the Claude account currently active for the selected runtime. Changing the field affects only this worktree creation; it does not call the existing global account-selection IPC and does not change the status-bar account.

The menu contains:

- **System default**, representing the host's normal Claude login.
- Local Claude accounts already managed by Orca.

For this macOS-first setup-token workflow, usable managed rows are setup-token accounts. A missing setup-token Keychain item is a blocking error, with no fallback to another account.

System default remains visible. If Orca can establish from its existing auth/rate-limit state that it is logged out, the row is marked unavailable. Main-process launch preparation remains the final authority: an explicitly selected but unusable system default fails instead of silently launching under another account.

**Create more** retains the account selection just as it retains the selected agent. Retry uses the account captured in the original creation request, even if the global status-bar selection changes meanwhile.

## Launch Pinning

The renderer sends only a non-secret Claude account ID with the startup launch metadata. `null` means System default. The token never crosses to the renderer.

Both worktree startup paths carry this value:

1. Main/backend-started agents created before a renderer terminal mounts.
2. Renderer-started agents used for draft or delayed prompt delivery.

At the shared PTY launch choke point, Claude auth preparation accepts the explicit account ID. For a setup-token account it reads that account's token from macOS Keychain and injects `CLAUDE_CODE_OAUTH_TOKEN` into the new process. It does not mutate global account settings or materialize browser-OAuth credentials.

The explicit account ID is validated against the current account roster and runtime. Missing, removed, wrong-runtime, or tokenless accounts fail closed with an account-specific error.

An existing PTY keeps its launch environment. Orca copies the non-secret account ID into its existing sleeping/resumable agent record, so a restored Claude session retains the pinned account. Unrelated new Claude terminals continue to use the globally active account.

## Browser-OAuth Boundary

Per-worktree selection does not add another browser `/login` path. Existing subscription-OAuth accounts remain supported by the global switcher, but the durable macOS workflow uses setup-token accounts.

This boundary avoids involving the worktree composer in Orca's browser-OAuth lifecycle: temporary config directories, scoped and legacy Claude Keychain entries, managed credential copies, refresh-token rotation, live-PTY refresh gates, read-back, usage probes, rollback, and restart preservation.

## Status Bar and Usage

The status-bar account remains the global default for future launches and stays independent from a worktree's pinned choice. Creating a worktree with another account must not make the status bar switch accounts.

Usage continues through Orca's existing rate-limit refresh machinery. Orca may fetch usage for the globally active account and inactive managed accounts when supported. If Anthropic does not expose usable subscription windows for a setup token, that account shows **Usage unavailable**.

Orca does not inject periodic usage-check prompts into Claude chats. Such prompts would alter agent context, create noise in every session, and still not provide authoritative status-bar data.

## Data and Security

- Persist/carry only the selected account UUID, never the token.
- Keep tokens exclusively in the existing dedicated macOS Keychain service.
- Apply the token only in main-process launch preparation.
- Strip conflicting inherited Anthropic auth variables before injection.
- Never fall back from an explicitly selected account.
- Do not write per-worktree setup tokens into settings, worktree metadata, logs, snapshots, or terminal history.

The creation request is renderer-session state today. Only the startup metadata needed for launch/retry is extended; no new permanent worktree account preference is introduced.

## Minimal Implementation Shape

- Add local Claude account state and a conditional account combobox to the composer.
- Add an optional `claudeAccountId` to existing startup/PTY metadata rather than creating a new account-selection subsystem.
- Thread it through the two existing startup paths to the shared Claude auth preparation call.
- Extend runtime auth preparation with an explicit-account override that does not update global settings.
- Preserve the value in retry metadata and the existing sleeping-agent session record.

No new dependency, account abstraction, or Codex implementation is part of this slice.

## Tests

- Composer shows the account field only for Claude and defaults to the active account.
- Changing the composer account does not invoke global selection.
- Create-more retains the choice; retry retains the captured choice.
- Backend-started and renderer-started Claude agents pass the same account ID.
- Sleeping/resumed Claude sessions retain the account ID.
- Explicit setup-token preparation injects the chosen token even when another account is globally active.
- Missing, removed, wrong-runtime, and tokenless explicit accounts fail closed.
- Existing launches without an explicit ID keep current global-selection behavior.
- No setup token appears in renderer state, startup metadata, settings, or errors.
