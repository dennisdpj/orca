import { beforeEach, describe, expect, it, vi } from 'vitest'
import { registerClaudeAccountHandlers } from './claude-accounts'

type IpcHandler = (event: unknown, args?: unknown) => unknown

const ipc = vi.hoisted(() => ({
  handlers: new Map<string, IpcHandler>(),
  handle: vi.fn((channel: string, handler: IpcHandler) => {
    ipc.handlers.set(channel, handler)
  })
}))

vi.mock('electron', () => ({ ipcMain: { handle: ipc.handle } }))

function createService() {
  return {
    listAccounts: vi.fn(),
    addAccount: vi.fn(),
    addSetupTokenAccount: vi.fn(async () => ({ accounts: [], activeAccountId: null })),
    cancelPendingLogin: vi.fn(),
    reauthenticateAccount: vi.fn(),
    removeAccount: vi.fn(),
    selectAccount: vi.fn(),
    selectAccountForTarget: vi.fn()
  }
}

describe('Claude account IPC', () => {
  beforeEach(() => {
    ipc.handlers.clear()
    ipc.handle.mockClear()
  })

  it('trims setup-token input before passing it to the service', async () => {
    const service = createService()
    registerClaudeAccountHandlers(service as never)

    await ipc.handlers.get('claudeAccounts:addSetupToken')?.(
      {},
      {
        label: '  Personal  ',
        token: '  setup-secret  '
      }
    )

    expect(service.addSetupTokenAccount).toHaveBeenCalledWith({
      label: 'Personal',
      token: 'setup-secret'
    })
  })

  it('rejects invalid input without echoing the token', async () => {
    const service = createService()
    registerClaudeAccountHandlers(service as never)
    const handler = ipc.handlers.get('claudeAccounts:addSetupToken')

    await expect(handler?.({}, { label: '', token: 'private-token' })).rejects.toThrow(
      'A label is required.'
    )
    expect(service.addSetupTokenAccount).not.toHaveBeenCalled()
  })
})
