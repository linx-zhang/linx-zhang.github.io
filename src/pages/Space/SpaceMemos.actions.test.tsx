import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const api = vi.hoisted(() => ({
  list: vi.fn(),
  summary: vi.fn(),
  remove: vi.fn(),
}))

const clipboard = vi.hoisted(() => ({ copyText: vi.fn() }))

vi.mock('@/api/memos', () => ({ memoApi: api }))
vi.mock('@/utils/clipboard', () => clipboard)

import SpaceMemos from './SpaceMemos'

const item = {
  id: 7,
  body: '周五前交周报',
  done: false,
  done_at: null,
  due_at: null,
  created_at: '2026-11-28 10:00:00',
  updated_at: '2026-11-28 10:00:00',
}

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  })
  api.list.mockReset()
  api.summary.mockReset()
  api.remove.mockReset()
  clipboard.copyText.mockReset()
  api.list.mockResolvedValue({ items: [item], has_next: false })
  api.summary.mockResolvedValue({ pending: 1, done: 0, due: 0, undated: 0 })
  api.remove.mockResolvedValue(undefined)
  clipboard.copyText.mockResolvedValue(true)
})

describe('SpaceMemos actions', () => {
  it('复制按钮把正文写入剪贴板，并在原位置短暂显示已复制', async () => {
    render(<SpaceMemos userId={1} view="list" />)

    await screen.findByText('周五前交周报')
    fireEvent.click(screen.getByRole('button', { name: '复制' }))

    await waitFor(() => expect(clipboard.copyText).toHaveBeenCalledWith('周五前交周报'))
    expect(await screen.findByRole('button', { name: '已复制' })).toBeTruthy()
  })

  it('点删除先打开确认弹窗，默认聚焦取消，取消不发请求', async () => {
    render(<SpaceMemos userId={1} view="list" />)

    await screen.findByText('周五前交周报')
    fireEvent.click(screen.getByRole('button', { name: '删除' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('删除这条备忘录？')).toBeTruthy()
    expect(within(dialog).getByText('「周五前交周报」')).toBeTruthy()
    expect(api.remove).not.toHaveBeenCalled()

    const cancel = within(dialog).getByRole('button', { name: '取消' })
    await waitFor(() => expect(document.activeElement).toBe(cancel))
    fireEvent.click(cancel)

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(api.remove).not.toHaveBeenCalled()
  })

  it('确认删除后才调用接口并移除条目', async () => {
    render(<SpaceMemos userId={1} view="list" />)

    await screen.findByText('周五前交周报')
    fireEvent.click(screen.getByRole('button', { name: '删除' }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: '删除' }))

    await waitFor(() => expect(api.remove).toHaveBeenCalledWith(7))
    await waitFor(() => expect(screen.queryByText('周五前交周报')).toBeNull())
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('删除失败时保留弹窗和条目，并在弹窗内显示错误', async () => {
    api.remove.mockRejectedValueOnce(new Error('boom'))
    render(<SpaceMemos userId={1} view="list" />)

    await screen.findByText('周五前交周报')
    fireEvent.click(screen.getByRole('button', { name: '删除' }))

    const dialog = await screen.findByRole('dialog')
    fireEvent.click(within(dialog).getByRole('button', { name: '删除' }))

    expect((await within(dialog).findByRole('alert')).textContent).toContain('请求失败')
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.queryByText('周五前交周报')).not.toBeNull()
    expect((within(dialog).getByRole('button', { name: '删除' }) as HTMLButtonElement).disabled).toBe(false)
  })
})
