<!-- [LLM SYSTEM INSTRUCTION & CONTEXT] -->
<!--
You are a senior full-stack/frontend engineer maintaining this repository.
- Repo: linx-zhang.github.io
- Stack: Vite 8（Rolldown）+ React 19.3.1 + TypeScript（verbatimModuleSyntax）+ react-router-dom 7.18.5（BrowserRouter / Routes / Route 的 v6 风格 API）
- Deployment: GitHub Pages，Pages source 设为 **GitHub Actions**。`.github/workflows/build.yml`（`build & deploy`）在 push `main` 时跑 `npm ci` → lint → `npm run check:layers` → test → build，校验产物后用 `upload-pages-artifact` + `deploy-pages` 发布；`npm run build` 仍写 `docs/`（build.outDir、emptyOutDir、base='/'），但 `docs/` 已进 `.gitignore`，产物不入库。SPA 深链刷新由 public/404.html 兜底：把原始路径写入 sessionStorage.spa-fallback-path 后回到根路径，src/main.tsx 在 BrowserRouter 初始化前用 history.replaceState 恢复。
- Backend: Cloudflare Python Worker + FastAPI + D1。`src/api/client.ts` 的 `API_BASE` 默认 `https://linx-api-78i.pages.dev`；本地联调用 `VITE_API_BASE`（如 `.env.development.local` 或命令行）覆盖，构建产物不读该变量时仍走默认。响应统一为 { code, detail, data }，前端 request<T>() 解包 data；错误抛 ApiError(status, code, detail)。
- Core Routes（定义在 src/routes.ts 与 src/main.tsx）:
  - / : Home（RootLayout 内）
  - /wiki : DocsHome（RootLayout -> WikiLayout）
  - /wiki/* : Docs 文档详情（多级 slug）
  - /blog : Blog 列表 + 页内写作面板
  - /blog/:id : PostDetail 文章详情与评论
  - /admin : 管理后台，RequirePermission 的 `anyOf={ADMIN_AREA_PERMISSIONS}`（post:update:any / post:delete:any / user:read:any / activity:read:any / invite_code:read:any / resume:manage:any 任一即可进入，分区各自再校验）；tab 条通过 ?tab=users|posts|resumes|activity|analytics 深链（默认 users），邀请码是独立分区 ?tab=invites，不占 tab 条，入口在用户页标题行
  - /space/memos : 个人空间·备忘录（列表 / 日历 ?view=calendar）；/space/consumables : 个人空间·消耗品；/space 为板块根，默认落备忘录；未登录只显示页内登录门
  - /tools : 工具箱入口（21 张卡片）；/tools/:slug : 单个工具整页（calendar / timestamp / mbti / random / dining / clip / hash / stock / json / naming / sql / regex / diff / jwt / url / cron / color / qr / image / finance / charset）；/tools/clip/:code : 共享剪切板阅读页（免登录，:code 为 32 位 uuid4 hex）
  - /profile : 独立简历页（不套 RootLayout，A4 打印优化），默认简历从后端取，无默认时回退内置模板
  - /r/:code : 简历限时分享短链，同一页面渲染，code 过期 / 撤销 / 简历删除后提示失效
- Auth: 登录/注册成功后 token 存 localStorage（blog_access_token）；AuthProvider 启动时拉 GET /auth/me 获取 user + permissions，并监听 window 的 auth:unauthorized 事件清理登录态。request() 只在 401 时清 token 并广播该事件（403 是「没有这个权限」的业务结果，不清登录态）；登录/注册这类端点传 `skipAuthReset: true`，避免「凭据错」被当成 token 失效把登录框关掉。- Permission codes（后端下发、前端只消费）: account:read:self / account:update:self、post:create|update:own|update:any|delete:own|delete:any、comment:create|delete:own|delete:any、invite_code:read:any|create:any|delete:any、user:read:any|update:any|delete:any|reset_password:any、activity:read:any|write:self、clip:delete:own|delete:any、resume:manage:any。
- User profile: users 有 nickname / first_name / last_name / avatar_url；展示名优先级 昵称 → 「名 姓」→ 邮箱前缀，已删除用户为「已注销」。GET /auth/me 与登录/注册响应带这四字段（无值为 null）；PATCH /auth/me 走 account:update:self，只接受这四字段（传 email/role 会 422），返回完整用户对象（含 permissions）；PATCH /admin/users/{id} 同时接受四字段与 email/role。
- Custom UI（无 antd / 任何第三方 UI 库）: src/components/Select 自定义下拉；src/components/DateRangePicker 自定义日期范围（复用 useFloatingPanel 的定位/翻转/点击外部与 resize+scroll 关闭）；DatePicker 单日选择；src/components/ConfirmDialog + useConfirm；src/components/Modal / DialogShell 通用弹窗；src/components/Avatar 头像（图片加载失败回退首字母）；src/components/MarkdownEditor 写作面板（工具栏命令在 commands.ts）；src/components/AuthMenu、ProfileDialog、AuthModal、RequirePermission、ListState、RouteFallback、ErrorBoundary。DateRangePicker 的 value 为 { from?, to? }（本地日 YYYY-MM-DD），页面按本地日界转 ISO 再交给后端。
- Shared CSS: 跨页共用的控件样式（.blog-button / .comment-submit / .comment-error 等）统一放 src/styles/shared.css 并由 src/main.tsx 引入，跟随主包加载——懒加载页面（Blog）的 CSS 不会在别的页面加载，控件样式写进页面 CSS 会导致 /admin 这类页面出现无样式裸文字按钮。
- Activity tracking: src/activity/useActivityTracker.ts 在登录后上报 page_view（路由变化）、heartbeat（可见时每 60 秒）、page_leave（visibilitychange/pagehide，带 duration_ms，且每个隐藏周期只发一次）。page_leave 用 fetch(..., { keepalive: true }) 携带 Authorization: Bearer，不用 sendBeacon（无法附加请求头）；事件内存队列批量提交，失败静默丢弃。
- Space memos: src/api/memos.ts 调 /memos（GET 列表 / GET /memos/summary 计数 / POST / PATCH / DELETE），全部 self-scoped，owner 由 token 决定。`due_at` 存 **UTC 时刻** `YYYY-MM-DD HH:MM:SS`（前端把「本地那一天的 23:59:59」换算成 UTC 再上送，后端只做字符串比较），列表里标红「今天到期 / 已过期」，不发提醒；勾选完成写入 `done_at`，取消勾选后端清空它；删除是软删除（`deleted_at`）。列表顺序与后端一致：有到期日的按 `due_at` 升序（逾期的自然排最前），没有到期日的排后面、按创建时间倒序；「已完成」分段改按 `done_at` 倒序。列表按 offset 累加「加载更多」，计数单独走 summary 接口（含 `undated`），列表本身不带 total。正文超过 4 行默认折叠，展开/收起放在底部信息行右侧（灰色小字 + 小箭头，`aria-label` 仍保留），短正文不出现该控件。月历只按当前可见网格取 `due_from`/`due_to` 窗口的到期条目，未排到期日另取一页预览，不再为了画一个月把全部备忘录拉回来。
- Space consumables: src/api/consumables.ts 调 `/api/consumables`（GET 全量列表 / POST 新建并开第一轮 / PATCH / DELETE / GET cycles / POST cycles / POST finish / PATCH cycle）。口径是**周期为主**：一次「开封→用完」一行，日常只点一次「用完了」，再选「先不买」或「继续记」；下一轮预计天数取最近至多两轮实测均值。`started_on` / `ended_on` / `due_on` 是**本地日** `YYYY-MM-DD`，请求带 `today=本地日期`，服务端按它现算状态、剩余天数与进度；`quantity` / `unit` 只展示不参与计算。整张卡可点击进入详情，卡内按钮（用完了 / 补货 / 详情）不被卡片点击劫持；两个板块共用页头日期·星期·农历，分别走 `/space/memos` 与 `/space/consumables`。
- Tools: src/pages/Tools/index.tsx 是一张注册表（`slug / label / hint / detail / icon / Component`），渲染顺序就是数组顺序；新增工具只需加一条 + 一条路由。JSON / SQL / 正则 / 文本 Diff / JWT 解析 / URL 编解码 / Cron / 颜色 / 二维码 / 图片压缩 / 复利定投 / 股票跟踪 / 时间戳 / UUID+密码 / 文件哈希 / 万年历 / MBTI+星座这些工具纯本地计算（哈希走 `hash-wasm`，8MB 分块读完再算，WASM 直到真的开始算才 `import()`；Diff 走 `diff` 的逐行比较；颜色选色卡走本地 HSV 换算；二维码走 `qrcode`，中心 logo 由 Canvas 合成；万年历走 `lunar-javascript`，农历、节气、节日与法定放假/调休都按天缓存，页头与工具页共用 src/utils/lunar.ts；股票跟踪不抓行情，只解析豆包返回的合并 JSON，指标、日 K / 趋势图和 RSI 热度条都在本地算）；共享剪切板走后端 src/api/clips.ts（POST /clips 生成 32 位 uuid4 短链、GET /clips/:code 免登录读、DELETE /clips/:code 撤销），内容存 D1 的 cache_entries（`clip:` 前缀、24h TTL），GET 有每 ip 60 次/分 + 每 code 120 次/分的独立预算（429 rate_limited）。复制反馈统一走 src/hooks/useCopy（工具按钮）与 src/utils/clipboard（Markdown 代码块、后台复制），不再各自写 navigator.clipboard。
- 放假与调休（万年历）：`lunar-javascript` 的 `HolidayUtil` 内置国务院放假安排，数据在库里、不联网、不调 API；本站用它画格子角标（`休` / `班`）和详情卡那行「休假 · 国庆节（10 月 1 日 – 10 月 7 日，共 7 天）」。库目前覆盖 **2001–2027**，更远的年份 `getHoliday` 返回 null，页面按「没有安排」静默处理（不会报错、也不会瞎标）。国务院每年 11–12 月公布次年安排，届时 `npm update lunar-javascript` 升版本即可，不用改代码。
- Bundle: 分包做在「重依赖」上，而不是按页面铺开。页面级只懒加载三个把 react-markdown / Prism / rehype 带进来的页面（Docs / Blog / PostDetail）；工具箱的二十一个工具组件各自 `lazy()`（JsonTool / NamingTool / SqlTool / RegexTool / DiffTool / JwtTool / UrlTool / CronTool / ColorTool / QrTool / ImageTool / FinanceTool / DiningTool / StockTool / TimestampTool / RandomTool / ClipTool / HashTool / CalendarTool / PersonalityTool / CharsetTool），写作面板里的 MarkdownView 也是懒加载。Home、DocsHome、Space、Admin、Tools 入口、Profile 仍在主包（`docs/assets/index-*.js`），切常用页不闪占位。
- Styling & UX: 极简低饱和配色（#1f2937 正文、#4b5563 次要文字、#e5e7eb 边框），PC 优先响应式；组件样式就近放在同名 *.css，由组件内 import。
- Print Rule: 所有非打印 UI 加 className="no-print"，@media print 隐藏；简历页使用 A4 版式。
- Resume: 后台 `?tab=resumes` 管理多份 HTML 简历（标题 / 备注 / 正文），默认简历供 `/profile`，分享按 1 小时 / 24 小时 / 7 天 / 30 天签发 12 位短码（`/r/<code>`）。正文入库保留原文，渲染前统一过 `src/utils/resumeHtml.ts` 白名单（标签、类名、`href` 协议），后台编辑器预览与阅读页同一套净化。
- Markdown/HTML Loading: 文档不再经 import.meta.glob 内联进 bundle。构建期 `scripts/build-wiki.mjs` 把 `raw-docs` 下的 md 复制成 `public/wiki/<slug>.md`（运行时用 MarkdownView 渲染，不预渲染 HTML），html 原样保真产成 `public/wiki-files/<slug>.html`（缺 `<html>` 的片段补壳，外链脚本改本地 `/wiki/vendor/`），并产出 `public/wiki/index.json`。**HTML 必须放在 SPA 路由之外**：GitHub Pages 会把 `/wiki/<slug>` 解析成 `/wiki/<slug>.html`，产物留在 `/wiki` 下会让直连/刷新被静态文件截走。前端运行时 `fetch('/wiki/index.json')` 取清单：md 取源文本就地渲染、正文列居中，html 用 iframe 直连（应用型页面固定 85vh，片段式由 `postMessage` 上报高度自适应）。硬约定：html 文档禁止外链 CDN。
-->

# linx-zhang.github.io

基于 **Vite 8 + React 19 + TypeScript + React Router 7** 的个人综合站点：门户首页、Wiki 知识库、博客（含评论与管理）、管理后台、可导出 PDF 的简历页。构建产物输出至 `docs/`（已 gitignore），由 GitHub Actions 在每次 push `main` 后构建并发布 Pages。

维护入口：先读 [`ARCHITECTURE.md`](ARCHITECTURE.md)，那里有页面 / 组件 / API / hooks 的层图、依赖闸门和「改动落在哪」；上线命令看 `AGENTS.md`。

---

## ✨ 核心特性

- **分层路由**：`RootLayout` 提供全站导航、账号菜单与页脚；`WikiLayout` 提供知识库侧边栏；`/profile` 是脱离布局的独立页面
- **窄屏布局**：≤640px 时顶栏拆两行（站点名 + 登录在上、导航通栏在下），导航禁止换行、超出时横向滚动且隐藏滚动条；知识库侧栏在 ≤768px 默认收起，收起后由左上角浮动按钮展开（侧栏真正做到 0 宽，不留空白列）
- **账号体系**：登录 / 注册（邀请码）、权限码驱动的菜单与操作按钮、个人资料弹窗（昵称 / 名 / 姓 / 头像，保存后顶栏即时更新）
- **博客**：文章列表（标题 / 作者模糊筛选、「我的」开关按 `author_id` 精确过滤，条件全部进 URL）、详情、Markdown 渲染、评论与回复、页内写作面板（可切全屏：左写右预览、底部操作条常驻、Esc 退出）
- **管理后台**：文章列表与批量删除、用户管理（资料与账号分段的编辑弹窗、管理员重置密码：可手动指定或自动生成，并一次性展示生效密码）、简历管理（多份 HTML 简历、默认切换、复制为草稿、限时分享短链）、邀请码（独立分区，入口在用户页标题行）、活跃日志、访问分析
- **自定义基础组件**：Select、DateRangePicker、ConfirmDialog、Modal、Avatar 均为自研，未引入第三方 UI 库
- **活跃采集**：登录后 60 秒心跳、路由级 `page_view`、离开时 `page_leave`（带停留时长，`fetch` + `keepalive` 携带 Bearer）
- **静态文档知识库**：构建期只把 `raw-docs` 的 md 复制成 `/wiki/<slug>.md`、html 产成 `/wiki-files/<slug>.html`（放在 SPA 路由之外，避免 Pages 的 `.html` 兜底抢走 `/wiki/<slug>`），站内列表读 `index.json`；md 运行时渲染、可一键全屏阅读，html 用 iframe 直连或独立页打开
- **GitHub 风格排版**：`github-markdown-css` + `react-markdown` + `prism-one-light`
- **专业简历导出**：`react-to-print` 一键导出 PDF，A4 打印样式与 `no-print` 隐藏规则
- **工具箱**：`/tools` 二十一张入口卡，点进去是整页工具——JSON 格式化（树形折叠 / 文本）、命名转换（任意风格进、八种写法出，附缩写惯用写法表）、SQL 格式化和高亮、正则测试（分组 / 高亮 / 替换预览）、文本 Diff（双文件上传 / 行号对照）、JWT 解析（Header / Payload / 过期状态）、URL 编解码（query 参数表可增删排序）、Cron 解析与生成（按本机时区算接下来 5 次）、颜色转换（色卡拖动选色 + HEX / RGB / HSL + WCAG 对比度）、二维码生成（纠错等级 / 导出尺寸 / 中心 logo 方形・圆角・圆形）、图片压缩（JPG / PNG / WebP 转 WebP，可下载）、复利定投（逐年曲线与明细）、餐饮红线（城市 / 区 / 品类选好填团购价，看落在哪一档，热力图按区对照、点格子取价）、股票跟踪（名单 → 提示词 → 合并 JSON，日 K / 趋势切换与 RSI 热度条）、时间戳换算、UUID（v4/v7）+ 密码生成、共享剪切板（24 小时免登录短链）、文件哈希（MD5 / SHA-1 / SHA-256 / SHA-512，拖放即算）、万年历（农历 / 节气 / 放假调休，可跳到空间看当天待办）、MBTI 精简版 + 星座速查（12 组二选一，四维结果，四个维度按钮，点开左右对照说明与场景；生日用数字下拉，选项只显示 1–12 / 1–31，点底部星座卡也能看详情）、字符编码（ASCII 全表 128 码位分控制 / 可打印两张表全量铺开，文本与 UTF-8 · UTF-16LE · GBK 字节互转，逐字符码位表，乱码修复按可读性排序给候选）
- **GitHub Pages 部署**：`.github/workflows/build.yml` 在 push `main` 时 lint + test + build，用 `upload-pages-artifact` / `deploy-pages` 发布 `docs/`，产物不入库；`public/404.html` 兜底 SPA 深链刷新

---

## 🚀 快速开始

### 环境依赖

- Node.js `^20.19.0` 或 `>=22.12.0`（Vite 8 的要求）
- npm

### 常用命令

```bash
# 安装依赖
npm install

# 单独生成知识库产物（md 副本 + html 静态页 + index.json，进 public/wiki/，已在 .gitignore 中）
npm run wiki

# 启动开发服务器（默认 http://localhost:5173；predev 会先跑一次 wiki）
npm run dev

# 类型检查 + 生产构建，产物输出到 docs/（prebuild 会先跑一次 wiki）
npm run build

# 本地预览 docs/ 构建产物
npm run preview

# 运行 oxlint
npm run lint

# 跑单元测试（vitest；文件数/用例数以命令输出为准）
npm run test
```

> `npm run build` 实际执行 `tsc -b && vite build`。构建走 `scripts/build-docs.mjs`：先建到 `docs_build`，校验通过再整目录替换 `docs/`。**构建前先停掉 `npm run dev`**——vite 的文件监听会锁住项目目录，导致目录替换报 `EPERM`。本地构建只为自测，上线由 Actions 做；`docs/` 已进 `.gitignore`，不要 `git add docs`。
>
> **注意**：新增或删除 `raw-docs/` 下的文件后，跑一次 `npm run wiki`（`dev` / `build` 会自动触发），再刷新浏览器。`public/wiki/` 是由源文件生成的，不要手工改。

---

## 🏗️ 架构与路由

```tsx
<BrowserRouter>
  <Routes>
    <Route element={<RootLayout />}>
      <Route path="/" element={<Home />} />
      <Route path="/wiki" element={<WikiLayout />}>
        <Route index element={<DocsHome />} />
        <Route path="*" element={<Docs />} />
      </Route>
      <Route path="/blog" element={<Blog />} />
      <Route path="/blog/:id" element={<PostDetail />} />
      <Route path="/admin" element={<RequirePermission anyOf={ADMIN_AREA_PERMISSIONS}><Admin /></RequirePermission>} />
      <Route path="/space" element={<Space />} />
      <Route path="/tools" element={<Tools />} />
      <Route path="/tools/clip/:code" element={<Tools />} />
      <Route path="/tools/:slug" element={<Tools />} />
    </Route>
    <Route path="/profile" element={<Profile />} />
  </Routes>
</BrowserRouter>
```

- 路由表直接写在 `src/main.tsx`，路径常量集中在 `src/routes.ts`；**Docs / Blog / PostDetail 是 `lazy()` 按需加载**（外面套 `Suspense` + `RouteFallback`），工具箱的每个工具组件也在 `Tools/index.tsx` 里各自 `lazy()`，其余页面静态引入
- `/wiki/*` 由 `Docs` 组件通过 `useParams()['*']` 解析多级 slug
- `/admin` 的 tab 条用查询参数深链：`?tab=users`（默认）、`?tab=posts`、`?tab=resumes`、`?tab=activity`、`?tab=analytics`；邀请码是独立分区 `?tab=invites`，不占 tab 条，入口在用户页标题行「邀请码 →」，从邀请码页可「← 返回用户管理」
- `/space` 放在 `RootLayout` 内（沿用全站导航与页脚），未登录时只渲染页内登录门，不用 `RequirePermission` 踢回；导航「个人空间」项对所有访客常驻（未登录也能看日期、农历与说明）
- `/space` 两种视图：默认「列表」（分页追加），「日历」按 `due_at` 画月网格（周一开头，蓝点待办 / 灰点已完成 / 红点逾期），点某天看当天条目并可直接勾完成；没有到期日的条目收在「未排到期日」折叠区（只预览一页，数量取 summary.undated）。`?view=calendar` 可深链，万年历详情的「查看我的待办」就链到 `/space?view=calendar&date=<当天>`
- `/profile` 不包裹 `RootLayout`，因此没有全站导航与页脚

---

## 🔐 账号与权限

- 登录态：`AuthProvider` 把 token 存 `localStorage` 的 `blog_access_token`，启动时请求 `GET /auth/me`；`usePermission().has(code)` 读取后端下发的权限码
- 路由守卫：`RequirePermission` 负责未登录引导与无权限提示
- 传输层集中在 `src/api/client.ts`：`request()` 负责拼 base、注入 Bearer、解析 `{code,detail,data}` 信封、把错误转成 `ApiError(status, code, detail)`；`API_BASE` 默认线上 Pages 代理，可用 `VITE_API_BASE` 覆盖（业务路径一律拼 `API_ROOT` = `${API_BASE}/api`）
- 401（以及未跳过时的 403）由 `request()` 统一清 token 并广播 `auth:unauthorized`；管理接口传 `skipForbiddenLogout` 以展示后端错误详情
- 后端权限码：`account:*`、`post:*`、`comment:*`、`invite_code:*`、`user:*`、`activity:*`、`clip:*`、`resume:manage:any`（细分为 `*:own` / `*:any` / `*:self`）
- 个人资料：`PATCH /auth/me`（权限 `account:update:self`）只接受 `nickname` / `first_name` / `last_name` / `avatar_url`，不能修改邮箱与角色；管理端 `PATCH /admin/users/{id}` 额外接受 `email` / `role`
- 重置密码：`POST /admin/users/{id}/reset-password`（权限 `user:reset_password:any`，仅管理员可见按钮）可传 `{ password }` 指定新密码，留空则由后端生成 16 位临时密码；生效的密码只在响应的 `data.password` 出现一次（`data.generated` 区分来源）。同时写入 `token_invalidated_at`（迁移 0009 由 `password_changed_at` 改名而来），重置前签发的 token 会立即 401，前端据 `auth:unauthorized` 退出登录
- 展示名优先级：昵称 → 「名 姓」→ 邮箱前缀；已删除用户显示「已注销」。头像统一使用 `Avatar`：有 `avatar_url` 显示图片，加载失败回退首字母

---

## 🧩 管理后台

`/admin` 的 tab 条是五个分区（人 → 内容 → 简历 → 观测），另有不占 tab 条的邀请码分区：

| tab | 内容 |
| --- | --- |
| `posts` | 文章纯列表、全选与单次 `POST /posts/batch-delete` 批量删除 |
| `users` | 用户搜索 / 角色筛选 / 分页；默认按最近活跃倒序（没有活跃记录的按注册时间垫底）；行内操作从左到右为「编辑」「重置密码」「删除」（危险操作固定行尾），角色下拉即时保存并支持失败回滚；「重置密码」先二次确认，可手动填写新密码（留空则由后端生成 16 位临时密码），成功后弹窗一次性展示生效的密码并可一键复制（关闭后无法再查看）；「编辑」弹窗只改资料与邮箱，保存只提交改动字段。标题行右侧是「邀请码 →」入口 |
| `invites` | 独立分区：邀请码创建、列表与撤销；不进 tab 条，只从用户页入口进入，页顶有「← 返回用户管理」 |
| `activity` | 按用户、类型、日期范围筛选活跃日志；日期范围使用自定义 `DateRangePicker`，按本地日界转 ISO；匿名行在用户列显示「匿名 · ip」 |
| `analytics` | 活动分析监控页（`GET /admin/analytics/summary`）：今日新增用户 / 活跃用户 / 匿名访客 / 页面浏览四张数字卡，近 7 / 30 天每日浏览柱图（纯 div，不引图表库），访问者表（身份、IP·地区、浏览次数、停留时长、最近时间），点一行展开该身份停留最久的 8 个页面与口径说明 |

---

## 📈 活跃采集

`src/activity/useActivityTracker.ts` 登录后上报完整事件，未登录访客上报匿名子集（两套端点的口径见下表）：

- `page_view`：路由变化时入队
- `heartbeat`：页面可见时每 60 秒一次
- `page_leave`：`visibilitychange` 进入 hidden 或 `pagehide` 时发送，带 `duration_ms`；同一隐藏周期只发一次（两个事件可能先后触发）
- 事件先进内存队列、批量提交（登录单批最多 50 条、匿名最多 20 条）；离开时用 `fetch(url, { keepalive: true, headers: { Authorization: Bearer … } })`，不用 `sendBeacon`（无法附加认证头）

两台端点的分工，改上报逻辑前先看这张表：

| | 登录（`POST /activity`） | 匿名（`POST /activity/visitor`） |
| --- | --- | --- |
| 鉴权 | `activity:write:self` + Bearer token | 无 |
| 事件 | `page_view` / `heartbeat` / `page_leave` | 只有 `page_view` / `page_leave`（禁 `heartbeat`，否则量级会盖过浏览） |
| 路径 | 不限（含 `/admin`、`/profile`） | 只 `/`、`/blog*`、`/wiki*`（`services/visitor_paths.py` 的同一份 allow-list） |
| 限流 | 每 user 10 秒；带 `page_leave` 的批次每个窗口额外放行一次（且该用户上一条 `page_leave` 已隔一个窗口），其余同样 429 | 每 ip 30 秒；带 `page_leave` 的批次每个窗口额外放行一次（且该 ip 上一条 `page_leave` 已隔一个窗口），其余同样 429 |
| 身份 | `user_id` | `user_id = NULL` + 请求时的 `ip/country/region/city` |

匿名侧客户端还会自己排开批次（`VISITOR_WINDOW_MS = 30s`）：窗口内的 `page_view` 先攒在队列里，等 `page_leave` 一起发，因为服务端对含 leave 的批次无条件放行，这样不会有浏览被 429 静默丢掉。匿名在非公开页（如 `/profile`）完全不留痕。

---

## 🧰 工具箱

`/tools` 是入口页（二十一张图标卡，4 列排布，最后一行按列位置左对齐、不居中），点任意一张进入独占整页的工具；`/tools/<slug>` 与 `/tools/clip/<code>` 共用同一个 `Tools` 组件，靠 `slug` / `code` 分派。入口把万年历、时间戳、MBTI、UUID、餐饮红线、共享剪切板、文件哈希这 7 个日常工具排在最前，股票跟踪接在第 8 位，正好占满首屏前两行。

| slug | 工具 | 数据来源 |
| --- | --- | --- |
| `calendar` | 万年历：月视图带农历、节气、节日与放假 / 调休角标 | 本地（`lunar-javascript`，按天缓存） |
| `timestamp` | 时间戳与日期互转（10 位秒 / 13 位毫秒） | 本地 |
| `mbti` | MBTI 精简版：12 组二选一，E/I・S/N・T/F・J/P 四维结果，四个维度按钮，点开左右对照说明与场景；星座速查：生日用纯数字下拉（1–12 月 / 1–31 日），按公历查太阳星座，点底部星座卡看详情 | 本地（纯数据 + 评分函数） |
| `random` | UUID（v4 / v7）与密码生成 | 本地（crypto） |
| `dining` | 餐饮红线：城市 → 深圳到区、广莞京沪到市，选品类再填团购价，看落在硬红线 / 谨慎 / 正常 / 偏贵哪一档；热力图纵轴是区、横轴是价，同一个价在不同区的深浅一眼可比，点格子直接取价；正餐按双人合计、快餐按单人，两者各有自己的价格轴与快捷价 | 本地（红线写在 `dining.config.ts`；只有宝安、南山的正餐是实测口径，其余标「推算」） |
| `clip` | 共享剪切板：贴日志生成免登录短链 | 后端 `/clips` + D1 cache |
| `hash` | 文件哈希：拖放 / 点选文件，MD5・SHA-1・SHA-256・SHA-512 多选；粘贴一段哈希核对时，所有命中的文件一起标绿，命中行单独加粗 | 本地（`hash-wasm`，8MB 分块，WASM 按需 `import()`） |
| `stock` | 股票跟踪：多名称 → 复制提示词 → 粘回合并 JSON；本地算 MA / RSI / 波动 / 回撤，日 K 与趋势图切换，RSI 冷热条只做提示，不给买卖指令；解析结果与名单存本机缓存，重开页面直接显示上次那轮 | 本地（豆包返回的 OHLC + 结论，不抓行情；`localStorage` 只存文本，不上传） |
| `json` | JSON 格式化 / 压缩 / 树形折叠 | 本地 |
| `naming` | 命名转换：一个词进，camelCase / PascalCase / snake_case / CONSTANT_CASE / kebab / dot / Title / flat 八种出，逐条可复制；缩写按普通词处理（UserId），命中 id、url 这类各家写法不一致的词时补一行小字 | 本地（纯字符串切词，`naming.ts` 无依赖） |
| `sql` | SQL 格式化 + 语法高亮 | 本地（`sql-formatter` 负责排版，`highlight.ts` 自研分词上色，不引 UI / 编辑器库） |
| `regex` | 正则测试：修饰符、捕获组 / 命名组、高亮、替换预览 | 本地（`RegExp`，零宽匹配手动推进，最多展示 100 条） |
| `diff` | 文本 Diff：双文件上传 / 拖放，按行号对照，可忽略行尾空白；结果整段铺在页面上（只做横向滚动），「只看差异」是模式按钮、可全屏；字体 Source Code Pro、字全黑，只有改动行带底色 | 本地（`diff` 的 `diffLines` + `oneChangePerToken`，单边 1 GB / 10 万行上限） |
| `jwt` | JWT 解析：Header / Payload / 过期状态，明确不校验签名 | 本地（Base64URL UTF-8 解码） |
| `url` | URL 编解码：拆 base / query / hash，参数表可启停、增删、排序 | 本地 |
| `cron` | Cron 解析 / 生成：5 段与常用宏，按本机时区列接下来 5 次 | 本地 |
| `color` | 颜色转换：色卡上按住拖动选色，HEX / RGB / HSL / alpha 互转，WCAG 对比度与 AA・AAA 判断 | 本地 |
| `qr` | 二维码生成：纠错等级、导出尺寸、中心 logo（方形 / 圆角 / 圆形、占比 12–30%） | 本地（`qrcode` + Canvas 合成 logo） |
| `image` | 图片压缩：JPG / PNG / WebP 转 WebP / JPEG / PNG，长边上限与质量可调，可下载 | 本地（Canvas 重编码，只缩不放，单张 ≤ 1 GB） |
| `finance` | 复利定投：本金 + 每月定投，逐年曲线与明细 | 本地 |
| `charset` | 字符编码：ASCII 全表（十进制 / 十六进制 / 二进制 / 字符 / 名称可搜，点行复制），文本与 UTF-8 / UTF-16LE / GBK 字节互转，逐字符码位表，贴一段乱码按可读性给修复候选 | 本地（`TextDecoder('gbk')` 懒建反查表补上浏览器缺失的 GBK 编码；Latin-1 手写解码绕开 windows-1252 丢字节） |

### 共享剪切板的接口约定

- `POST /clips`：需登录，body `{ title?, body }`，返回 `{ code, title, body, created_at, expires_at }`；每用户 10 秒一条（429 + `Retry-After`）
- `GET /clips/{code}`：免登录，`code` 与 `clip:<32 hex>` 一一对应，TTL 24 小时；非法码与已过期都回同一个 404，避免探测 key 空间；每 ip 60 次/分、每 code 120 次/分（429）
- `DELETE /clips/{code}`：需登录，owner 或 admin 可撤销
- 没有列表接口：code 就是唯一句柄，服务端不提供枚举；内容落在后端 `cache_entries` 表，靠 cron 清理过期行

### 新增一个工具

1. 在 `src/pages/Tools/` 写组件，导出 `ComponentType<{ code?: string }>`（纯阅读型工具用不到 `code` 也可以忽略）
2. 在 `src/pages/Tools/index.tsx` 的注册表加一条（`slug / label / hint / detail / icon / Component`）；数组顺序就是入口顺序，桌面 4 列，前 8 条是首屏前两行
3. 路由不用动：`/tools/:slug` 已覆盖；需要独立阅读路径时才加一条显式路由
4. 需要复制按钮时用 `useCopy()`，不要自己写 `navigator.clipboard`

---

## 📁 目录结构

```text
linx-zhang.github.io/
├─ index.html               # Vite 入口，挂载 /src/main.tsx
├─ vite.config.ts           # base / outDir 构建配置
├─ src/
│  ├─ main.tsx              # 路由表、懒加载分包、ReactDOM 挂载、404 路径恢复
│  ├─ routes.ts             # 路由常量与深链判定
│  ├─ constants.ts          # 前后端契约常量（分页大小、各字段长度上限、批量上限、心跳间隔）
│  ├─ types.ts              # 跨模块共用的类型
│  ├─ activity/             # ActivityTracker + useActivityTracker（page_view / heartbeat / page_leave）
│  ├─ api/                  # client.ts（fetch 封装 / token / ApiError）、errors.ts（错误文案）、auth.ts、blog.ts、admin.ts、memos.ts、consumables.ts、clips.ts、resumes.ts
│  ├─ auth/                 # AuthProvider、usePermission
│  ├─ components/
│  │  ├─ Layout/            # RootLayout 全站主壳、WikiLayout 知识库子壳
│  │  ├─ Select/            # 自定义下拉（浮层逻辑见 FloatingPanel）
│  │  ├─ DateRangePicker/   # 自定义日期范围（单月日历 + 快捷项 + 键盘）
│  │  ├─ DatePicker/        # 单日选择（空间「到期日」等，复用同一套浮层逻辑）
│  │  ├─ FloatingPanel/     # useFloatingPanel：定位 / 翻转 / 点击外部与 resize+scroll 关闭
│  │  ├─ Modal/             # 通用弹窗（Escape / 遮罩关闭）
│  │  ├─ DialogShell/       # 弹窗外壳（标题 / 内容 / 底部按钮的统一布局）
│  │  ├─ ConfirmDialog/     # useConfirm() 返回 { confirm, dialog }
│  │  ├─ Avatar/            # 头像与 displayName / initialOf
│  │  ├─ AuthMenu/          # 顶栏账号下拉（个人资料、退出登录）
│  │  ├─ ProfileDialog/     # 个人资料弹窗
│  │  ├─ AuthModal/         # 登录 / 注册弹窗
│  │  ├─ RequirePermission/ # 权限守卫
│  │  ├─ MarkdownView/      # Markdown 渲染（知识库 md + 博客正文共用）
│  │  ├─ MarkdownEditor/    # 写作面板：工具栏命令（commands.ts）+ 实时预览
│  │  ├─ ListState/         # 列表加载 / 空 / 错误 / missing 的统一状态块
│  │  ├─ RouteFallback/     # 懒加载页面的 Suspense 占位
│  │  └─ ErrorBoundary/     # 全局错误边界，单页崩溃不白屏
│  ├─ pages/
│  │  ├─ Home/              # 门户首页
│  │  ├─ DocsHome/          # 知识库分类总览
│  │  ├─ Docs/              # 单篇文档（md 就地渲染 / html iframe 直连，支持全屏阅读）
│  │  ├─ Blog/              # 列表 + 写作面板、详情 + 评论
│  │  ├─ Admin/             # 管理后台（PostsTab / InvitesTab / UsersTab / UserEditDialog / ResetPasswordDialog / ResumesTab / ResumeEditor / ShareDialog / ActivityTab / AnalyticsTab）
│  │  ├─ Space/             # 个人空间（备忘录 / 待办 + 自绘日历 + 消耗品周期看板）
│  │  ├─ Tools/             # 工具箱：index.tsx 注册表 + JsonTool / SqlTool / RegexTool / DiffTool / JwtTool / UrlTool / CronTool / ColorTool / QrTool / ImageTool / FinanceTool / StockTool / TimestampTool / RandomTool / ClipTool / HashTool / CalendarTool / PersonalityTool / CharsetTool
│  │  └─ Profile/           # 独立简历页（PDF 导出；默认简历取 API，无默认回退模板）
│  ├─ hooks/
│  │  ├─ useCopy.ts         # 复制按钮统一反馈（copiedKey 区分同屏多个按钮）
│  │  ├─ useResource.ts     # 单次请求的状态机（loading / ready / error / missing）
│  │  ├─ usePagedList.ts    # 分页列表（limit / offset + has_next）
│  │  └─ useInfiniteList.ts # 累加式「加载更多」列表
│  ├─ styles/
│  │  ├─ layers.css         # 层级（z-index）变量
│  │  └─ shared.css         # 跨页共用控件（.blog-button / .comment-submit / .comment-error 等，随主包加载）
│  └─ utils/
│     ├─ docs.ts            # 运行时读取 /wiki/index.json（不再 glob 内联）
│     ├─ useDocs.ts         # useDocList()：目录页 / 侧边栏 / 详情页共用的加载状态
│     ├─ clipboard.ts       # copyText()：clipboard API + execCommand 兜底
│     ├─ format.ts          # 日期 / 文本格式化
│     ├─ calendar.ts        # 自绘日历的日期计算
│     ├─ lunar.ts           # 农历 / 节气 / 节日与放假调休（lunar-javascript，按天缓存）
│     └─ markdownEdit.ts    # 写作面板的文本编辑命令实现
├─ scripts/
│  ├─ build-wiki.mjs        # 构建期镜像 raw-docs（md → .md 副本、html → 静态页）+ index.json
│  ├─ build-docs.mjs        # 先建到 docs_build 再整目录替换 docs/，附带 wiki 入口复制
│  └─ postbuild-wiki-index.mjs # 把 SPA 入口复制成 docs/wiki/index.html，否则 /wiki 会被 Pages 命中 wiki/index.json
├─ raw-docs/                # 笔记源文件；仅 .md / .markdown / .html 参与构建
│  ├─ project/              # 本站工程长文（overview / frontend / backend / metrics，pin 置顶）
│  ├─ notes/                # 语言与工具速查：cpp / golang / js / python / devops 二级主题
│  ├─ systems/              # 企业系统源码解析：统一认证、客服调度、会话与消息、机器人
│  └─ rbac/                 # 多租户 RBAC：元数据、功能/行/列权限、组织、审计与风险
├─ public/                  # favicon.svg（取自 icons.svg 的 #documentation-icon）、icons.svg 图标 sprite、404.html（SPA 深链兜底）
│  └─ wiki/                 # 生成物（gitignore）：<slug>.md、<slug>.html、index.json、vendor/
├─ .cache/wiki-vendor/      # 外链脚本的本地缓存（跨构建复用，gitignore）
├─ .github/workflows/       # build.yml：push main 时 lint + test + build，artifact 直发 Pages
├─ docs/                    # 本地构建产物（gitignore），Actions 发布的就是它
```

---

## 📝 文档渲染机制

知识库是"构建期只镜像源文件 + 运行时读索引渲染"，目的是减少构建产物体积，同时让 Markdown 的排版和博客保持同一套（不再为每篇 md 预渲染一份带内联 CSS 的 HTML）。

### 1. 构建期：镜像 + 索引

`scripts/build-wiki.mjs`（由 `predev` / `prebuild` 自动触发，也可 `npm run wiki` 单独跑）：

- 扫描 `raw-docs/**/*.{md,markdown,html}`，`.py` 等附件不参与
- **Markdown**：原样复制成 `public/wiki/<slug>.md`（frontmatter 只给构建用，不进正文），**不再预渲染 HTML**；标题、摘要从源文本解析出来写进索引
- **HTML**：仍产成 `public/wiki-files/<slug>.html`（与 SPA 路由 `/wiki/<slug>` 解耦，否则 Pages 会把直连/刷新解析到同名 `.html`），原样保真拷贝；两种情况会处理——
  - 文件里没有 `<html>`（片段式文档）：补 `doctype/html/head/meta/title` 外壳，摘掉外链 `<link rel="stylesheet">`，套上同款排版样式
  - 引用了外链脚本（CDN）：构建期下载一次存到 `.cache/wiki-vendor/`，改写为 `/wiki/vendor/<file>` 本地路径
- 产出 `public/wiki/index.json`：`slug / title / type / category / topic / filePath / href / standalone / pin`（md 的 `href` 指向 `/wiki/<slug>.md`，html 的指向 `/wiki-files/<slug>.html`）
- **分类与置顶**：`category` 取 slug 第一段（`project` / `notes` / `systems` / `rbac`），`topic` 取第二段（`python` / `cpp`…）；md 文件头可写 `pin: 1`（正整数越小越靠前），列表排序「置顶在前 + 其余按标题字典序」，分类 chip 按篇数降序

### 2. 运行期：索引 + 分类型渲染

- `src/utils/docs.ts` 的 `loadDocList()` 拉 `/wiki/index.json`（并发共用一次请求、成功后内存缓存），`src/utils/useDocs.ts` 的 `useDocList()` 提供加载/错误状态，`DocsHome`、`WikiLayout`、`Docs` 三处共用
- **md**：`Docs` 页 `fetch('/wiki/<slug>.md')` 后交给 `src/components/MarkdownView` 渲染（按 slug 内存缓存，来回翻不重复请求），正文列 760px 居中
- **html**：`<iframe src="/wiki-files/<slug>.html">` 直连；完整应用型页面（`standalone: true`）固定 `85vh` 页内自滚，片段式页面由页面 `postMessage({ type: 'linx-wiki-height' })` 上报高度撑满
- 全屏阅读：详情页「全屏阅读」进入 `?full=1`，整屏白底、`Esc` 或「退出全屏」返回。md 收成 720px 居中窄栏；html 文档保留宽布局（最宽 1240px、iframe 铺满整屏高度），应用页也能直接全屏跑，不必跳出站外。目录列表里两种文档的行内操作都是「全屏」，要原文另点「源文件」。

### 3. 硬约定

- **HTML 文档禁止外链 CDN**：字体、CSS、JS、图片一律相对路径或内联。构建脚本会把外链脚本本地化并给出提示，但源文件本身仍应遵守这条，否则镜像/断网时排版会崩
- `public/wiki/` 是生成物，不要手改；改内容只改 `raw-docs/`
- md 没有独立静态页，旧的 `/wiki/<slug>.html` 分享链接会失效，需要长期可分享的文档请用 html 形式

### 4. Markdown 在站内其它位置

博客正文与知识库 md 都走 `src/components/MarkdownView`（`react-markdown` + `remark-frontmatter` + `rehype-prism-plus`），共用同一套主题：`github-markdown-css` + `prism-one-light`；每个代码块右上角自动挂「复制」按钮（复制失败时贴 `已复制`/`复制失败` 反馈，非 https 环境退回 `execCommand`）。

---

## 🎨 开发约定

- 正文文字：`#1f2937`；次要文字：`#4b5563`；边框分割线：`#e5e7eb`
- 页面与组件样式就近维护在各自的 `*.css`，通过组件内 `import './xxx.css'` 引入
- 不引入第三方 UI 库；下拉、日期范围、弹窗、确认框均使用 `src/components/` 下的自研组件
- 打印：所有不应出现在 PDF 中的 UI 统一加 `className="no-print"`，`Profile.css` 中使用 `@page { size: A4; margin: 15mm 16mm; }`；`.print-only` 元素仅在打印时显示；简历正文排版与后台预览共用 `styles/resume.css`
- 视觉基线与配色规则、图表选型判据见 **`AGENTS.md` 第 8、9 节**（无彩色单色阶梯 + 语义色短清单 + 数据可视化专用的单色相色阶）。改任何样式前先读那两节，别凭"黑白灰"三个字自由发挥

### 维护清单（上下文重置后先读这一段）

LLM 的上下文会被压缩/丢弃，写进对话的结论等于没写。下面这些是踩过的坑和必须遵守的流程，动手前先对一遍：

**改知识库**

1. 只在 `raw-docs/` 里写源文件，`public/wiki/` 是生成物；新增/删除后跑 `npm run wiki`（`dev`/`build` 会自动触发）。
2. md 一律运行时渲染，**不要**再给 md 建期预渲染 HTML；只有「完整应用页」才用 `.html`（iframe 直连 + 全屏）。
3. html 文档禁止外链 CDN；片段式 html 会被补壳，别手写 `<html>` 外壳。
4. md 的 `href` 指向 `.md`，旧 `/wiki/<slug>.html` 分享链接失效——这是既有取舍，不是 bug。
5. html 产物固定写 `public/wiki-files/`，不要挪回 `public/wiki/`：Pages 会把 `/wiki/<slug>` 解析到 `/wiki/<slug>.html`，文件一回去，直连与刷新就绕过 SPA 了。

**发布**

5. `npm run build` 前先停 `npm run dev`（vite 的文件监听会锁目录）。报 `EPERM: rename docs_build -> docs` 说明没停干净：停 dev → 若 `docs/` 已变成 `.docs-trash` 就把 `docs_build` 改回 `docs` → 删 `.docs-trash` → 重跑。
6. 产物 `docs/` **不入库**（`.gitignore` 有 `/docs/`）。改完代码直接 commit + push 到 `main`，`.github/workflows/build.yml` 会跑 lint + `check:layers` + test + build 并发布 Pages；本地 `npm run build` 只为自测，不要 `git add docs`，也不要手工回写产物。
7. 发布由 Actions 的 artifact 直出，不需要额外的 Pages 静态站点配置。


**验证线上**

8. 探针只用 **GET**：`HEAD` 对已删除的路径也回 200，会得出错误结论。
9. 看 `/wiki` 应返回约 600 字节 SPA 外壳；`/assets/index-*.js`、`/wiki/<slug>.md` 应 200。
10. HTML 文档产物在 `/wiki-files/<slug>.html`，直接访问 `/wiki/notes/js/finance-simulator`（带不带 `?full=1`）现在会落到 404.html 的 SPA，属正常；探针改看 `/wiki-files/notes/js/finance-simulator.html` 是否 200。

**视觉改动**

11. 侧栏宽度与正文居中留白共用 `--wiki-gutter`（定义在 `.wiki-layout`，展开 280px、收起 0），改宽度只改这一处，别两头写死；收起态另由 `.is-collapsed .wiki-main` 让出左侧 48px，给浮动展开按钮腾位置。
12. 纯代码文档被缩窄的根因是「纵向 flex + `margin: auto` → shrink-to-fit」，`.doc-markdown` 必须同时有 `width: 100%` 和 `max-width: 760px`。
13. **图表配色别硬套全站灰阶**：热力图、色阶这种「颜色在编码信息」的图，用一族同色相、只差明度的彩色（4–5 档，饱和度 ≲ 40%）。纯灰阶在白底上分不出层次，看着像坏了一张图；但也不要上红黄绿，那是在暗示「红=危险」，而这站上的图多数只是在分档。
14. **图形尺寸封顶，只让间距伸缩**：柱宽、格边长、线宽用 `max-width` 或固定 px 定住，不要写成「容器宽度 / 类目数」。后台"每日浏览"就是反例——柱宽 `width: 100%` 铺满 `flex: 1` 的槽位，7 天时在 920px 的内容区里每根被拉到 100px 宽，像七块砖；现在 `.analytics-bar` 加了 `max-width: 56px`，宽屏只加大柱距。

**数据接口**

15. 分页列表统一返回 `{items, has_next}`：服务端取 `limit + 1` 条、丢掉多余那条、给 `has_next`（后端 `split_page()`）。前端**只发 `limit`**，不再自己请求 `limit+1` 再切片；`src/hooks/usePagedList.ts`、`useInfiniteList.ts` 与 `blogApi.listPosts` 都按这个形状。
16. 「下一页」按钮只看 `has_next`，不要用 `total` 算：`total` 与当前页来自两条独立语句，并发写入时可能差一条（users / invite-codes 仍返回 `total`，但只用于「共 N 条 / 第 x 页」文案）。
17. 改列表响应形状属于**前后端同批上线**的改动：先后端 deploy、再站点 push；中间几十秒线上列表会因形状不匹配报错，别只改一边就 push。
18. 参数名只有 `limit` / `offset`；`page` / `page_size` 现在会被后端**直接 422**（`reject_legacy_paging()`），不再静默返回第一页。前端 `admin.ts` 也不再给 `limit` 兜 20，默认值只有后端一处真源。

**工具箱**

19. 新增工具只改两处：`src/pages/Tools/` 下的组件 + `Tools/index.tsx` 注册表；`/tools/:slug` 路由已经覆盖，别再写 if-链。
20. 复制一律用 `useCopy()`（要按钮文案反馈）或 `utils/clipboard.copyText()`（只要写入结果），同屏有多个复制按钮时给每个按钮不同的 `key`，否则会一起变「已复制」。
21. 共享剪切板这类免登录链接，凭据只能是随机码本身：不要往 URL 里塞 token，也不要加列表接口。

---

## 🌐 部署到 GitHub Pages

1. 把改动推送到 `main`（**不要提交 `docs/`**，它已在 `.gitignore` 里）
2. `.github/workflows/build.yml` 在 push `main` 时跑 `npm ci` → oxlint → vitest → 契约校验 → 构建 → 产物完整性检查，任何一步红就不发布；job `deploy` 只在 `main` 上把 artifact 发给 Pages
3. 仓库 Settings → Pages 的 Source 固定为 **GitHub Actions**（不是 Deploy from a branch，也没有 `main /docs` 这个分支目录配置）
4. 等待 Actions 的 `deploy` job 完成，访问 `https://linx-zhang.github.io`

本地 `npm run build` 只用于自测；它写出的 `docs/` 与 CI 构建的那份等价，但不参与发布。

### SPA 深链兜底（404.html）

GitHub Pages 为纯静态托管，直接访问或刷新 `/wiki/xxx`、`/blog/xxx`、`/admin`、`/profile` 会命中 404 页面。项目通过 `public/404.html` 自动恢复：

1. `404.html` 仅在路径属于已知深链时，把 `pathname + search + hash` 写入 `sessionStorage`，随后 `location.replace('/?v=' + Date.now())`。带时间戳是为了绕开 GitHub Pages 对 `index.html` 的缓存，避免发布后手机/浏览器仍加载旧资源
2. 入口 `src/main.tsx` 在 `BrowserRouter` 初始化之前读取并清除该值，用 `history.replaceState` 把地址栏恢复为原始路径（时间戳查询参数随之丢掉）
3. React Router 随后正常命中目标路由，用户不会停在 404 或白屏

- 通过站内链接正常跳转时不会触发 404.html
- 发布由 Actions 的 artifact 直出，不经过 Jekyll，产物不需要额外的静态站点标记文件。



