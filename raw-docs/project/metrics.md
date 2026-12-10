---
pin: 4
---

# 代码量与复杂度：这个个人站的真实体量

写这个站的过程中，最容易骗自己的是「感觉」：感觉前端挺大了、感觉后端挺简单。这篇把「感觉」换成数字——全部按真实仓库统计，前端取 `src/`，后端取干净的部署分支工作区，构建产物取最近一次 `npm run build` 的结果。

**口径说明**：行数含空行与注释（不做有效代码折算，因为它更接近维护者实际要读的量）；后端统计排除 `.venv`、`python_modules` 这类依赖目录，只算 `src`、`migrations`、`scripts`；构建体积取 `docs/assets/` 下的实际文件大小。数字会随迭代变化，结论（比例与热点）比绝对值更值得记住。

**统计快照：2026-12-10**。下一次改动后如果行数变了，只更新数字与这行日期，不要改下面的结论口径。

## 一、总量

| 侧 | 文件 | 行数 |
| --- | --- | --- |
| 前端 `src/` | 223 | 42199 |
| 前端 `scripts/`（构建脚本） | 6 | 781 |
| 后端（`src` + `migrations` + `scripts`） | 71 | 9551 |
| 合计 | 300 | 52531 |

前后端行数比 **4.42 : 1**（42199 : 9551）。这个比例很能说明性格：这是一个「以界面为主」的项目，后端只负责把数据写进 D1 再读出来，没有复杂的领域模型。

（后端另有 `tests/` 17 个文件 2859 行，不计入上表——它是验证代码，不是运行时代码。）

## 二、前端：223 个文件怎么分布

按目录：

| 目录 | 行数 | 占比 | 内容 |
| --- | --- | --- | --- |
| `pages` | 32247 | 76.4% | 8 个页面目录 + 后台五个分区 + 21 个工具 |
| `components` | 5562 | 13.2% | 自研组件（组件目录与样式文件各算一份） |
| `api` | 1150 | 2.7% | 模块 + 请求层单测：client / auth / blog / admin / memos / consumables / clips / resumes / errors |
| `utils` | 1124 | 2.7% | 日历、农历、剪贴板、文档索引、格式化、Markdown 编辑、简历净化 |
| `hooks` | 714 | 1.7% | 分页/资源状态 hook 与对应测试 |
| `activity` | 560 | 1.3% | 事件采集与上报（含匿名窗口预算与去重） |
| `styles` | 377 | 0.9% | `layers.css` + `shared.css` |
| 根目录 | 222 | 0.5% | `main.tsx`、`routes.ts`、`constants.ts`、`types.ts` 等 |
| `auth` | 161 | 0.4% | Provider、权限 hook、后台入口权限集合 |
| `types` | 53 | 0.1% | 跨模块共用类型 |
| `test` | 29 | 0.1% | vitest setup |

按扩展名：

| 类型 | 文件 | 行数 |
| --- | --- | --- |
| `.tsx` | 91 | 18853 |
| `.ts` | 87 | 10095 |
| `.css` | 45 | 13251 |

样式占了前端的 **31.4%**——这个比例在「没有 UI 库」的项目里是正常的：按钮、下拉、日期面板、弹窗、表格、后台五分区和 21 个工具页全靠自己的 CSS。工具页样式不再全塞进 `Tools.css`，各工具带一份就近 CSS，最大单文件是 `Tools.css` 本身（1846 行，工具箱外壳与入口），其次是 `StockTool.css`（881 行，K 线 / 趋势图、指标与 RSI 热度条）与 `PersonalityTool.css`（815 行，人格测试的题面与结果卡）。

## 三、后端：71 个文件、9551 行（含迁移/脚本）、54 个端点

按目录：

| 目录 | 行数 | 占比 |
| --- | --- | --- |
| `src/api` | 4027 | 42.2% |
| `src/core` | 1926 | 20.2% |
| `src/services` | 1356 | 14.2% |
| `scripts`（冒烟/运维/文档校验/分层检查，不进 Worker） | 1058 | 11.1% |
| `src/infra` | 398 | 4.2% |
| `src/tasks` | 377 | 3.9% |
| `migrations` | 347 | 3.6% |
| 根（`entry.py`） | 62 | 0.6% |

`src/core` 从几百行涨到近两千，是权限码表、多租户与审计这些「横切」能力落进去的结果——它不属于任何一个资源，也不该散在 router 里。

路由分布：

| 文件 | 行数 | 端点 | 说明 |
| --- | --- | --- | --- |
| `routers/admin.py` | 405 | 6 | 用户管理 + 活动日志 + 分析汇总 |
| `routers/posts.py` | 306 | 7 | 列表/详情/新建/修改/删除/批量删/相邻篇 |
| `routers/activity.py` | 245 | 2 | 登录批量上报 + 匿名窗口 |
| `routers/clips.py` | 221 | 3 | 创建/读/删 |
| `routers/auth.py` | 283 | 5 | 登录/注册/me/改资料/退出 |
| `routers/memos.py` | 233 | 5 | 备忘录 CRUD + 汇总 |
| `routers/comments.py` | 152 | 2 | 评论列表 / 发评论 / 删除（删除挂在 `/comments` 前缀下） |
| `routers/consumables.py` | 512 | 8 | 物品、周期与用完确认 |
| `routers/invites.py` | 96 | 3 | 邀请码列表 / 新建 / 删除 |
| `routers/resumes.py` | 319 | 12 | 简历 CRUD、默认切换、复制、分享签发与撤销 |
| `app.py` | — | 1 | 根路径健康检查 |

每个端点的鉴权、请求与响应形状不再重复列在这里，唯一真源是后端仓库的 `docs/api.md`（`python scripts/check-api-doc.py` 会核对它有没有漏写路由）。

数据侧：**11 张表**（`users`、`posts`、`comments`、`invite_codes`、`activity_events`、`memos`、`cache_entries`、`consumable_items`、`consumable_cycles`、`resumes`、`resume_shares`）、**17 个 migration**、全部增量式；只有 `0012` 为匿名访客重建过一次 `activity_events`，没有全库推倒重建。

## 四、依赖与产物

运行时依赖 **16 个**，devDependencies **11 个**（其中 `vitest` / `@testing-library/react` / `jsdom` 三个只服务于单测，不进产物）：

| 依赖 | 用途 |
| --- | --- |
| `react` / `react-dom` | 19.x |
| `react-router-dom` | 路由 |
| `react-markdown` / `rehype-raw` / `rehype-prism-plus` | 阅读与写作预览 |
| `remark-frontmatter` / `remark-gfm` | frontmatter 处理与表格支持 |
| `sql-formatter` | SQL 工具，按需加载 |
| `diff` | 文本 Diff 的逐行比较，按需加载 |
| `qrcode` | 二维码生成，中心 logo 由 Canvas 二次合成 |
| `hash-wasm` | 文件哈希工具，WASM 直到开始算才加载 |
| `github-markdown-css` / `prism-themes` | 正文与代码高亮样式 |
| `lunar-javascript` | 万年历的农历、节气、节日与法定放假 / 调休数据 |
| `react-to-print` | 简历导出 PDF |

没有一个 UI 组件库、没有一个状态管理库、没有一个数据请求库。这三样通常是包体积的大头，这里全都换成了手写实现——代价是 `pages` 与 `components` 的行数，收益是依赖数量和升级风险。

构建产物：

| 类别 | 文件数 | 体积 |
| --- | --- | --- |
| JS chunk | 32 | 2380.6 KB |
| CSS | 18 | 201.5 KB |

其中 `MarkdownView-*.js` 917.8 KB，占 JS 总量 **38.6%**；首屏主包 `index-*.js` 704.4 KB 占 29.6%。也就是说，**接近四成的 JS 是「只有读文章/写文章时才需要」的 Markdown 栈**，它被完整地关在懒加载边界后面。工具页新增的 `SqlTool`（260.9 KB）和 `QrTool`（30.8 KB）也都是独立 chunk，只有点进对应工具才下载；`DiffTool` 15.0 KB、`StockTool` 30.2 KB，连字符编码与颜色页这种纯逻辑工具更小。

## 五、复杂度热点

按单文件行数排（前后端合并）：

| 文件 | 行数 | 性质 |
| --- | --- | --- |
| `pages/Tools/Tools.css` | 1846 | 工具箱入口 / 页头 / 共用表单骨架 + 餐饮红线那张热力图；工具页样式已按组件拆分 |
| `pages/Admin/Admin.css` | 1206 | 后台五分区共用样式 |
| `pages/Tools/StockTool.css` | 881 | 日 K / 趋势图、指标面板与 RSI 热度条样式 |
| `pages/Space/SpaceMemos.tsx` | 832 | 列表 / 月历共用取数 + 输入区 + 就地编辑 |
| `pages/Tools/PersonalityTool.css` | 815 | 人格测试题面、进度与结果卡 |
| `api/models.py` | 793 | 全资源请求 / 响应模型 |
| `pages/Tools/StockTool.tsx` | 733 | 名单 / 合并 JSON 编排、SVG 日 K 与趋势图、RSI 热度条 |
| `pages/Tools/stock.ts` | 701 | 指标计算：MA / RSI / 波动 / 回撤，纯函数 |
| `pages/Blog/Blog.css` | 650 | 列表 + 详情 + 写作面板 |
| `pages/Tools/personality.ts` | 632 | 题库与四维计分，纯函数 |
| `pages/Space/SpaceMemos.css` | 551 | 备忘录列表 / 月历 / 输入区样式 |
| `components/DateRangePicker/index.tsx` | 522 | 日期范围面板：双月网格 + 快捷项 + 键盘 |
| `pages/Blog/PostDetail.tsx` | 518 | 正文 + 评论 + 上下篇 |
| `api/routers/consumables.py` | 512 | 物品、周期与用完确认 |
| `pages/Space/SpaceConsumables.css` | 510 | 消耗品看板样式 |
| `pages/Space/SpaceCalendar.tsx` | 437 | 月网格 + 当天面板 + 未排到期日折叠 |

两个观察：

1. **样式是行数大户，但结构简单**。`Tools.css` 1846 行里的新增部分主要是餐饮红线那套热力图（格子、指针、图例、快捷价、窄屏适配），各工具页仍自带 `*.css`，工具侧最大的独立样式是 `StockTool.css` 881 行；`Admin.css` 1206 行仍是后台五分区共用。平均每行都是选择器或声明，没有嵌套逻辑，读起来累但改起来不危险。个人空间拆完后，最大单文件 `SpaceMemos.css` 551 行。前端最大的逻辑文件是 `SpaceMemos.tsx` 832 行，其次是 `StockTool.tsx` 733 行与它旁边的纯计算模块 `stock.ts` 701 行；原来的 916 行消耗品组件已拆成 `useConsumables.ts` + 表单 / 单卡 / 详情三块，页面只剩 140 行编排。简历分区也单独拆出了 `ResumeAdmin.css`（366 行），不再往 `Admin.css` 里继续堆。
2. **后端最大的文件性质不同**。`models.py` 793 行是「长而可读」（全是声明），`consumables.py` 512 行、`admin.py` 405 行与 `resumes.py` 319 行是「长而该继续拆」；邀请码三个端点已独立成 `invites.py`（96 行），URL 未变。

局部密度：`src` 的 91 个 `.tsx` 里 323 次 `useState(...)`、43 次 `useEffect(...)`，平均每个文件约 3.5 个状态与 0.5 个副作用——说明没有把全局状态堆到一个 store 里（数字按 `useState(` / `useState<` 这类调用点数，不含 import）。`aria-*` 出现 284 次，无障碍不是补丁式加上的。

## 六、结构性指标：唯一出口的数量

规模之外，更值得数的是「同一件事有几份实现」。这个站的答案是刻意压到 1：

| 结构 | 实现数量 | 位置 |
| --- | --- | --- |
| HTTP 请求入口 | 1 | `api/client.ts`（`src` 内 `fetch` 共 5 处：2 处是 activity beacon、1 处是 `utils/docs.ts` 拉 wiki 索引、1 处是 `Docs/index.tsx` 拉单篇 md、剩下 1 处就是接口的唯一出口） |
| 列表分页语义 | 2 | `usePagedList`（替换）/ `useInfiniteList`（追加） |
| 列表三态占位 | 1 | `components/ListState` |
| 浮层定位与关闭 | 1 | `useFloatingPanel` |
| 权限判定（后端） | 1 | `core/permissions.py` 的码表 + `has_permission` |
| 所有权判定 | 1 | `ensure_resource_permission` |
| 分页参数校验 | 1 | `api/deps.py` 的 `pagination` / `reject_legacy_paging` |
| 错误信封 | 1 | `api/responses.py` 的 `install_error_handlers` |
| 缓存实现 | 1 | `infra/cache.py`（D1 表） |
| 前后端共用常量 | 1 | `src/constants.ts` |

这张表是「可扩展性」的实际度量：新增一个列表页只需要「一条路由 + 一个 api 函数 + 一个页面目录」，不需要重新发明加载态、错误态、分页、权限门。新增一个后端资源也是同样的路径。

## 七、技术债清单

按影响面排序，不是按行数：

| 优先级 | 项 | 现状 | 说明 |
| --- | --- | --- | --- |
| P2 | `Admin.css` 1206 行 | 五分区共用一个文件 | 目前靠注释分节，暂不拆——拆成多文件后按需加载会让后台首屏多出若干请求；简历分区已单独拆出 `ResumeAdmin.css` |
| P2 | `api/models.py` 793 行 | 全资源模型同文件 | 全是声明、无逻辑，按资源拆只改善定位；等下一次大改再动 |
| P2 | 跨仓常量漂移 | `src/constants.ts` 与后端约束各写一份 | 前端 CI 已加 `check-contract.mjs` 对 13 项逐项比对；后端单独改仍要等前端 push 才暴露 |
| P2 | 文章列表与相邻篇两段 SQL | 谓词已复用，SQL 仍分开 | 再加筛选维度时容易只改一处 |
| P3 | 页面级测试仍空缺 | 已有 404 例单测（45 个文件）+ 前后端 CI 闸门 | 覆盖的是「最容易静默出错」的逻辑；页面交互仍靠冒烟脚本与手测 |

## 八、结论

- **体量**：前端 223 个文件（其中 178 个 ts/tsx、45 个 CSS）42199 行；后端 71 个文本文件（含迁移与脚本）9551 行、**54 个端点**、**11 张表**、**17 个 migration**。属于「一个人能完整持有」的规模，任何一处改动都能在半天内评估完影响面。
- **重心**：76.4% 的前端代码在页面层，31.4% 是样式，组件层只占 13.2%——这是「页面驱动」而不是「组件库驱动」的形态，与自研控件的选择一致。
- **复杂度**：热点集中在 `routers/consumables.py`（8 端点同文件）与 `routers/admin.py`（6 端点同文件），外加一处结构性成本（跨仓常量靠契约脚本兜底）。没有隐藏的深坑：没有全局 store、没有循环依赖、没有第二套请求实现。测试与 CI 兜住了最容易静默出错的那几层（请求解包、分页 hook、权限门、常量漂移），页面交互仍靠手测。
- **扩展成本**：新增页面 ≈ 1 条路由 + 1 个 api 函数 + 1 个目录；新增后端资源 ≈ 1 个 router + 1 组模型 + 1 个 migration。这个成本没有随代码量上升而变差，是这套结构最值钱的地方。

