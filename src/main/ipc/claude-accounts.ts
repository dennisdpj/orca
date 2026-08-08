import { ipcMain } from 'electron'
import type {
  ClaudeAccountAddTarget,
  ClaudeAccountService,
  ClaudeSetupTokenInput
} from '../claude-accounts/service'
import type { ClaudeAccountSelectionTarget } from '../claude-accounts/runtime-selection'

export function registerClaudeAccountHandlers(claudeAccounts: ClaudeAccountService): void {
  ipcMain.handle('claudeAccounts:list', () => claudeAccounts.listAccounts())
  ipcMain.handle('claudeAccounts:add', (_event, args?: ClaudeAccountAddTarget) =>
    claudeAccounts.addAccount(args)
  )
  ipcMain.handle('claudeAccounts:addSetupToken', async (_event, args: unknown) =>
    claudeAccounts.addSetupTokenAccount(parseSetupTokenInput(args))
  )
  ipcMain.handle('claudeAccounts:cancelPendingLogin', () => claudeAccounts.cancelPendingLogin())
  ipcMain.handle('claudeAccounts:reauthenticate', (_event, args: { accountId: string }) =>
    claudeAccounts.reauthenticateAccount(args.accountId)
  )
  ipcMain.handle('claudeAccounts:remove', (_event, args: { accountId: string }) =>
    claudeAccounts.removeAccount(args.accountId)
  )
  ipcMain.handle(
    'claudeAccounts:select',
    (_event, args: { accountId: string | null } & ClaudeAccountSelectionTarget) => {
      if (!args.runtime) {
        return claudeAccounts.selectAccount(args.accountId)
      }
      return claudeAccounts.selectAccountForTarget(args.accountId, args)
    }
  )
}

function parseSetupTokenInput(value: unknown): ClaudeSetupTokenInput {
  const input = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const label = typeof input.label === 'string' ? input.label.trim() : ''
  const token = typeof input.token === 'string' ? input.token.trim() : ''
  if (!label) {
    throw new Error('A label is required.')
  }
  if (label.length > 100) {
    throw new Error('The label must be 100 characters or fewer.')
  }
  if (!token) {
    throw new Error('A setup token is required.')
  }
  if (token.length > 4096) {
    throw new Error('The setup token is too long.')
  }
  return { label, token }
}
