// @vitest-environment happy-dom

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ClaudeSetupTokenDialog } from './ClaudeSetupTokenDialog'

describe('ClaudeSetupTokenDialog', () => {
  afterEach(cleanup)

  it('submits a friendly label and setup token without displaying the token', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(async () => {})
    render(<ClaudeSetupTokenDialog open onOpenChange={vi.fn()} onSubmit={onSubmit} />)

    const submit = screen.getByRole('button', { name: 'Add setup token' })
    expect(submit.hasAttribute('disabled')).toBe(true)

    await user.type(screen.getByLabelText('Label'), 'Personal')
    await user.type(screen.getByLabelText('Setup token'), 'setup-secret')
    expect(screen.queryByText('setup-secret')).toBeNull()
    await user.click(submit)

    expect(onSubmit).toHaveBeenCalledWith({ label: 'Personal', token: 'setup-secret' })
  })

  it('removes submitted token text from inline errors', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn(async ({ token }: { token: string }) => {
      throw new Error(`Provider rejected ${token}`)
    })
    render(<ClaudeSetupTokenDialog open onOpenChange={vi.fn()} onSubmit={onSubmit} />)

    await user.type(screen.getByLabelText('Label'), 'Personal')
    await user.type(screen.getByLabelText('Setup token'), 'setup-secret')
    await user.click(screen.getByRole('button', { name: 'Add setup token' }))

    expect(await screen.findByText('Provider rejected setup token')).not.toBeNull()
    expect(screen.queryByText(/setup-secret/)).toBeNull()
  })
})
