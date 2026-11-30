/**
 * 变量命名风格转换，纯函数。
 *
 * 输入一个词（任意风格都行：pythonLanguage / python_language / PYTHON_LANGUAGE），
 * 先切回「词列表」，再按各语言社区的习惯拼出来。切词的边界规则见 splitWords 注释。
 *
 * 缩写大小写统一按 **Python 生态** 定：缩写当普通词处理（UserId / Url / ApiKey / USER_ID），
 * 不搞 UserID 那种全大写。个别名字在别的生态里有分歧（Go 的 UserID、HTTPClient），
 * 命中时由 NAMING_NOTES 在页面上就地补一句说明，不做常驻表格。
 */

export type NamingStyleKey =
  | 'camel'
  | 'pascal'
  | 'snake'
  | 'constant'
  | 'kebab'
  | 'dot'
  | 'title'
  | 'flat'

export interface NamingStyleMeta {
  key: NamingStyleKey
  label: string
  /** 这个风格通常出现在哪 */
  usage: string
  example: string
}

export const NAMING_STYLES: NamingStyleMeta[] = [
  { key: 'camel', label: 'camelCase', usage: 'JS / TS 变量', example: 'pythonLanguage' },
  { key: 'pascal', label: 'PascalCase', usage: '类、组件、类型', example: 'PythonLanguage' },
  { key: 'snake', label: 'snake_case', usage: 'Python、数据库列', example: 'python_language' },
  { key: 'constant', label: 'CONSTANT_CASE', usage: '常量、环境变量', example: 'PYTHON_LANGUAGE' },
  { key: 'kebab', label: 'kebab-case', usage: 'CSS 类、URL、包名', example: 'python-language' },
  { key: 'dot', label: 'dot.case', usage: '配置键、i18n', example: 'python.language' },
  { key: 'title', label: 'Title Case', usage: '标题、表头', example: 'Python Language' },
  { key: 'flat', label: 'flatcase', usage: '极简命名、包名', example: 'pythonlanguage' },
]

/** 常见缩写，只用来在页面上把这一段标成「缩写」，不参与大小写规则 */
export const ACRONYMS = new Set([
  'id', 'url', 'uri', 'api', 'http', 'https', 'json', 'html', 'css', 'js', 'ts',
  'sql', 'uuid', 'xml', 'yaml', 'ip', 'ui', 'os', 'db', 'sdk', 'cli', 'jwt',
  'ai', 'io', 'dns', 'tcp', 'udp', 'ssh', 'ftp', 'csv', 'pdf', 'svg', 'png',
  'jpeg', 'jpg', 'ascii', 'utf8', 'sso', 'mfa', 'otp', 'acl', 'sla', 'rgb', 'hsl',
])

/**
 * 切词。顺序有讲究：
 * 1. 小写/数字 → 大写 是驼峰边界（pythonLanguage → python Language）
 * 2. 连续大写 + 大写后接小写 是缩写边界（HTTPServer → HTTP Server）
 * 3. 分隔符统一成空格（下划线、连字符、点、斜杠、空格）
 *
 * 数字故意不切开：utf8、http2、oauth2 是一个词，切了反而会把 utf8 变成 utf_8。
 */
export function splitWords(input: string): string[] {
  const trimmed = input.trim()
  if (!trimmed) return []
  const normalized = trimmed
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .replace(/[_\-.·/\\\s]+/g, ' ')
  return normalized
    .split(' ')
    .map((word) => word.trim())
    .filter(Boolean)
    .map((word) => word.toLowerCase())
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1)
}

export interface NamingResult {
  words: string[]
  values: Record<NamingStyleKey, string>
}

/** 认不出输入（空、全是分隔符）时返回 null，交给页面提示 */
export function convertName(input: string): NamingResult | null {
  const words = splitWords(input)
  if (words.length === 0) return null

  return {
    words,
    values: {
      camel: words[0] + words.slice(1).map(capitalize).join(''),
      pascal: words.map(capitalize).join(''),
      snake: words.join('_'),
      constant: words.join('_').toUpperCase(),
      kebab: words.join('-'),
      dot: words.join('.'),
      title: words.map(capitalize).join(' '),
      flat: words.join(''),
    },
  }
}

export interface NamingNote {
  word: string
  note: string
}

/**
 * 缩写提示。默认规则已经是 Python 生态的写法，这里只在名字里出现这些词时
 * 补一句「别的生态怎么叫」，避免把一整张对照表常驻在页面上。
 */
export const NAMING_NOTES: Record<string, string> = {
  id: '按 Python 生态写 UserId / USER_ID；Go、Rust 代码库常写 UserID，改别人项目时跟着对方规范。',
  url: '按 Python 生态写 Url（callback_url → CallbackUrl）；Go 标准库偏 URL。',
  api: '按 Python 生态写 Api（ApiKey）；少数后端团队写 APIKey。',
  http: '按 Python 生态写 Http（HttpClient）；Go 写 HTTPClient。',
  json: '按 Python 生态写 Json（JsonBody）；JSONBody 少见。',
  html: '按 Python 生态写 Html（HtmlContent）；Go 写 HTMLContent。',
  uuid: '按 Python 生态写 Uuid（UuidV4）；包名本身还是 uuid。',
  sql: '按 Python 生态写 Sql（SqlQuery）；SQL_QUERY 是常量写法，不冲突。',
  os: '按 Python 生态写 Os（OsType）；Go 里 OS 也常见。',
  utf8: 'utf8 当一个整词，不要拆成 utf_8。',
}

/** 挑出这次输入里值得提示的词，按出现顺序、去重 */
export function notesFor(words: string[]): NamingNote[] {
  const seen = new Set<string>()
  const notes: NamingNote[] = []
  for (const word of words) {
    if (seen.has(word)) continue
    const note = NAMING_NOTES[word]
    if (!note) continue
    seen.add(word)
    notes.push({ word, note })
  }
  return notes
}
