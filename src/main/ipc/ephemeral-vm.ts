import { app, ipcMain } from 'electron'
import type { Store } from '../persistence'
import {
  getEphemeralVmRecipeResultConnection,
  type EphemeralVmRecipeDoctorResult
} from '../../shared/ephemeral-vm-recipes'
import {
  getEphemeralVmRecipeResultWarnings,
  redactEphemeralVmRecipeDiagnosticText,
  type EphemeralVmRecipeResultWarning
} from '../../shared/ephemeral-vm-recipe-diagnostics'
// Why: import directly from the doctor module (not the barrel) — it uses Node
// fs/path and must stay out of the browser bundle that imports the barrel.
import { doctorEphemeralVmRecipe } from '../../shared/ephemeral-vm-recipe-doctor'
import { updateEphemeralVmRuntimeStatus } from '../../shared/ephemeral-vm-runtime-store'
import type { EphemeralVmRuntimeRecord } from '../../shared/ephemeral-vm-runtimes'
import { addEnvironmentFromPairingCode } from '../../shared/runtime-environment-store'
import {
  redactRuntimeEnvironment,
  type PublicKnownRuntimeEnvironment
} from '../../shared/runtime-environments'
import {
  cleanupEphemeralVmRuntime,
  provisionEphemeralVmRuntime
} from '../ephemeral-vm-runtime-service'
import { connectRuntimeOwnedSshTarget } from '../ephemeral-vm-runtime-ssh'
import {
  getRecipeRepo,
  listRecipeCatalog,
  listRecipes,
  resolveRecipeForRepo,
  type EphemeralVmRecipeCatalogEntry
} from './ephemeral-vm-recipe-context'
import { registerEphemeralVmRuntimeHandlers } from './ephemeral-vm-runtime-handlers'
import type { PluginService } from '../plugins/plugin-service'
import { getApprovedPluginVmRecipes } from '../plugins/plugin-approved-vm-recipes'
import { readManagedClaudeSetupToken } from '../claude-accounts/keychain'

const activeProvisionControllers = new Map<string, AbortController>()

export type EphemeralVmProvisionIpcResult =
  | {
      ok: true
      connectionType: 'orca-server'
      runtime: EphemeralVmRuntimeRecord
      environment: PublicKnownRuntimeEnvironment
      stderr: string
      warnings: EphemeralVmRecipeResultWarning[]
    }
  | {
      ok: true
      connectionType: 'ssh'
      runtime: EphemeralVmRuntimeRecord
      sshTargetId: string
      stderr: string
      warnings: EphemeralVmRecipeResultWarning[]
    }
  | {
      ok: false
      error: string
      stderr: string
      stdout: string
    }

export function registerEphemeralVmHandlers(store: Store, pluginService?: PluginService): void {
  ipcMain.removeHandler('ephemeralVm:listRecipes')
  ipcMain.removeHandler('ephemeralVm:listRecipeCatalog')
  ipcMain.removeHandler('ephemeralVm:doctor')
  ipcMain.removeHandler('ephemeralVm:provision')
  ipcMain.removeHandler('ephemeralVm:cancelProvision')
  registerEphemeralVmRuntimeHandlers(store)

  ipcMain.handle('ephemeralVm:listRecipes', async (_event, args: { repoId: string }) => {
    return listRecipes(store, args.repoId, await getApprovedPluginVmRecipes(pluginService))
  })

  ipcMain.handle(
    'ephemeralVm:listRecipeCatalog',
    async (): Promise<EphemeralVmRecipeCatalogEntry[]> => {
      return listRecipeCatalog(store, await getApprovedPluginVmRecipes(pluginService))
    }
  )

  ipcMain.handle(
    'ephemeralVm:doctor',
    async (
      _event,
      args: { repoId: string; recipeId: string }
    ): Promise<EphemeralVmRecipeDoctorResult> => {
      const repo = getRecipeRepo(store, args.repoId)
      if (!repo.ok) {
        return repo.doctor(args.recipeId)
      }
      const pluginRecipes = await getApprovedPluginVmRecipes(pluginService)
      return doctorEphemeralVmRecipe({
        repoPath: repo.repo.path,
        recipeId: args.recipeId,
        recipes: listRecipes(store, args.repoId, pluginRecipes).recipes,
        localExecutionSupported: true
      })
    }
  )

  ipcMain.handle(
    'ephemeralVm:provision',
    async (
      _event,
      args: {
        repoId: string
        recipeId: string
        workspaceName?: string
        projectId?: string
        workspaceId?: string
        provisionId?: string
        claudeAccountId?: string
      }
    ): Promise<EphemeralVmProvisionIpcResult> => {
      const repo = getRecipeRepo(store, args.repoId)
      if (!repo.ok) {
        return { ok: false, error: repo.message, stdout: '', stderr: '' }
      }
      const recipe = resolveRecipeForRepo(
        repo.repo.path,
        args.recipeId,
        await getApprovedPluginVmRecipes(pluginService)
      )
      if (!recipe) {
        return { ok: false, error: `Recipe not found: ${args.recipeId}`, stdout: '', stderr: '' }
      }
      let recipeEnv: NodeJS.ProcessEnv | undefined
      try {
        recipeEnv = await getClaudeRecipeEnv(store, args.claudeAccountId)
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : String(error),
          stdout: '',
          stderr: ''
        }
      }
      const controller = args.provisionId ? new AbortController() : null
      if (args.provisionId && controller) {
        activeProvisionControllers.set(args.provisionId, controller)
      }
      const sendProvisionEvent = (stream: 'stdout' | 'stderr', chunk: string): void => {
        if (!args.provisionId) {
          return
        }
        _event.sender.send('ephemeralVm:provisionEvent', {
          provisionId: args.provisionId,
          stream,
          chunk: redactEphemeralVmRecipeDiagnosticText(chunk)
        })
      }
      // Why: keep the controller registered across BOTH the recipe-create phase AND
      // the post-create SSH-connect/provider-wait phase, so cancelProvision can still
      // abort during the up-to-10s SSH connect window. Removing it in the provision
      // promise's own .finally() would deregister it before SSH connect even starts.
      try {
        const result = await provisionEphemeralVmRuntime({
          userDataPath: app.getPath('userData'),
          repoPath: repo.repo.path,
          repoId: repo.repo.id,
          recipe,
          projectId: args.projectId,
          workspaceId: args.workspaceId,
          workspaceName: args.workspaceName,
          env: recipeEnv,
          ...(controller ? { signal: controller.signal } : {}),
          onStdout: (chunk) => sendProvisionEvent('stdout', chunk),
          onStderr: (chunk) => sendProvisionEvent('stderr', chunk)
        })
        if (!result.ok) {
          return {
            ok: false,
            error: result.start.error,
            stdout: redactEphemeralVmRecipeDiagnosticText(result.start.stdout),
            stderr: redactEphemeralVmRecipeDiagnosticText(result.start.stderr)
          }
        }
        const connection = getEphemeralVmRecipeResultConnection(result.start.result)
        if (connection.type === 'ssh') {
          try {
            const ssh = await connectRuntimeOwnedSshTarget({
              runtimeId: result.runtime.id,
              connection,
              ...(controller ? { signal: controller.signal } : {})
            })
            const runtime = updateEphemeralVmRuntimeStatus(
              app.getPath('userData'),
              result.runtime.id,
              {
                sshTargetId: ssh.targetId
              }
            )
            return {
              ok: true,
              connectionType: 'ssh',
              runtime,
              sshTargetId: ssh.targetId,
              stderr: redactEphemeralVmRecipeDiagnosticText(result.start.stderr),
              warnings: getEphemeralVmRecipeResultWarnings(result.start.result)
            }
          } catch (error) {
            await cleanupEphemeralVmRuntime({
              userDataPath: app.getPath('userData'),
              repoPath: repo.repo.path,
              recipe,
              runtimeId: result.runtime.id
            }).catch(() => undefined)
            return {
              ok: false,
              error: error instanceof Error ? error.message : String(error),
              stdout: redactEphemeralVmRecipeDiagnosticText(result.start.stdout),
              stderr: redactEphemeralVmRecipeDiagnosticText(result.start.stderr)
            }
          }
        }

        let environment: ReturnType<typeof addEnvironmentFromPairingCode>
        try {
          environment = addEnvironmentFromPairingCode(app.getPath('userData'), {
            name: buildEphemeralEnvironmentName(repo.repo.displayName, result.runtime.id),
            pairingCode: connection.pairingCode,
            source: 'ephemeral-vm'
          })
        } catch (error) {
          await cleanupEphemeralVmRuntime({
            userDataPath: app.getPath('userData'),
            repoPath: repo.repo.path,
            recipe,
            runtimeId: result.runtime.id
          }).catch(() => undefined)
          return {
            ok: false,
            error: error instanceof Error ? error.message : String(error),
            stdout: redactEphemeralVmRecipeDiagnosticText(result.start.stdout),
            stderr: redactEphemeralVmRecipeDiagnosticText(result.start.stderr)
          }
        }
        const runtime = updateEphemeralVmRuntimeStatus(app.getPath('userData'), result.runtime.id, {
          runtimeEnvironmentId: environment.id
        })
        return {
          ok: true,
          connectionType: 'orca-server',
          runtime,
          environment: redactRuntimeEnvironment(environment),
          stderr: redactEphemeralVmRecipeDiagnosticText(result.start.stderr),
          warnings: getEphemeralVmRecipeResultWarnings(result.start.result)
        }
      } finally {
        if (args.provisionId) {
          activeProvisionControllers.delete(args.provisionId)
        }
      }
    }
  )

  ipcMain.handle(
    'ephemeralVm:cancelProvision',
    (_event, args: { provisionId: string }): { cancelled: boolean } => {
      const controller = activeProvisionControllers.get(args.provisionId)
      if (!controller) {
        return { cancelled: false }
      }
      controller.abort()
      activeProvisionControllers.delete(args.provisionId)
      return { cancelled: true }
    }
  )
}

async function getClaudeRecipeEnv(
  store: Store,
  accountId: string | undefined
): Promise<NodeJS.ProcessEnv | undefined> {
  if (!accountId) {
    return undefined
  }
  if (process.platform !== 'darwin') {
    throw new Error('Claude setup-token VM launches are available on macOS only.')
  }
  const account = store
    .getSettings()
    .claudeManagedAccounts.find((candidate) => candidate.id === accountId)
  if (!account || account.authMethod !== 'setup-token' || account.managedAuthRuntime === 'wsl') {
    throw new Error('That Claude setup-token account is unavailable.')
  }
  const token = await readManagedClaudeSetupToken(accountId)
  if (!token) {
    throw new Error(
      `Setup token for "${account.label || accountId}" is missing from macOS Keychain.`
    )
  }
  return { CLAUDE_CODE_OAUTH_TOKEN: token }
}

function buildEphemeralEnvironmentName(repoName: string, runtimeId: string): string {
  return `${repoName} VM ${runtimeId.slice(-8)}`
}
