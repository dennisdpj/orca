import { describe, expect, it } from 'vitest'
import type { AgentStartupPlan } from '../../../shared/tui-agent-startup'
import { pinClaudeAccountToStartupPlan } from './claude-account-startup'

const plan: AgentStartupPlan = {
  agent: 'claude',
  launchCommand: 'claude',
  expectedProcess: 'claude',
  followupPrompt: null,
  env: { EXISTING: 'value' },
  launchConfig: {
    agentArgs: '',
    agentEnv: { PERSISTED: 'value' }
  }
}

describe('pinClaudeAccountToStartupPlan', () => {
  it.each([
    ['account-2', 'account-2'],
    [null, 'system-default']
  ])('pins %s to immediate and resumed launches', (accountId, encoded) => {
    const pinned = pinClaudeAccountToStartupPlan(plan, accountId)

    expect(pinned.env).toEqual({ EXISTING: 'value', ORCA_CLAUDE_ACCOUNT_ID: encoded })
    expect(pinned.launchConfig.agentEnv).toEqual({
      PERSISTED: 'value',
      ORCA_CLAUDE_ACCOUNT_ID: encoded
    })
    expect(plan.env).toEqual({ EXISTING: 'value' })
  })
})
