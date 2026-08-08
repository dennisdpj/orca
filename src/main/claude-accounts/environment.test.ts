import { describe, expect, it } from 'vitest'
import { applyClaudeEnvPatch } from './environment'

describe('applyClaudeEnvPatch', () => {
  it('replaces inherited authentication with the selected setup token', () => {
    expect(
      applyClaudeEnvPatch(
        {
          ANTHROPIC_API_KEY: 'old-api-key',
          CLAUDE_CODE_OAUTH_TOKEN: 'old-token',
          KEEP_ME: 'yes'
        },
        { CLAUDE_CODE_OAUTH_TOKEN: 'selected-token' },
        { stripAuthEnv: true }
      )
    ).toEqual({
      CLAUDE_CODE_OAUTH_TOKEN: 'selected-token',
      KEEP_ME: 'yes'
    })
  })
})
