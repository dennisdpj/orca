import {
  encodeClaudeAccountLaunchSelection,
  ORCA_CLAUDE_ACCOUNT_ID_ENV
} from '../../../shared/claude-account-launch'
import type { AgentStartupPlan } from '../../../shared/tui-agent-startup'

export function pinClaudeAccountToStartupPlan(
  plan: AgentStartupPlan,
  accountId: string | null
): AgentStartupPlan {
  const accountMarker = encodeClaudeAccountLaunchSelection(accountId)
  return {
    ...plan,
    env: { ...plan.env, [ORCA_CLAUDE_ACCOUNT_ID_ENV]: accountMarker },
    launchConfig: {
      ...plan.launchConfig,
      agentEnv: { ...plan.launchConfig.agentEnv, [ORCA_CLAUDE_ACCOUNT_ID_ENV]: accountMarker }
    }
  }
}
