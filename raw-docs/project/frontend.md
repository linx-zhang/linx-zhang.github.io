---
pin: 2
---

# 深入前端：静态托管上的单页应用

这个站点的前端没有服务端渲染，也没有运维面板：构建产物不再入库，`push` 到 `main` 后由 GitHub Actions 跑 lint + test + build，直接把 artifact 发到 Pages。所有「像后端」的能力——账号、文章、评论、备忘录、日常消耗品、共享剪切板、访问统计——都在浏览器里发出，跨域打到 Cloudflare Worker。

这种约束下，前端架构要解决的不是「怎么把页面画出来」，而是三件更硬的事：**在只有静态文件的环境里保住路由与深链**、**把接口契约收敛到一个入口**、**在没有框架兜底的情况下让列表、浮层、权限这些高频结构只有一份实现**。

先给结论：195 个文件、34186 行（`.tsx` 15909 / `.ts` 7456 / `.css` 10821），41 个 CSS 文件，19 个自研组件、4 个通用 hook。规模不大，但每一层都只留一个出口。

## 一、约束反过来决定架构

| 约束 | 直接后果 |
| --- | --- |
| 静态托管，没有服务端路由 | 深链刷新必须靠 `404.html` + `sessionStorage` 兜底 |
| 无 SSR，首屏只有 HTML 外壳 | 首屏内容必须由客户端渲染，因此首包体积直接等于首屏时间 |
| push 即上线，没有灰度 | 接口契约必须前后端同源声明，改一处就要改两处 |
| 后端是独立仓库的 Worker | CORS、错误码、分页参数只能靠约定，不能靠同仓类型共享 |

第三条是这套代码里最容易被忽视的设计动因：`src/constants.ts` 顶部写着「每一条都对应后端的一处约束」。分页大小 20、备忘录正文 2000、文章标题 200、评论 5000、共享剪切板 20000、事件批量 50/20……这些数字在前端只写一次，页面和组件统一引用，避免出现「前端放行、后端 422」的静默不一致。

## 二、入口：三层包裹，八条路由

`main.tsx` 只有一百来行，但顺序是刻意的：

```tsx
<BrowserRouter>
  {/* 错误边界必须在 Provider 外层：Provider 自己崩了也要能显示降级页 */}
  <ErrorBoundary>
    <AuthProvider>
      <ActivityTracker />
      <Routes>…</Routes>
    </AuthProvider>
  </ErrorBoundary>
</BrowserRouter>
```

- `ErrorBoundary` 在最外层，因为 `AuthProvider` 启动时要请求 `/api/auth/me`，它自己出错也要有降级页，而不是白屏。
- `ActivityTracker` 挂在 Provider 内部、路由之外：它需要登录态去批量上报事件，但不该随页面切换重建。
- 路由表本身只有 8 项，集中在 `src/routes.ts` 的 `APP_ROUTES`，页面代码不写裸路径字符串。

### 深链兜底的三步

GitHub Pages 对 `/blog/36` 这类路径没有对应文件，会返回 404 页面。兜底链路是：

1. `public/404.html` 把原始路径写进 `sessionStorage`，然后跳回 `/`；
2. `main.tsx` 在 `BrowserRouter` 初始化**之前**读出路径，用 `history.replaceState` 还原；
3. `isKnownDeepLink()` 做白名单校验，只恢复 `/wiki`、`/blog`、`/tools`、`/admin`、`/profile`、`/r/<code>`、`/space` 下的路径。

第 3 步不是洁癖：`sessionStorage` 的内容可以被同源脚本写入，直接 `replaceState` 到任意 URL 等于把一个开放重定向入口交给外部输入。白名单把它关掉。

### 懒加载只切三刀

`Docs`、`Blog`、`PostDetail` 三块单独成包，理由是它们共享 `react-markdown` / `rehype` / `prism` 这一串重依赖；首页、知识库列表、空间、工具箱、后台保持静态导入，换页不闪占位。工具箱内部再切一刀：二十个工具组件各自 `lazy()`，进 `/tools` 只加载图标列表，点进去才拉对应实现。文件哈希在这一刀之外还有第二层：`hash-wasm` 的 WASM 直到真的开始算哈希时才 `import()`，只打开页面不选算法不付这笔体积。

## 三、数据层：一个函数收口

`src/api/client.ts` 是全站唯一的数据传输入口，`auth` / `blog` / `admin` / `memos` / `consumables` / `clips` 这些模块只提供类型化的接口函数，不自己拼 `fetch`。

收口带来的第一件事是把错误语义定死：

```ts
if (response.status === 401 && !options.skipAuthReset) resetAuth()
```

- **401 才清登录态**：token 失效、密码重置、账号注销都属于这一类。
- **403 是业务结果**：没有权限删这篇文章，不该把用户直接踢下线；文案交给 `errorMessage`。
- `skipAuthReset` 专给登录/注册端点：那边 401 的含义是「这次填的密码不对」，如果也走「清 token + 广播 `auth:unauthorized`」，登录框会被自己的事件关掉，用户看到的现象就是「点登录 → 窗口消失 → 没有任何提示」。

第二件事是让「后端返回了不是 JSON 的东西」也能定位：

```ts
throw new ApiError(response.status, 'invalid_response', '响应不是 JSON，接口地址可能指向了错误的服务')
```

第三件事是信封解包只做一次。后端统一返回 `{ code, detail, data }`，`request<T>()` 校验 `data` 存在后直接返回业务数据，页面拿到的永远是类型化的对象，而不是 `any`。

## 四、列表：两套 hook、一个状态机

站内有 9 个列表（文章、评论、用户、邀请码、日志、分析、备忘录、剪切板记录……）。它们的取数语义只有两种，所以只留两个 hook：

| hook | 语义 | 用在 |
| --- | --- | --- |
| `usePagedList` | 「取一页、替换整页」 | 博客列表、后台各表 |
| `useInfiniteList` | 「先看一页、按需追加」 | 个人空间备忘录 |

`usePagedList` 的注释里写着一句教训：「任何 reload / reset 都不会把数据叠成两遍（个人空间曾因混用两种语义而出现重复条目）」。这句话是这个 hook 存在的全部理由——两种语义混用，症状是列表出现重复行，而且只在特定操作序列下复现。

几个容易写错的细节，现在都在 hook 里解决了：

- **竞态**：effect 里用 `cancelled` 标记，快速切页/切筛选时旧请求的 `then` 不再写入状态。
- **同页刷新**：页码不变不会触发 effect，所以 `reload()` / `goToPage(当前页)` 靠 `reloadKey` 自增来强制重取。
- **受控页码**：博客列表把页码放在 URL 里（分享链接能回到同一页），传 `page` + `onPageChange`，hook 不再自己维护页码，也不会重复 bump。
- **`total` 不糊弄**：接口没给 `total` 就是 `null`，不允许用 `items.length` 冒充——那会让「共 3 条」在第二页也显示 3。

渲染侧对应一个 `ListState`：loading / error / empty / missing 四态的唯一实现。之前每个列表页各写一份同样的占位 markup，文案和重试按钮位置全靠自觉；现在页面只决定「什么时候渲染列表」。`count` 参数解决了一个具体问题：加载中若还留着上一页数据，就不该显示「空空如也」。

## 五、组件与浮层：自研的代价与回报

19 个组件目录 + 4 个通用 hook，没有引入任何 UI 组件库。看着朴素，但代价和回报都很明确：

| 自研件 | 解决的现实问题 |
| --- | --- |
| `Select` / `DatePicker` / `DateRangePicker` | 原生控件在中文日期、范围选择、键盘操作上不可控；原生 `input[type=date]` 的显示格式随浏览器变 |
| `FloatingPanel`（`useFloatingPanel`） | 下拉、日期面板、菜单共用一套定位与关闭逻辑：点外部关闭、Esc 关闭、滚动跟随 |
| `DialogShell` / `Modal` / `ConfirmDialog` | 焦点锁定、Esc、遮罩、层级只有一份实现 |
| `RequirePermission` / `RequireRole` | 权限门是体验层守卫，服务端仍对每个管理请求做权威校验 |
| `ListState` / `RouteFallback` | 三态占位与懒加载占位的统一出口 |
| `AuthMenu` / `AuthModal` / `Avatar` / `ProfileDialog` | 登录、改资料、头像上传这一个闭环 |

`RequirePermission` 的注释特意写了「体验层路由守卫；服务端仍会对每个管理请求做权威校验」——这句话防止后来者把它当成安全边界。前端能做的只是别让用户看到进不去的页面，真正的判定在 Worker 的 `require_permission(code)`。

`Select` 支持 `className` / `panelClassName` / `panelMinWidth` 三个可选参数：页内要改触发器宽度和字号、要让浮层比触发器宽（否则选项文字会折行）都靠它们，公共样式不动。工具箱里 JSON 缩进、SQL 方言与大小写、UUID 版本与数量、时间戳单位共 5 处，就是靠这三个参数接上去的——那里早年写的是原生 `<select>`，外观随系统走，与旁边 36px 的 `tool-button` 是两套语言。新增工具时优先复用 `Select`，不要再写裸 `<select>`。

### 颜色 HEX 输入框为什么不能回写

`ColorTool` 的 HEX 输入框是受控的，但「解析成功就把规范化结果写回输入框」是错的：`#2563eb` 退格到 `#256` 时 `parseColor()` 认得 3 位简写，立刻会被展开成 `#225566`，光标后凭空多出三个字符，用户再也删不干净。所以 `apply()` 带一个 `syncText` 开关：输入框自己触发的解析走 `syncText: false`，只改颜色不改文本；文本在失焦（`commitHex`）时才规范化成完整 HEX。顺带两条：输入允许省略 `#`，认不出的内容也只在失焦时报错，不在打字过程中闪红字。

### 命名转换怎么切词

`src/pages/Tools/naming.ts` 的 `splitWords()` 用三段正则把任意写法切回词列表：小写/数字接大写是驼峰边界，连续大写接大写+小写是缩写边界（`HTTPServer` → `http` + `server`），分隔符统一换空格。数字故意不切——`utf8`、`http2` 是一个词，切了会变成 `utf_8`。八种风格都是同一份词列表的拼接结果，所以 `user_id`、`userId`、`USER_ID` 输出完全一致。缩写不再给用户开关，一律当普通词（`UserId`、`ApiKey`、`HttpClient`，常量层仍是 `USER_ID`）；代价是别的生态的习惯被压掉了，所以 `NAMING_NOTES` 只收 `id`、`url`、`api`、`http`、`json`、`html`、`uuid` 这几个各家写法确实不统一的词，输入命中时在结果下面补一行小字（如「Go、Rust 里常写 UserID」）。常驻对照表和大写开关都删掉了——它们会诱导用户逐条对照，而实际只需要知道「我要的这个词在本项目里怎么写」。

### 日期面板怎么跨年跳

原来的日历只有「上个月 / 下个月」，想回到三年前要按三十多次。现在 `DatePicker` 与 `DateRangePicker` 共用 `src/components/DatePicker/MonthYearPanel.tsx`，面板里是两列 iOS 闹钟式的滚轮：左年右月，滚到哪算哪，中间高亮那行就是待选值，点「确定」才落定、点「取消」原样退回。

滚轮没有自己写惯性：容器 `overflow-y: auto` 配 `scroll-snap-type: y mandatory`，一行固定 34px（`ROW_PX`，CSS 里用 `--date-wheel-row` 同值），`onScroll` 只做 `Math.round(scrollTop / ROW_PX)` 求最近行。两个坑：滚动容器的 `padding` 会算进可视区，首尾两行留白必须用 `.date-wheel-pad` 垫块而不是 padding；`.date-wheel-body` 要 `width: max-content`，否则贯穿两列的中线会把整张卡片划一道。年份范围 1900–2100，键盘 ↑↓ 可逐格微调。

上下边缘的淡出（`mask-image`）挂在**不滚动的** `.date-wheel-body` 上，不挂在每列滚轮上：滚动容器自己带 mask 时，浏览器会按内容层合成，手机上容易出现淡出跟着内容跑、两列各自错位的观感。中线只留上下两条 1px 描边，不再垫半透明底色——那层灰底一旦和两列宽度对不上，看上去就像「阴影跑到年和月中间」，靠字重和字号区分选中值已经够了。

分工是刻意的：面板只回传「某月 1 号」，选中的年 / 月都留在面板内部，父组件拿到月份后照旧 `setViewMonth` 即可；日期层的键盘方向键逻辑不受影响。

同一块面板也被工具箱的**万年历**（`pages/Tools/CalendarTool.tsx`）和个人空间**月历**（`pages/Space/SpaceCalendar.tsx`）复用，两处都把原来的 `<span>` 月份标题换成按钮：点一下整块日历换成年月面板（工具条一起让位，避免出现两套上一页 / 下一页），选完月回到日期视图，选中日定在目标月 1 号。这两个页面不再引 `DateRangePicker.css`，面板头部与翻页按钮的样式由 `MonthYearPanel.css` 自带一份；标题右侧的展开图标是 `components/DatePicker/Chevron.tsx`，五处（两个选择器、面板、两个日历页）共用同一个 SVG，别再拿文字 `⌄` 顶替。

### 股票跟踪为什么把豆包那份 JSON 存本地

豆包返回的是一份「取一次、看几天」的慢数据：四条宽基 30 根 K 线大约几 KB。每次打开页面都重新找豆包要一遍不现实，所以解析成功后 `writeStockCache()` 把原文和关注名单写进 `localStorage`（键 `tools.stock.v1`），首屏 `readStockCache()` 读到就直接渲染，连解析都省一次——缓存里存的是已经 `parseTrackReport()` 过的 `report`，读的时候解析一次并捕获异常。

三条刻意的规则：只有**解析通过**才写缓存（半截 JSON、报错内容留着只会让下次打开先看见错误）；「载入示例」不写缓存（合成数据下次被当成真实行情）；「清空」连缓存一起删。所有读写都包在 try/catch 里，隐私模式下 `window.localStorage` 这个 getter 本身就会抛 `SecurityError`，配额外的 `setItem` 失败（Safari 0 配额）一律静默降级成「没有缓存」，不能因为存不下就让工具页白屏。缓存只存文本，不上传，也不参与任何计算。

### 文件哈希为什么用 WASM

`src/pages/Tools/hash.ts` 把「读文件」和「算哈希」拆开：`hashFile()` 按 8MB 切片读 `Blob.slice().arrayBuffer()`，逐块喂给所有已选算法，所以 20MB 和 2GB 的内存占用一样（只有这几块分片在内存里），进度也是按已读字节算的。

算法走 `hash-wasm` 而不是 `crypto.subtle`：后者只能一次性喂整个 `ArrayBuffer`（大文件必炸），而且没有 MD5——发布方给的校验值里 MD5 仍是最常见的一种。代价是多一个约 40KB 的 WASM，收益是四种算法同一套流式路径、由库保证正确性，不必自己维护一份 MD5 实现。

校验那一侧只做纯函数：`normalizeHash()` 把 `sha256sum` 的 `hash  file` / `*file`、certutil 的两位一空格、`SHA256: ` 前缀统一洗成小写十六进制，`verifyHash()` 再逐算法比对——所以粘贴时大小写、空格、带文件名都不影响结果。这三条规则都有用例，改动时别只测界面。

命中不止一个文件时（同一份文件选了两次、多份拷贝、打包前后的副本），`matchHashAll()` 返回一份 `HashMatch[]`，入口不再只留第一个命中：所有命中的文件卡片一起标 `is-match`、挂「命中」角标，卡片里命中的那一行（`isSameHash()` 判等）单独加粗变绿；裁决文案按命中数分三档——单个写文件名，多个写「与 N 个文件的 SHA-256 一致：a、b、c」，超过 3 个折叠成「a 等 N 个」。逐行高亮是刻意的：同一文件的其他算法行不该跟着变色。

权限码本身也由后端下发：`/api/auth/me` 返回 `permissions` 数组，前端 `usePermission().has(code)` 消费，页面里不写 `role === 'admin'` 这种硬编码。角色改名、加一个 `internal` 角色，前端一行都不用改。

## 六、样式：全局层 + 页面层

44 个 CSS 文件、12768 行，结构是「两层」：

- `styles/layers.css` + `styles/shared.css`：跨页面共用的按钮、错误提示、根级重置。
- 各页面自己的 `*.css`：只写本页布局。

`shared.css` 的存在有个具体原因，注释写得很直白：

> Blog 页是懒加载路由，这些规则若留在 `Blog.css`，先进入 `/admin` 时按钮会没有样式。

同理，`html { scrollbar-gutter: stable }` 是为了修一个很隐蔽的抖动：列表从「短（无滚动条）」切到「长（有滚动条）」时，居中容器会被滚动条宽度推着左右抖——筛选、翻页、空态来回切最容易看见。

页面样式里体量最大的现在是 `pages/Tools/Tools.css`（1846 行），但它只保留工具箱入口、页头与共用表单骨架；各工具自己的 CSS 就近放在组件旁，最大的是 `StockTool.css`（881 行，日 K / 趋势图、指标卡与 RSI 热度条），其次是 `PersonalityTool.css`（815 行）、`ColorTool.css`（353 行）、`QrTool.css`（288 行）、`FinanceTool.css`（262 行）、`ImageTool.css`（254 行）。`pages/Admin/Admin.css`（1205 行）、`pages/Blog/Blog.css`（650 行）仍是页面级合并样式。个人空间已按组件归属拆开：`Space.css` 只留页头、登录门、板块 tab 与视图切换这些外壳（241 行），备忘录 `SpaceMemos.css`（551 行）、消耗品 `SpaceConsumables.css`（510 行）、月历 `SpaceCalendar.css`（414 行）各自就近 `import`，切板块时随组件一起加载。拆的是「谁用这份样式」，不是颜色变量——全站仍直接写 hex，不引入 CSS 变量层。

「不引入颜色变量」说的是写法，不是不能用颜色。真正的规则比"黑白灰"精确一些，值得写全，因为它决定了每一处新界面长什么样。

**界面骨架是一条无彩色阶梯**，不是"三个灰度"。整站取同一套灰阶，层级靠明度差和 1px 细边表达，不靠阴影、不靠品牌色：页面底 `#fbfbfc`，卡片底纯白，分区底与表头 `#f9fafb` / `#f3f4f6`，分隔线 `#e5e7eb`（更强的控件边用 `#d1d5db`），弱化文字 `#9ca3af`，标签 `#6b7280`，正文 `#4b5563` / `#374151`，主文字与实心按钮 `#1f2937`，标题 `#111827`。选中态统一用"反白"：`#1f2937` 实底配白字，不发明彩色描边表示激活。

**语义色走短清单**，不铺满全站，但不是"只准两个颜色"的硬规矩。默认两条：危险与错误是 `#b91c1c` 配 `#fef2f2` 底、`#fecaca` 边；链接与单点强调是 `#2563eb`（正文链接、月历选中日、财经曲线）。真要区分第三种状态，可以加一个新语义色，前提是同一个状态全站只用一个色值、饱和度压住不抢主文字、同一页面语义色不超过三种，并在 CSS 里写下它代表什么。真正要避免的是把语义色当装饰——给标签、图标、卡片描边随手染色，颜色一旦和状态脱钩就不再传递信息，读者只会学会忽略它；想拉开层级优先用灰阶明度、字重和 1px 细边。

**数据可视化是唯一允许跳出灰阶的地方**，但颜色必须真的在编码信息。规则是顺序型单色相色阶：同色相、只调明度，四到五档，饱和度压在 40% 以内。灰阶分档在这里是错的——白底上 `#e5e7eb` 与 `#d1d5db` 肉眼分不开，热力图会退化成一块白板，看图的人分不清"浅"和"没有"；红黄绿同样不行，那是交通灯语义，会被读成"安全/警告/危险"的判定，而这站上的图多数只是在分档。目前授权了两条色阶：暖色梯子 `#87554a` → `#b18d80` → `#ded0c9` → `#f0e7e2`（餐饮红线的 `tierColor`），蓝色 `#2563eb` 配 0.16→0.02 的竖向渐变（财经余额曲线）。新图优先复用，不要另起第三套。维度超过档数时用位置、形状或直接标注扩展，别加第二个色相。

**图形的几何尺寸不跟容器走**，这一条是从一个具体缺陷里总结出来的。后台"每日浏览"的柱宽写的是 `width: 100%`，铺满 `flex: 1` 的槽位——后台内容区 `max-width: 920px`，7 天时每根柱被拉到 100px 宽、高只有 168px，比例接近 1:1.5，看着是七块砖；手机 390px 反而正常，因为柱宽刚好落在 45px 附近，问题只在宽屏暴露。修法不是换图形，而是给柱子一句 `max-width: 56px`：柱宽定住，宽屏只让柱距变大，30 天时柱宽退到槽位的 28px 最小值，照旧横向滚动。中间试过针图（1.5px 竖线 + 顶点），规则没错但看着不够"有量"，最后退回了柱状图加封顶。同类写法（柱宽 = 容器宽 / 类目数）以后直接用 `max-width` 封顶，别指望媒体查询兜。

**选图看的是"趋势还是构成"**：趋势用线或针图，时间轴天然等距、宽度无关；构成和排序用横条，标签直接放行首；二维分布用热力图，格子边长固定；单个数值用大数字卡，不要为了凑图硬画。位置和长度承载数值，颜色只做辅助；反过来只适用于热力图这种二维场景。

### 简历：给人和解析器各留一条路

简历正文不是写死在页面里的，是后端 `resumes.content_html` 存的一段 HTML，`/profile` 取默认那条渲染。好处是后台可改，代价是这段 HTML 必须先过 `utils/resumeHtml.ts` 的 `sanitizeResumeHtml()`——它有标签白名单与类名白名单，**白名单外的 class 会被整条丢掉，标签会连壳一起剥**（不含 `article`，可用的只有 `div/section/header/h1/h2/h3/p/ul/li/span/strong/em/br/hr/a`）。所以新排版要么复用已登记的类名，要么先往 `ALLOWED_CLASSES` 里加，再写 CSS；漏登记的表现是"样式写了但线上没生效"，很容易误判成缓存。

当前版式是 `.ats-resume` 这一套：单栏、780px 居中、无表格无图标无多列，区块名只用标准词（核心摘要 / 技术栈 / 工作经历 / 项目经历 / 教育经历 / 语言与证书），每条 bullet 都是「动词 + 对象 + 数字结果」，时间是 `YYYY.MM – YYYY.MM`。这套写法的目的不是好看，而是让简历解析器能稳定切出公司、职位、起止时间和关键词；花哨的双栏、进度条式技能条、图标代替文字，都会把字段解析成空。

打印链路是 react-to-print 打 `.profile-print-root`，`@page` 定在 `A4 / 15mm 16mm`（`pages/Profile/Profile.css`），打印时 `.profile-preview-wrap` 的 margin、padding 归零。分页有两条硬规则，写在 `styles/resume.css` 的 `.ats-resume` 段里：`.ats-job-head` 带 `break-inside: avoid`（公司名和日期不许分到两页，否则解析出来是"公司无任职时间"），`.ats-job-meta` 带 `break-before: avoid`。改版式时容易忽略这一点——网页看着正常，导出的 PDF 里公司名孤零零留在页尾。

## 七、体积：懒加载的账

最近一次构建的产物：

| 产物 | 体积 | 说明 |
| --- | --- | --- |
| `MarkdownView-*.js` | 917.8 KB | `react-markdown` + `rehype-raw` + `prism` 全在它里面 |
| `index-*.js` | 703.6 KB | 首屏主包：React、Router、布局、首页、列表、空间、后台外壳、简历页 |
| `SqlTool-*.js` | 260.9 KB | SQL 工具按需加载 |
| `index-*.css` | 94.3 KB | 全局 + 首屏页面样式（含后台与简历） |
| `MarkdownView-*.css` | 35.2 KB | `github-markdown-css` + `prism-one-light` |

31 个 JS chunk 合计 2364.8 KB，其中 MarkdownView 一个就占了 38.8%。这块钱花得值：它只在打开文章、知识库阅读、写作预览时出现，首屏不碰它。反过来，主包 703.6 KB 里有相当一部分是「常用页不闪占位」的代价——空间、工具箱、后台外壳、简历页都静态进包，换来的是切页零等待。

CSS 合计 195.7 KB，主包 94.3 KB、MarkdownView 35.2 KB，其余由 Blog、Docs、个人空间和各工具页按需带走。

## 八、几个写进代码里的约定

1. **目录即组件名**：每个组件一个目录，入口固定 `index.tsx`，样式与逻辑同目录。好处是新增组件不用想文件放哪；代价是 `import` 路径里看不到文件名（编辑器里靠目录名辨认）。
2. **页面不写 `fetch`**：所有请求经 `api/*.ts` 的类型化函数 → `request()`。新增一个接口的标准动作是「加一个函数 + 一个类型」，不是「在页面里 `fetch` 一下」。
3. **常量单点**：前后端共用的数字只写 `src/constants.ts`。
4. **错误只抛 `ApiError`**：页面拿到的 `err` 统一走 `errorMessage()` 转文案，不各自 `String(err)`。
5. **懒加载按依赖切，不按页面切**：切的是「共享重依赖」的边界（Markdown 栈），不是「看起来更小的页面」。

## 九、热点与下一步

按行数排，前两名是样式：`Tools.css` 1846（工具箱外壳与入口）、`Admin.css` 1205；个人空间拆完后单文件最大 551。逻辑侧最大的是 `Space/SpaceMemos.tsx` 832 行、`StockTool.tsx` 733（指标卡与图表都在这一个文件里）、`stock.ts` 701、`personality.ts` 632、`Blog/PostDetail.tsx` 518、`Space/SpaceCalendar.tsx` 437；`Space/index.tsx` 是 150 行外壳（登录门 + 页头 + 板块 tab + 视图切换 + 分发），`SpaceConsumables.tsx` 收到 140 行，只留看板编排。

`SpaceConsumables` 已按「数据层 + 展示块」拆开：`useConsumables.ts` 管列表、排序、计数和四个写操作，`ConsumableForm`（新建）、`ConsumableCard`（单卡与用完三选一）、`ConsumableDetail`（字段修正 + 周期历史）各自独立，公用 `consumableFormat.ts` 的类别、状态与数值校验。`SpaceMemos.tsx` 832 行已经把列表、输入区、就地编辑与月历窗口取数编排收在一处，排序单独放 `memoSort.ts` 并有单测；再拆的收益不如前面几处明显。`Admin.css` 1205 行则是后台多个分区共用一个文件，等后台再长分区时，按分区加注释分节比拆文件更实际。

## 十、取舍清单

- 没有 SSR：SEO 与首屏速度都让给了「零运维」；知识库 md 还是运行时渲染，搜索引擎只能看到外壳。
- 没有 UI 库：省掉版本与主题适配，但每个控件都要自己处理键盘、焦点、移动端。
- 常用页静态进包：首包变大，换页不闪。
- 样式按组件归属就近放：改哪个组件只翻一份小文件，代价是切板块时多一次 CSS 请求（已随组件懒加载抵消）。

一句话总结：这套前端不是「组件多得漂亮」，而是把每个高频结构都压成了唯一实现——路由只有一张表、请求只有一个入口、列表只有两套语义、占位只有一份、权限只有一个消费口。规模再翻一倍，新增页面仍然只是「加一条路由 + 一个 api 函数 + 一个页面目录」。


