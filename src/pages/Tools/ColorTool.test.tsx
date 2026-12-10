import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ColorTool from './ColorTool'

function hexInput(): HTMLInputElement {
  return screen.getByLabelText('HEX 颜色') as HTMLInputElement
}

describe('颜色转换页', () => {
  it('HEX 输入框逐字删除时不会被自动展开，能一直删', () => {
    render(<ColorTool />)
    const input = hexInput()
    fireEvent.change(input, { target: { value: '#2563eb' } })
    expect(input.value).toBe('#2563eb')

    // 模拟退格三下：文本必须和用户输入一致，不能被规范成 #225566 之类
    for (const value of ['#2563e', '#2563', '#256']) {
      fireEvent.change(input, { target: { value } })
      expect(input.value).toBe(value)
    }

    // 3 位简写也是合法颜色，颜色跟着变，但文本仍是用户写的 #256
    expect(screen.getByText('#225566')).toBeTruthy()
  })

  it('失焦后才把文本规范成完整 HEX', () => {
    render(<ColorTool />)
    const input = hexInput()
    fireEvent.change(input, { target: { value: '#f80' } })
    expect(input.value).toBe('#f80')
    fireEvent.blur(input)
    expect(input.value).toBe('#ff8800')
  })

  it('省略 # 也认得，失焦补上', () => {
    render(<ColorTool />)
    const input = hexInput()
    fireEvent.change(input, { target: { value: '00ff00' } })
    expect(input.value).toBe('00ff00')
    fireEvent.blur(input)
    expect(input.value).toBe('#00ff00')
    expect(screen.getByText('rgb(0, 255, 0)')).toBeTruthy()
  })

  it('敲一个不合法字符就提示，不用等回车或失焦', () => {
    render(<ColorTool />)
    const input = hexInput()

    fireEvent.change(input, { target: { value: '#2' } })
    expect(screen.getByText(/认不出这个颜色/)).toBeTruthy()
    expect(input.getAttribute('aria-invalid')).toBe('true')

    // 提示不影响输入内容，继续打字也不被改写
    fireEvent.change(input, { target: { value: '#25' } })
    expect(input.value).toBe('#25')
    fireEvent.change(input, { target: { value: '#2563eb' } })
    expect(input.value).toBe('#2563eb')
    expect(screen.queryByText(/认不出这个颜色/)).toBeNull()
  })

  it('已经不可能补成颜色的输入实时提示，且不动输入内容', () => {
    render(<ColorTool />)
    const input = hexInput()

    fireEvent.change(input, { target: { value: '#25g' } })
    expect(input.value).toBe('#25g')
    expect(screen.getByText(/认不出这个颜色/)).toBeTruthy()

    // 改回合法值后提示消失，输入框保留用户写法（不等失焦才展开）
    fireEvent.change(input, { target: { value: '#2563eb' } })
    expect(input.value).toBe('#2563eb')
    expect(screen.queryByText(/认不出这个颜色/)).toBeNull()
  })

  it('提示挂在输入框下方，并用 aria-invalid 标出来', () => {
    render(<ColorTool />)
    const input = hexInput()

    fireEvent.change(input, { target: { value: 'rgb(1,2' } })
    const hint = screen.getByText(/认不出这个颜色/)
    expect(hint.id).toBe('color-hex-hint')
    expect(hint.className).toBe('color-hex-hint')
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(input.getAttribute('aria-describedby')).toBe('color-hex-hint')
    expect(input.className).toContain('is-invalid')
  })
})
