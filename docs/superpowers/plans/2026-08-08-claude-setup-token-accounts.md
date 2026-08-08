# Claude Setup-Token Accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add macOS-managed Claude setup-token accounts that Orca stores in Keychain and injects into newly launched Claude processes.

**Architecture:** Extend the existing Claude account model with a setup-token variant. Keep the secret behind dedicated Keychain functions, expose only token-free metadata over IPC, and use the existing `ClaudeRuntimeAuthPreparation.envPatch` launch seam instead of materializing shared Claude credentials.

**Tech Stack:** Electron, TypeScript, React, Vitest, macOS `security`, Radix/shadcn UI.

## Global Constraints

- macOS-first: setup-token creation is unavailable on Linux, Windows, WSL, and remote account views.
- Existing browser-login and system-default flows remain unchanged.
- Tokens never enter settings, account summaries, logs, errors, `~/.claude`, or Claude credential Keychain services.
- Missing tokens fail closed without authentication fallback.
- Existing Claude processes retain their original environment; only new launches observe selection changes.
- Keep remote-wire changes additive and optional.
- Use Orca's existing UI primitives and semantic tokens; add no dependency or color token.

---

### Task 1: Token Storage and Environment Patch

**Files:**
- Modify: `src/main/claude-accounts/keychain.ts`
- Modify: `src/main/claude-accounts/keychain.test.ts`
- Modify: `src/main/claude-accounts/environment.ts`
- Create: `src/main/claude-accounts/environment.test.ts`
- Modify: `src/shared/types.ts`

**Interfaces:**
- Produces: `readManagedClaudeSetupToken(accountId): Promise<string | null>`
- Produces: `writeManagedClaudeSetupToken(accountId, token): Promise<void>`
- Produces: `deleteManagedClaudeSetupToken(accountId): Promise<void>`
- Produces: `ClaudeEnvPatch.CLAUDE_CODE_OAUTH_TOKEN?: string`
- Produces: `ClaudeManagedAccount.authMethod` accepting `'setup-token'` and optional `label` on account and summary.

- [ ] **Step 1: Write failing Keychain tests**

Add tests asserting the three setup-token functions use service `Orca Claude Code Setup Tokens`, account UUID, and never the Claude Code credential service.

```ts
await writeManagedClaudeSetupToken('account-1', 'setup-secret')
expect(execFileMock.mock.calls[0][1]).toEqual([
  'add-generic-password', '-U', '-s', 'Orca Claude Code Setup Tokens',
  '-a', 'account-1', '-w', 'setup-secret'
])
```

- [ ] **Step 2: Run the Keychain test and verify RED**

Run: `pnpm exec vitest run --config config/vitest.config.ts src/main/claude-accounts/keychain.test.ts`

Expected: FAIL because the setup-token functions are not exported.

- [ ] **Step 3: Implement dedicated Keychain functions and account types**

Add a dedicated service constant and thin wrappers around the existing private password functions. Extend account types additively:

```ts
authMethod: 'subscription-oauth' | 'setup-token' | 'unknown'
label?: string
```

- [ ] **Step 4: Write and run a failing environment test**

Assert that `applyClaudeEnvPatch` removes inherited `ANTHROPIC_API_KEY` and an old OAuth token, then applies the selected token.

```ts
expect(applyClaudeEnvPatch(
  { ANTHROPIC_API_KEY: 'old', CLAUDE_CODE_OAUTH_TOKEN: 'old-token' },
  { CLAUDE_CODE_OAUTH_TOKEN: 'selected-token' },
  { stripAuthEnv: true }
)).toEqual({ CLAUDE_CODE_OAUTH_TOKEN: 'selected-token' })
```

Expected RED: the selected token is absent because `ClaudeEnvPatch` cannot apply it.

- [ ] **Step 5: Extend `ClaudeEnvPatch` and apply the token after stripping**

```ts
if (patch.CLAUDE_CODE_OAUTH_TOKEN !== undefined) {
  baseEnv.CLAUDE_CODE_OAUTH_TOKEN = patch.CLAUDE_CODE_OAUTH_TOKEN
}
```

- [ ] **Step 6: Run focused tests and commit**

Run: `pnpm exec vitest run --config config/vitest.config.ts src/main/claude-accounts/keychain.test.ts src/main/claude-accounts/environment.test.ts`

Commit: `feat(claude): add setup-token secret storage`

---

### Task 2: Setup-Token Account Lifecycle

**Files:**
- Modify: `src/main/claude-accounts/service.ts`
- Modify: `src/main/claude-accounts/service.test.ts`

**Interfaces:**
- Consumes: setup-token Keychain functions from Task 1.
- Produces: `addSetupTokenAccount(input: { label: string; token: string }): Promise<ClaudeRateLimitAccountsState>`.

- [ ] **Step 1: Write failing service tests**

Cover macOS success, non-macOS rejection, rollback when settings persistence fails, and token deletion on account removal. The success assertion must prove settings contain only metadata:

```ts
await service.addSetupTokenAccount({ label: 'Personal', token: 'setup-secret' })
expect(writeManagedClaudeSetupToken).toHaveBeenCalledWith(expect.any(String), 'setup-secret')
expect(store.getSettings().claudeManagedAccounts[0]).toMatchObject({
  label: 'Personal', email: '', authMethod: 'setup-token'
})
expect(JSON.stringify(store.getSettings())).not.toContain('setup-secret')
```

- [ ] **Step 2: Run service tests and verify RED**

Run: `pnpm exec vitest run --config config/vitest.config.ts src/main/claude-accounts/service.test.ts`

Expected: FAIL because `addSetupTokenAccount` does not exist.

- [ ] **Step 3: Implement the minimal lifecycle**

Trim and require label/token, require `process.platform === 'darwin'`, create the existing owned managed-auth directory, write Keychain first, append token-free metadata, and delete both the Keychain item and owned directory on rollback/removal. Reauthentication remains unavailable for setup-token accounts; the UI replaces the token by removing and re-adding the account.

- [ ] **Step 4: Run service tests and commit**

Run: `pnpm exec vitest run --config config/vitest.config.ts src/main/claude-accounts/service.test.ts`

Commit: `feat(claude): manage setup-token accounts`

---

### Task 3: Fail-Closed Runtime Injection

**Files:**
- Modify: `src/main/claude-accounts/runtime-auth-service.ts`
- Modify: `src/main/claude-accounts/runtime-auth-service.test.ts`

**Interfaces:**
- Consumes: `readManagedClaudeSetupToken` and `ClaudeEnvPatch.CLAUDE_CODE_OAUTH_TOKEN`.
- Produces: asynchronous runtime preparation containing the selected token only for setup-token accounts.

- [ ] **Step 1: Write failing runtime tests**

Cover these behaviors:

```ts
const preparation = await service.prepareForClaudeLaunch()
expect(preparation).toMatchObject({
  stripAuthEnv: true,
  provenance: 'managed:account-1:setup-token',
  envPatch: { CLAUDE_CODE_OAUTH_TOKEN: 'setup-secret' }
})
expect(writeActiveClaudeKeychainCredentials).not.toHaveBeenCalled()
```

Also assert a missing Keychain item rejects with `Setup token for "Personal" is missing from macOS Keychain.` and does not return system-default preparation. Capture one preparation, switch account settings, and prove the captured object retains the first token while the next preparation contains the second.

- [ ] **Step 2: Run runtime tests and verify RED**

Run: `pnpm exec vitest run --config config/vitest.config.ts src/main/claude-accounts/runtime-auth-service.test.ts`

Expected: FAIL because setup-token accounts enter subscription credential validation.

- [ ] **Step 3: Add the setup-token runtime branch**

Restore shared system-default state only when leaving a materialized subscription account. Do not materialize setup-token credentials. Make preparation await the Keychain read and return:

```ts
{
  ...basePreparation,
  envPatch: { ...basePreparation.envPatch, CLAUDE_CODE_OAUTH_TOKEN: token },
  stripAuthEnv: true,
  provenance: `managed:${activeAccount.id}:setup-token`
}
```

- [ ] **Step 4: Run runtime plus launch-consumer tests and commit**

Run: `pnpm exec vitest run --config config/vitest.config.ts src/main/claude-accounts/runtime-auth-service.test.ts src/main/rate-limits/claude-pty.test.ts src/main/text-generation/commit-message-agent-environment.test.ts`

Commit: `feat(claude): inject selected setup token`

---

### Task 4: Token-Safe Desktop IPC

**Files:**
- Modify: `src/main/ipc/claude-accounts.ts`
- Create: `src/main/ipc/claude-accounts.test.ts`
- Modify: `src/preload/api-types.ts`
- Modify: `src/preload/index.ts`

**Interfaces:**
- Produces: `window.api.claudeAccounts.addSetupToken({ label, token })`.

- [ ] **Step 1: Write a failing IPC validation test**

Register handlers against a mocked service, invoke `claudeAccounts:addSetupToken`, and assert whitespace is trimmed, empty/oversized values reject without echoing token contents, and valid input calls `addSetupTokenAccount`.

- [ ] **Step 2: Run the IPC test and verify RED**

Run: `pnpm exec vitest run --config config/vitest.config.ts src/main/ipc/claude-accounts.test.ts`

Expected: FAIL because the handler is not registered.

- [ ] **Step 3: Add the validated IPC and preload method**

Accept only `{ label: string; token: string }`, limit label to 100 characters and token to 4096 characters, and return only `ClaudeRateLimitAccountsState`.

- [ ] **Step 4: Run IPC and preload typechecks, then commit**

Run: `pnpm exec vitest run --config config/vitest.config.ts src/main/ipc/claude-accounts.test.ts`

Run: `pnpm typecheck:node`

Commit: `feat(claude): expose setup-token account IPC`

---

### Task 5: Mac-Only Account UI

**Files:**
- Create: `src/renderer/src/components/settings/ClaudeSetupTokenDialog.tsx`
- Create: `src/renderer/src/components/settings/ClaudeSetupTokenDialog.test.tsx`
- Modify: `src/renderer/src/components/settings/AccountsPane.tsx`
- Modify: `src/renderer/src/components/settings/AccountsPane.test.tsx`

**Interfaces:**
- Consumes: `window.api.claudeAccounts.addSetupToken`.
- Produces: label-first setup-token account rows and the add-method dropdown.

- [ ] **Step 1: Write failing dialog and AccountsPane tests**

Assert the dialog uses a text label, password token input, disabled submit until both are non-empty, Enter submission, Esc cancellation, token clearing on close, and inline failure text that never includes the submitted token. Assert the Add Account dropdown offers Browser login and Setup token, with Setup token disabled outside local macOS host scope.

- [ ] **Step 2: Run renderer tests and verify RED**

Run: `pnpm exec vitest run --config config/vitest.config.ts src/renderer/src/components/settings/ClaudeSetupTokenDialog.test.tsx src/renderer/src/components/settings/AccountsPane.test.tsx`

Expected: FAIL because the dialog and menu do not exist.

- [ ] **Step 3: Implement the focused dialog**

Use existing `Dialog`, `Label`, `Input`, and `Button` primitives. Use visible helper copy and an external docs link. Keep all styling on existing semantic classes. On success, clear both controlled fields and pass the returned token-free account state to `AccountsPane`.

- [ ] **Step 4: Replace Add Account with the existing DropdownMenu primitive**

Browser login calls the existing action. Setup token opens the dialog only when `getRendererAppPlatform() === 'darwin'`, the selected runtime is host, and account scope is local. Render `account.label || account.email` for account names. Hide Re-authenticate for setup-token accounts.

- [ ] **Step 5: Run renderer tests and web typecheck, then commit**

Run: `pnpm exec vitest run --config config/vitest.config.ts src/renderer/src/components/settings/ClaudeSetupTokenDialog.test.tsx src/renderer/src/components/settings/AccountsPane.test.tsx`

Run: `pnpm typecheck:web`

Commit: `feat(claude): add setup-token account controls`

---

### Task 6: Integrated Verification

**Files:**
- Modify only files required by failures directly caused by Tasks 1–5.

**Interfaces:**
- Consumes: the complete setup-token flow.
- Produces: verified fork branch ready to push and review.

- [ ] **Step 1: Run all focused Claude account tests**

Run: `pnpm exec vitest run --config config/vitest.config.ts src/main/claude-accounts src/main/ipc/claude-accounts.test.ts src/main/rate-limits/claude-pty.test.ts src/main/text-generation/commit-message-agent-environment.test.ts src/renderer/src/components/settings/ClaudeSetupTokenDialog.test.tsx src/renderer/src/components/settings/AccountsPane.test.tsx`

- [ ] **Step 2: Run repository checks**

Run: `pnpm typecheck`

Run: `pnpm lint`

- [ ] **Step 3: Run the production build**

Run: `pnpm build`

- [ ] **Step 4: Inspect the final diff for secret handling**

Run: `git diff upstream/main...HEAD --check`

Run: `rg -n 'setup-secret|CLAUDE_CODE_OAUTH_TOKEN' src | sort`

Confirm every token occurrence is a test fixture, type, or launch environment assignment; no real token or settings persistence exists.

- [ ] **Step 5: Commit any verification-only corrections**

Commit: `fix(claude): harden setup-token account flow`
