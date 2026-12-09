import { describe, expect, it } from 'vitest'
import {
  ASCII_CONTROL_ROWS,
  ASCII_PRINTABLE_ROWS,
  ASCII_ROWS,
  codePointRows,
  decodeBytes,
  decodeStrict,
  encodeText,
  filterAsciiRows,
  formatHexBytes,
  parseByteInput,
  readabilityScore,
  repairCandidates,
  utf8Bytes,
} from './charset'

describe('字符编码 · ASCII 表', () => {
  it('覆盖 0–127 且控制字符 / 可打印共 128 个', () => {
    expect(ASCII_ROWS).toHaveLength(128)
    expect(ASCII_CONTROL_ROWS).toHaveLength(33)
    expect(ASCII_PRINTABLE_ROWS).toHaveLength(95)
  })

  it('A 的十进制 / 十六进制 / 二进制对得上', () => {
    const row = ASCII_ROWS[65]
    expect(row.char).toBe('A')
    expect(row.hex).toBe('41')
    expect(row.bin).toBe('01000001')
  })

  it('控制字符用占位符并带名称', () => {
    expect(ASCII_ROWS[10]).toMatchObject({ char: '·', printable: false })
    expect(ASCII_ROWS[10].name).toContain('LF')
  })

  it('十进制、十六进制、字符、名称都能过滤', () => {
    // 「65」既命中十进制 65（A），也命中十六进制 65（0x65 = e）
    expect(filterAsciiRows(ASCII_ROWS, '65').map((row) => row.char)).toEqual(['A', 'e'])
    expect(filterAsciiRows(ASCII_ROWS, '0x41').map((row) => row.char)).toEqual(['A'])
    expect(filterAsciiRows(ASCII_ROWS, '换行').map((row) => row.dec)).toEqual([10])
    expect(filterAsciiRows(ASCII_ROWS, '')).toHaveLength(128)
  })
})

describe('字符编码 · 文本与字节', () => {
  it('UTF-8 字节正确', () => {
    expect(utf8Bytes('你')).toEqual([0xe4, 0xbd, 0xa0])
    expect(formatHexBytes([0xe4, 0xbd, 0xa0])).toBe('E4 BD A0')
  })

  it('解析多种字节写法', () => {
    expect(parseByteInput('E4 BD A0')).toEqual([0xe4, 0xbd, 0xa0])
    expect(parseByteInput('e4bda0')).toEqual([0xe4, 0xbd, 0xa0])
    expect(parseByteInput('0xE4,0xBD,0xA0')).toEqual([0xe4, 0xbd, 0xa0])
    expect(parseByteInput('\\xE4\\xBD\\xA0')).toEqual([0xe4, 0xbd, 0xa0])
    expect(parseByteInput('%E4%BD%A0')).toEqual([0xe4, 0xbd, 0xa0])
    expect(parseByteInput('228 189 160')).toEqual([228, 189, 160])
    expect(parseByteInput('')).toBeNull()
    expect(parseByteInput('zz')).toBeNull()
  })

  it('UTF-8 往返', () => {
    const bytes = encodeText('中文 abc', 'utf-8')
    expect(decodeBytes(bytes, 'utf-8')).toBe('中文 abc')
  })

  it('非法 UTF-8 在严格模式下拒绝、宽松模式下出替换符', () => {
    expect(decodeStrict([0xff, 0xfe], 'utf-8')).toBeNull()
    expect(decodeBytes([0xff, 0xfe], 'utf-8')).toContain('\uFFFD')
  })

  it('GBK 双向换算', () => {
    const bytes = encodeText('你好', 'gbk')
    expect(bytes).toEqual([0xc4, 0xe3, 0xba, 0xc3])
    expect(decodeBytes(bytes, 'gbk')).toBe('你好')
  })

  it('逐字符拆出码位', () => {
    const rows = codePointRows('A你')
    expect(rows[0]).toMatchObject({ unicode: 'U+0041', utf8: '41' })
    expect(rows[1]).toMatchObject({ code: 0x4f60, unicode: 'U+4F60' })
    expect(rows[1].gbk).toBe('C4 E3')
  })
})

describe('字符编码 · 乱码修复', () => {
  it('UTF-8 被当 GBK 读能修回来', () => {
    const garbled = decodeBytes(utf8Bytes('你好'), 'gbk')
    const best = repairCandidates(garbled)[0]
    expect(best.result).toBe('你好')
  })

  it('UTF-8 被当 Latin-1 读能修回来', () => {
    const garbled = decodeBytes(utf8Bytes('你好'), 'latin1')
    const results = repairCandidates(garbled).map((item) => item.result)
    expect(results).toContain('你好')
  })

  it('GBK 被当 Latin-1 读能修回来', () => {
    const garbled = decodeBytes(encodeText('你好', 'gbk'), 'latin1')
    const results = repairCandidates(garbled).map((item) => item.result)
    expect(results).toContain('你好')
  })

  it('正常中文不会被乱改，且没有可读性更高的候选', () => {
    for (const item of repairCandidates('你好，世界')) {
      expect(item.score).toBeLessThanOrEqual(readabilityScore('你好，世界'))
    }
  })

  it('可读性打分：乱码低于正常文本', () => {
    expect(readabilityScore('你好')).toBeGreaterThan(readabilityScore('ä½ å¥½'))
    expect(readabilityScore('')).toBe(0)
  })
})
