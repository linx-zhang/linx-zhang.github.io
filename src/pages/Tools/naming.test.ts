import { describe, expect, it } from 'vitest'
import {
  ACRONYMS,
  NAMING_REFERENCE,
  NAMING_STYLES,
  convertName,
  disputedWords,
  splitWords,
} from './naming'

describe('切词', () => {
  it('驼峰、下划线、连字符、点、空格都按同一个词列表处理', () => {
    expect(splitWords('pyLang')).toEqual(['py', 'lang'])
    expect(splitWords('py_lang')).toEqual(['py', 'lang'])
    expect(splitWords('PY_LANG')).toEqual(['py', 'lang'])
    expect(splitWords('py-lang')).toEqual(['py', 'lang'])
    expect(splitWords('Py Lang')).toEqual(['py', 'lang'])
    expect(splitWords('py.lang')).toEqual(['py', 'lang'])
  })

  it('连续大写的缩写整体保留：HTTPServer 拆成 http + server', () => {
    expect(splitWords('HTTPServer')).toEqual(['http', 'server'])
    expect(splitWords('parseHTMLResponse')).toEqual(['parse', 'html', 'response'])
    expect(splitWords('userID')).toEqual(['user', 'id'])
  })

  it('数字不拆开：utf8、http2、oauth2 都保持整体', () => {
    expect(splitWords('utf8Text')).toEqual(['utf8', 'text'])
    expect(splitWords('http2Client')).toEqual(['http2', 'client'])
  })

  it('空串和纯分隔符返回空列表', () => {
    expect(splitWords('')).toEqual([])
    expect(splitWords(' _- ')).toEqual([])
  })
})

describe('八种风格', () => {
  it('pyLang 得到 camel / Pascal / snake / 常量 / kebab / dot / title / flat', () => {
    const result = convertName('pyLang')!
    expect(result.values).toEqual({
      camel: 'pyLang',
      pascal: 'PyLang',
      snake: 'py_lang',
      constant: 'PY_LANG',
      kebab: 'py-lang',
      dot: 'py.lang',
      title: 'Py Lang',
      flat: 'pylang',
    })
  })

  it('输入已经是别的风格时得到同一组结果', () => {
    const expected = convertName('pyLang')!.values
    expect(convertName('PY_LANG')!.values).toEqual(expected)
    expect(convertName('py-lang')!.values).toEqual(expected)
    expect(convertName('Py Lang')!.values).toEqual(expected)
  })

  it('缩写大写开关只影响 PascalCase，camelCase 保持小写开头', () => {
    const off = convertName('userId')!
    expect(off.values.pascal).toBe('UserId')
    const on = convertName('userId', { acronymUpper: true })!
    expect(on.values.pascal).toBe('UserID')
    expect(on.values.camel).toBe('userId')
    expect(on.values.constant).toBe('USER_ID')
    expect(on.values.kebab).toBe('user-id')
  })

  it('单段输入所有风格都只有这一段', () => {
    const result = convertName('name')!
    expect(result.values.pascal).toBe('Name')
    expect(result.values.snake).toBe('name')
    expect(result.values.constant).toBe('NAME')
  })

  it('空输入返回 null，由页面提示', () => {
    expect(convertName('')).toBeNull()
    expect(convertName('  ')).toBeNull()
    expect(convertName('_-_')).toBeNull()
  })

  it('风格表与返回的键一一对应', () => {
    const result = convertName('a_b')!
    expect(NAMING_STYLES.map((style) => style.key).sort()).toEqual(Object.keys(result.values).sort())
  })
})

describe('惯用写法表', () => {
  it('id、url 这类缩写被标成有争议，且表里三种写法齐全', () => {
    const ids = NAMING_REFERENCE.map((row) => row.word)
    expect(ids).toContain('id')
    expect(ids).toContain('url')
    for (const row of NAMING_REFERENCE) {
      expect(row.camel.length).toBeGreaterThan(0)
      expect(row.pascal.length).toBeGreaterThan(0)
      expect(row.constant).toBe(row.constant.toUpperCase())
      expect(row.note.length).toBeGreaterThan(10)
    }
    expect(NAMING_REFERENCE.find((row) => row.word === 'id')!.disputed).toBe(true)
  })

  it('表里的缩写都在缩写集合里，避免两处各写一份', () => {
    for (const row of NAMING_REFERENCE) {
      expect(ACRONYMS.has(row.word)).toBe(true)
    }
  })

  it('disputedWords 只挑出有争议的那几个词', () => {
    expect(disputedWords(['user', 'id'])).toEqual(['id'])
    expect(disputedWords(['foo', 'bar'])).toEqual([])
  })
})
