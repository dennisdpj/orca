import { describe, expect, it } from 'vitest'
import {
  ORCA_CLAUDE_ACCOUNT_ID_ENV,
  encodeClaudeAccountLaunchSelection,
  readClaudeAccountLaunchSelection
} from './claude-account-launch'

describe('Claude account launch selection', () => {
  it('round-trips a managed account id', () => {
    const encoded = encodeClaudeAccountLaunchSelection('account-123')

    expect(encoded).toBe('account-123')
    expect(readClaudeAccountLaunchSelection({ [ORCA_CLAUDE_ACCOUNT_ID_ENV]: encoded })).toBe(
      'account-123'
    )
  })

  it('round-trips System default distinctly from an absent override', () => {
    const encoded = encodeClaudeAccountLaunchSelection(null)

    expect(encoded).toBe('system-default')
    expect(readClaudeAccountLaunchSelection({ [ORCA_CLAUDE_ACCOUNT_ID_ENV]: encoded })).toBeNull()
    expect(readClaudeAccountLaunchSelection({})).toBeUndefined()
    expect(readClaudeAccountLaunchSelection({ [ORCA_CLAUDE_ACCOUNT_ID_ENV]: '  ' })).toBeUndefined()
  })
})
