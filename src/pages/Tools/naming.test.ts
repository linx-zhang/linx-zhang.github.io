import { describe, expect, it } from 'vitest'
import {
  ACRONYMS,
  NAMING_NOTES,
  NAMING_STYLES,
  convertName,
  notesFor,
  splitWords,
} from './naming'

describe('切词', () => {
  it('驼峰、下划线、连字符、点、空格都按同一个词列表处理', () => {
    expect(splitWords('pythonLanguage')).toEqual(['python', 'language'])
    expect(splitWords('python_language')).toEqual(['python', 'language'])
    expect(splitWords('PYTHON_LANGUAGE')).toEqual(['python', 'language'])
    expect(splitWords('python-language')).toEqual(['python', 'language'])
    expect(splitWords('Python Language')).toEqual(['python', 'language'])
    expect(splitWords('python.language')).toEqual(['python', 'language'])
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
  it('Python Language 两个词得到完整八种写法', () => {
    const result = convertName('Python Language')!
    expect(result.values).toEqual({
      camel: 'pythonLanguage',
      pascal: 'PythonLanguage',
      snake: 'python_language',
      constant: 'PYTHON_LANGUAGE',
      kebab: 'python-language',
      dot: 'python.language',
      title: 'Python Language',
      flat: 'pythonlanguage',
    })
  })

  it('输入已经是别的风格时得到同一组结果', () => {
    const expected = convertName('pythonLanguage')!.values
    expect(convertName('PYTHON_LANGUAGE')!.values).toEqual(expected)
    expect(convertName('python-language')!.values).toEqual(expected)
    expect(convertName('Python Language')!.values).toEqual(expected)
  })

  it('缩写按 Python 生态当普通词：UserId 而不是 UserID', () => {
    const result = convertName('userId')!
    expect(result.values.pascal).toBe('UserId')
    expect(result.values.camel).toBe('userId')
    expect(result.values.constant).toBe('USER_ID')
    expect(result.values.kebab).toBe('user-id')
    expect(convertName('htmlContent')!.values.pascal).toBe('HtmlContent')
    expect(convertName('apiKey')!.values.pascal).toBe('ApiKey')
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

describe('缩写提示', () => {
  it('名字里有 id 时才给提示，并说明 Python 生态的写法', () => {
    const notes = notesFor(['user', 'id'])
    expect(notes).toHaveLength(1)
    expect(notes[0].word).toBe('id')
    expect(notes[0].note).toContain('UserId')
  })

  it('普通词不给提示，列表保持为空', () => {
    expect(notesFor(['python', 'language'])).toEqual([])
  })

  it('同一个词只提示一次，多个命中按出现顺序排列', () => {
    const notes = notesFor(['url', 'user', 'id', 'url'])
    expect(notes.map((item) => item.word)).toEqual(['url', 'id'])
  })

  it('所有提示词都在缩写集合里，文案也不是空串', () => {
    for (const [word, note] of Object.entries(NAMING_NOTES)) {
      expect(ACRONYMS.has(word)).toBe(true)
      expect(note.length).toBeGreaterThan(10)
    }
  })
})
