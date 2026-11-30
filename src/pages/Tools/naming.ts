/**
 * 变量命名风格转换，纯函数。
 *
 * 输入一个词（任意风格都行：pyLang / py_lang / PY_LANG / py-lang / Py Lang），
 * 先切回「词列表」，再按各语言社区的习惯拼出来。切词的边界规则见 splitWords 注释。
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
  { key: 'camel', label: 'camelCase', usage: 'JS / TS 变量', example: 'pyLang' },
  { key: 'pascal', label: 'PascalCase', usage: '类、组件、类型', example: 'PyLang' },
  { key: 'snake', label: 'snake_case', usage: 'Python、数据库列', example: 'py_lang' },
  { key: 'constant', label: 'CONSTANT_CASE', usage: '常量、环境变量', example: 'PY_LANG' },
  { key: 'kebab', label: 'kebab-case', usage: 'CSS 类、URL、包名', example: 'py-lang' },
  { key: 'dot', label: 'dot.case', usage: '配置键、i18n', example: 'py.lang' },
  { key: 'title', label: 'Title Case', usage: '标题、表头', example: 'Py Lang' },
  { key: 'flat', label: 'flatcase', usage: '极简命名、包名', example: 'pylang' },
]

/**
 * 常见缩写。只在「缩写大写」开关打开时用于 PascalCase，
 * CONSTANT_CASE 无论如何都是全大写。
 */
export const ACRONYMS = new Set([
  'id', 'url', 'uri', 'api', 'http', 'https', 'json', 'html', 'css', 'js', 'ts',
  'sql', 'uuid', 'xml', 'yaml', 'ip', 'ui', 'os', 'db', 'sdk', 'cli', 'jwt',
  'ai', 'io', 'dns', 'tcp', 'udp', 'ssh', 'ftp', 'csv', 'pdf', 'svg', 'png',
  'jpeg', 'jpg', 'ascii', 'utf8', 'sso', 'mfa', 'otp', 'acl', 'sla', 'rgb', 'hsl',
])

/**
 * 切词。顺序有讲究：
 * 1. 小写/数字 → 大写 是驼峰边界（pyLang → py Lang）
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

function pascalWord(word: string, acronymUpper: boolean): string {
  if (acronymUpper && ACRONYMS.has(word)) return word.toUpperCase()
  return capitalize(word)
}

export interface NamingResult {
  words: string[]
  values: Record<NamingStyleKey, string>
}

export interface ConvertOptions {
  /** PascalCase 里的缩写是否全大写：userId → UserID */
  acronymUpper?: boolean
}

/** 认不出输入（空、全是分隔符）时返回 null，交给页面提示 */
export function convertName(input: string, options: ConvertOptions = {}): NamingResult | null {
  const words = splitWords(input)
  if (words.length === 0) return null
  const { acronymUpper = false } = options

  const pascal = words.map((word) => pascalWord(word, acronymUpper)).join('')
  return {
    words,
    values: {
      // camelCase 不受缩写开关影响：userId 一贯这么写，userID 会显得很吵
      camel: words[0] + words.slice(1).map(capitalize).join(''),
      pascal,
      snake: words.join('_'),
      constant: words.join('_').toUpperCase(),
      kebab: words.join('-'),
      dot: words.join('.'),
      title: words.map(capitalize).join(' '),
      flat: words.join(''),
    },
  }
}

export interface NamingReferenceRow {
  word: string
  camel: string
  pascal: string
  constant: string
  /** 一句话说明，只说事实，不硬造标准 */
  note: string
  /** 社区确实分成两派，页面会标「有争议」 */
  disputed?: boolean
}

/**
 * 惯用写法表：缩写嵌进复合词里怎么写，各语言社区并不统一。
 * 这里只列事实和主流选择，不给「唯一正确」的结论。
 */
export const NAMING_REFERENCE: NamingReferenceRow[] = [
  {
    word: 'id',
    camel: 'userId',
    pascal: 'UserId',
    constant: 'USER_ID',
    note: 'Go / Rust / 数据库普遍写 ID（UserID、USER_ID）；JS / Java 多写 Id。同一项目里挑一种用到底即可。',
    disputed: true,
  },
  {
    word: 'url',
    camel: 'callbackUrl',
    pascal: 'CallbackUrl',
    constant: 'CALLBACK_URL',
    note: 'Go 标准库喜欢 URL（RequestURI）；前端生态常写 Url。全大写只出现在常量里。',
    disputed: true,
  },
  {
    word: 'api',
    camel: 'apiKey',
    pascal: 'ApiKey',
    constant: 'API_KEY',
    note: '大多写 ApiKey；少数团队写 APIKey。kebab 里一律 api-key。',
    disputed: true,
  },
  {
    word: 'http',
    camel: 'httpClient',
    pascal: 'HttpClient',
    constant: 'HTTP_CLIENT',
    note: 'Go 写 HTTPClient（net/http 风格），Java / C# 写 HttpClient。',
    disputed: true,
  },
  {
    word: 'json',
    camel: 'jsonBody',
    pascal: 'JsonBody',
    constant: 'JSON_BODY',
    note: 'JSON 三字母以内偏「当普通词」：JsonBody 更常见，JSONBody 也有人用。',
    disputed: true,
  },
  {
    word: 'sql',
    camel: 'sqlQuery',
    pascal: 'SqlQuery',
    constant: 'SQL_QUERY',
    note: '同 JSON：SqlQuery 主流，Go 里也见 SQLQuery。',
  },
  {
    word: 'uuid',
    camel: 'uuidV4',
    pascal: 'UuidV4',
    constant: 'UUID_V4',
    note: '多数代码库把 UUID 当整体词；Go 的 google/uuid 包名就是 uuid。',
    disputed: true,
  },
  {
    word: 'html',
    camel: 'htmlContent',
    pascal: 'HtmlContent',
    constant: 'HTML_CONTENT',
    note: 'Go 写 HTMLContent；前端多写 HtmlContent。',
    disputed: true,
  },
  {
    word: 'os',
    camel: 'osType',
    pascal: 'OsType',
    constant: 'OS_TYPE',
    note: '两个字母的缩写最容易被忽略，OsType 可读性更好；Go 里 OS 也常见。',
  },
  {
    word: 'utf8',
    camel: 'utf8Text',
    pascal: 'Utf8Text',
    constant: 'UTF8_TEXT',
    note: '带数字的缩写不拆开，utf8 当整体词；不要写成 utf_8。',
  },
]

/** 名字里出现这些词时，页面提示「这类缩写各家写法不一」 */
export function disputedWords(words: string[]): string[] {
  const known = new Set(NAMING_REFERENCE.filter((row) => row.disputed).map((row) => row.word))
  return words.filter((word) => known.has(word))
}
