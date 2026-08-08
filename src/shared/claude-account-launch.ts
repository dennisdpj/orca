export const ORCA_CLAUDE_ACCOUNT_ID_ENV = 'ORCA_CLAUDE_ACCOUNT_ID'

const SYSTEM_DEFAULT_VALUE = 'system-default'

export function encodeClaudeAccountLaunchSelection(accountId: string | null): string {
  return accountId ?? SYSTEM_DEFAULT_VALUE
}

export function readClaudeAccountLaunchSelection(
  env: Record<string, string> | undefined
): string | null | undefined {
  const value = env?.[ORCA_CLAUDE_ACCOUNT_ID_ENV]?.trim()
  if (!value) {
    return undefined
  }
  return value === SYSTEM_DEFAULT_VALUE ? null : value
}
