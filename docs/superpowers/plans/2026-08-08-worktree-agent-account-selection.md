# Worktree Agent Account Selection Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let local-macOS worktree creation pin a selected Claude setup-token account to the launched and later resumed agent without changing Orca's global account.

**Architecture:** Encode the non-secret account choice in an Orca-only launch environment marker that already travels through both renderer- and backend-started PTYs and inside sleeping-agent launch configuration. The main PTY boundary consumes and removes the marker, then asks `ClaudeRuntimeAuthService` for an explicit setup-token preparation; launches without the marker retain today's global selection behavior.

**Tech Stack:** Electron, React, TypeScript, Zustand, Radix Select, Vitest, macOS Keychain.

## Global Constraints

- Local macOS Claude worktrees only; no Codex, SSH, VM, Windows, WSL, or remote implementation.
- The composer choice is per-agent and never changes global account settings.
- Tokens remain in macOS Keychain and never reach renderer state, launch metadata, logs, settings, snapshots, or terminal history.
- Explicit missing, removed, wrong-runtime, browser-OAuth, or tokenless accounts fail closed.
- No chat prompts for usage polling; existing status-bar usage behavior remains unchanged.
- No new dependencies or generalized provider-account abstraction.

---

### Task 1: Explicit Claude Launch Contract

**Files:**
- Create: `src/shared/claude-account-launch.ts`
- Create: `src/shared/claude-account-launch.test.ts`
- Modify: `src/main/claude-accounts/runtime-auth-service.ts`
- Test: `src/main/claude-accounts/runtime-auth-service.test.ts`

**Interfaces:**
- Produces: `ORCA_CLAUDE_ACCOUNT_ID_ENV`, `encodeClaudeAccountLaunchSelection(accountId)`, and `readClaudeAccountLaunchSelection(env)`.
- Produces: `prepareForClaudeLaunch(target?, accountIdOverride?: string | null)` where `undefined` uses the global selection, `null` uses System default, and a string selects that setup-token account.

- [ ] **Step 1: Write failing shared-contract tests**

Test literal round trips for an account UUID, System default, absent marker, and blank marker.

- [ ] **Step 2: Run the shared test and verify RED**

Run: `pnpm exec vitest run src/shared/claude-account-launch.test.ts`

- [ ] **Step 3: Implement the minimal marker codec**

Use `ORCA_CLAUDE_ACCOUNT_ID` and a reserved `system-default` value; return `undefined` when the marker is absent/blank.

- [ ] **Step 4: Run the shared test and verify GREEN**

Run: `pnpm exec vitest run src/shared/claude-account-launch.test.ts`

- [ ] **Step 5: Write failing runtime-auth tests**

Cover explicit setup-token injection while another account is globally active, explicit System default without a global mutation, and rejection of missing/browser-OAuth/wrong-runtime/tokenless accounts.

- [ ] **Step 6: Run focused runtime-auth tests and verify RED**

Run: `pnpm exec vitest run src/main/claude-accounts/runtime-auth-service.test.ts`

- [ ] **Step 7: Implement explicit-account preparation**

Branch only when `accountIdOverride !== undefined`; validate against `claudeManagedAccounts`, read setup tokens from Keychain, and reuse the existing preparation shape. Keep the old sync/get-preparation path untouched for unpinned launches.

- [ ] **Step 8: Run focused tests and verify GREEN**

Run: `pnpm exec vitest run src/shared/claude-account-launch.test.ts src/main/claude-accounts/runtime-auth-service.test.ts`

- [ ] **Step 9: Commit**

```bash
git add src/shared/claude-account-launch.ts src/shared/claude-account-launch.test.ts src/main/claude-accounts/runtime-auth-service.ts src/main/claude-accounts/runtime-auth-service.test.ts
git commit -m "feat(claude): prepare explicitly pinned accounts"
```

### Task 2: PTY Marker Consumption

**Files:**
- Modify: `src/main/ipc/pty.ts`
- Modify: `src/main/index.ts`
- Test: `src/main/ipc/pty.test.ts`

**Interfaces:**
- Consumes: `readClaudeAccountLaunchSelection(env): string | null | undefined`.
- Produces: both renderer IPC and runtime-controller Claude spawns call `prepareClaudeAuth(target, accountIdOverride)` and remove `ORCA_CLAUDE_ACCOUNT_ID` before child spawn.

- [ ] **Step 1: Write a failing PTY behavior test**

Spawn `claude` with `{ ORCA_CLAUDE_ACCOUNT_ID: 'account-2' }`; assert the real handler passes `'account-2'` to auth preparation and the spawned child environment omits the marker.

- [ ] **Step 2: Run the focused PTY test and verify RED**

Run: `pnpm exec vitest run src/main/ipc/pty.test.ts -t "pins an explicit Claude account"`

- [ ] **Step 3: Implement marker consumption in both spawn choke points**

Extend the preparation callback signature, parse before preparation, delete the marker from the cloned spawn env, and include it in final inherited-env deletions.

- [ ] **Step 4: Run PTY tests and verify GREEN**

Run: `pnpm exec vitest run src/main/ipc/pty.test.ts`

- [ ] **Step 5: Commit**

```bash
git add src/main/ipc/pty.ts src/main/ipc/pty.test.ts src/main/index.ts
git commit -m "feat(claude): consume pinned account at PTY launch"
```

### Task 3: Composer Account Selection and Startup Pinning

**Files:**
- Create: `src/renderer/src/components/new-workspace/ClaudeAccountSelect.tsx`
- Create: `src/renderer/src/components/new-workspace/ClaudeAccountSelect.test.tsx`
- Create: `src/renderer/src/lib/claude-account-startup.ts`
- Create: `src/renderer/src/lib/claude-account-startup.test.ts`
- Modify: `src/renderer/src/components/NewWorkspaceComposerCard.tsx`
- Modify: `src/renderer/src/components/NewWorkspaceComposerModal.tsx`
- Modify: `src/renderer/src/hooks/useComposerState.ts`

**Interfaces:**
- Consumes: setup-token account metadata from `settings.claudeManagedAccounts` and the active host selection.
- Produces: `pinClaudeAccountToStartupPlan(plan, accountId)` writes the marker into both `plan.env` and `plan.launchConfig.agentEnv`.
- Produces: `submitQuick(agent, claudeAccountIdOverride?)` captures the choice in retryable startup metadata.

- [ ] **Step 1: Write failing startup-pinning tests**

Assert the helper returns a copied plan with the same marker in immediate env and sleeping launch config for both an account UUID and System default.

- [ ] **Step 2: Run the helper test and verify RED**

Run: `pnpm exec vitest run src/renderer/src/lib/claude-account-startup.test.ts`

- [ ] **Step 3: Implement minimal startup pinning**

Copy only the plan, env, launchConfig, and launchConfig.agentEnv objects; use the shared encoder.

- [ ] **Step 4: Run the helper test and verify GREEN**

Run: `pnpm exec vitest run src/renderer/src/lib/claude-account-startup.test.ts`

- [ ] **Step 5: Write failing account-select tests**

Render System default plus setup-token rows, exclude browser-OAuth rows, and assert selection emits `null` or the selected UUID.

- [ ] **Step 6: Run the component test and verify RED**

Run: `pnpm exec vitest run src/renderer/src/components/new-workspace/ClaudeAccountSelect.test.tsx`

- [ ] **Step 7: Implement the conditional composer field**

Use the existing Radix `Select`; show it only for Claude on a local macOS target. Derive the default from the global active setup-token account until the user overrides it, retain the override across Create more, and pass it to `submitQuick` without invoking account-selection IPC.

- [ ] **Step 8: Thread the selection into both quick startup variants**

After building the quick startup plan, call `pinClaudeAccountToStartupPlan` only for Claude when the second argument is supplied. The resulting `WorktreeCreationRequest` already preserves env and launch config for background create and retry.

- [ ] **Step 9: Run focused renderer tests and verify GREEN**

Run: `pnpm exec vitest run src/renderer/src/lib/claude-account-startup.test.ts src/renderer/src/components/new-workspace/ClaudeAccountSelect.test.tsx src/renderer/src/components/NewWorkspaceComposerCard.test.tsx src/renderer/src/lib/worktree-creation-flow.test.ts`

- [ ] **Step 10: Commit**

```bash
git add src/renderer/src/components/new-workspace/ClaudeAccountSelect.tsx src/renderer/src/components/new-workspace/ClaudeAccountSelect.test.tsx src/renderer/src/lib/claude-account-startup.ts src/renderer/src/lib/claude-account-startup.test.ts src/renderer/src/components/NewWorkspaceComposerCard.tsx src/renderer/src/components/NewWorkspaceComposerModal.tsx src/renderer/src/hooks/useComposerState.ts
git commit -m "feat(worktrees): choose Claude account per agent"
```

### Task 4: Verification and Signed Installer

**Files:**
- Modify only if verification exposes a defect.

**Interfaces:**
- Consumes all prior tasks.
- Produces a verified signed macOS ARM64 DMG without launching or installing it.

- [ ] **Step 1: Run focused feature tests**

Run all tests named in Tasks 1-3 together.

- [ ] **Step 2: Run static verification**

Run: `pnpm typecheck:node && pnpm typecheck:web && pnpm exec oxlint src/shared/claude-account-launch.ts src/main/claude-accounts/runtime-auth-service.ts src/main/ipc/pty.ts src/renderer/src/lib/claude-account-startup.ts src/renderer/src/components/new-workspace/ClaudeAccountSelect.tsx src/renderer/src/components/NewWorkspaceComposerCard.tsx src/renderer/src/components/NewWorkspaceComposerModal.tsx src/renderer/src/hooks/useComposerState.ts`

- [ ] **Step 3: Run the full repository test suite**

Run: `pnpm test`

- [ ] **Step 4: Build the signed local macOS installers**

Run: `pnpm build:mac`

- [ ] **Step 5: Verify artifact identity and signature**

Read `CFBundleShortVersionString`, calculate SHA-256 for `dist/orca-macos-arm64.dmg`, and run `codesign --verify --deep --strict --verbose=2 dist/mac-arm64/Orca.app`.

- [ ] **Step 6: Commit any verification-only fixes, otherwise leave the verified feature commits unchanged**

Do not install, open, or replace the running `/Applications/Orca.app`.
