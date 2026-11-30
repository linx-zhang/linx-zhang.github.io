/**
 * 变量命名风格转换，纯函数。
 *
 * 输入一个词（任意风格都行：user_id / userId / USER_ID），先切回「词列表」，
 * 再按八种常见风格拼出来。
 *
 * 缩写当普通词处理：userId → UserId、USER_ID，不做 UserID 那种全大写。
 * 少数缩写在别的生态里写法不一样（Go 的 UserID、HTTPClient），命中时由
 * NAMING_NOTES 在页面上补一行小字，不做常驻对照表。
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
  { key: 'camel', label: 'camelCase', usage: 'JS / TS 变量', example: 'userName' },
  { key: 'pascal', label: 'PascalCase', usage: '类、组件、类型', example: 'UserName' },
  { key: 'snake', label: 'snake_case', usage: 'Python、数据库列', example: 'user_name' },
  { key: 'constant', label: 'CONSTANT_CASE', usage: '常量、环境变量', example: 'USER_NAME' },
  { key: 'kebab', label: 'kebab-case', usage: 'CSS 类、URL、包名', example: 'user-name' },
  { key: 'dot', label: 'dot.case', usage: '配置键、i18n', example: 'user.name' },
  { key: 'title', label: 'Title Case', usage: '标题、表头', example: 'User Name' },
  { key: 'flat', label: 'flatcase', usage: '极简命名、包名', example: 'username' },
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
 * 1. 小写/数字 → 大写 是驼峰边界（userName → user Name）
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
 * 缩写提示：只收「各家写法确实不统一」的词，一句话说清另一种写法。
 * 页面只在输入命中这些词时，才在结果下面补一行小字。
 */
export const NAMING_NOTES: Record<string, string> = {
  id: 'Go、Rust 里常写 UserID，跨项目时跟着对方规范。',
  url: 'Go 标准库写 URL（RequestURI），前端多写 Url。',
  api: '多数写 ApiKey，少数团队写 APIKey。',
  http: 'Go 写 HTTPClient，Java、C# 写 HttpClient。',
  json: 'JsonBody 更常见，JSONBody 也有人用。',
  html: 'Go 写 HTMLContent，前端多写 HtmlContent。',
  uuid: '多数当整体词 UuidV4，Go 的包名本身是 uuid。',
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
