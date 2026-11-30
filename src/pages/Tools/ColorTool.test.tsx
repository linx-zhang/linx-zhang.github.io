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

  it('认不出的内容只在失焦时提示，不打断输入', () => {
    render(<ColorTool />)
    const input = hexInput()
    fireEvent.change(input, { target: { value: '#12' } })
    expect(screen.queryByText(/认不出这个颜色/)).toBeNull()
    fireEvent.blur(input)
    expect(screen.getByText(/认不出这个颜色/)).toBeTruthy()
  })
})
