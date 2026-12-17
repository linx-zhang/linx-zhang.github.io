# 个人站 · 上线与运维速查

给 AI 助手和未来的自己看的操作手册。**先读这一页，不要凭记忆猜命令。**
（本文件只记"怎么跑、怎么验证、哪里会炸"，外加第 8、9 节的视觉语言硬约束——那条不讲就一定会被改坏；业务说明见 `README.md`，**分层与改动落点见 `ARCHITECTURE.md`**。）

## 0. 两个仓库、两个线上

| 角色 | Windows 路径 | Linux 路径（例：internal-ai-01） | 远程 | 线上 |
|---|---|---|---|---|
| 前端静态站 | `D:\this_code\test\我的笔记\linx-zhang.github.io` | `~/repositories/tools/linx-zhang.github.io` | `linx-zhang/linx-zhang.github.io` | `https://linx-zhang.github.io`（Pages Source = GitHub Actions） |
| 后端 Worker | `D:\this_code\cloudflare-workers\api-worker` | `~/repositories/tools/cf-api-worker` | `linx-zhang/cf-api-worker`（public） | `https://api-worker.linx-zhang.workers.dev` |
| Pages 代理 | — | — | — | `https://linx-api-78i.pages.dev`（前端默认 `API_BASE`） |

后端：D1 `api-worker-db`（id `dbea30d3-6a51-4c5c-a389-4f454f81ce9f`），入口 `src/entry.py`，两个 cron（UTC）：`15 18 * * *` 日更清理（= 北京时间 02:15）、`0 * * * *` 每小时折分析账本。

**本地联调前端 API**：`src/api/client.ts` 的 `API_BASE` 默认线上代理；开发时用 `VITE_API_BASE` 覆盖（推荐 `.env.development.local`，已在 `*.local` gitignore）。例：`VITE_API_BASE=http://127.0.0.1:8787 npm run dev`，或指到本机 `pywrangler dev` 端口。

## 1. 上线前会跑什么（前端，CI 自动）

push 到 `main` 触发 `.github/workflows/build.yml`，job `build` 依次执行，任何一步红就不发布：

| # | 步骤 | 命令 |
|---|---|---|
| 1 | 装依赖 | `npm ci`（node 22 + npm 缓存） |
| 2 | 静态检查 | `npm run lint` → **oxlint** |
| 3 | 分层依赖 | `npm run check:layers` → **scripts/check-layers.mjs** |
| 4 | 单元测试 | `npm test` → **vitest run**（数量以输出为准，勿把文档里的旧数字当闸门） |
| 5 | 契约漂移 | `git clone --depth 1 .../cf-api-worker.git /tmp/cf-api-worker` 后 `node scripts/check-contract.mjs --api /tmp/cf-api-worker` |
| 6 | 构建 | `npm run build` = **`tsc -b`** + `node scripts/build-docs.mjs` |
| 7 | 产物完整 | `docs/index.html`、`docs/404.html`、`docs/wiki/index.json`、`docs/assets/` 存在 |
| 8 | 上传 | `actions/upload-pages-artifact@v3`（path `docs`） |

job `deploy` 只在 `refs/heads/main` 跑（PR 只验不发布），`concurrency: pages / cancel-in-progress: false`，不会把线上停在半截版本。
`docs/` 不入库——发布物就是 CI 刚构建出来的那份，所以本地不需要、也不应该再提交构建产物。

**顺序陷阱**：第 5 步 clone 的是后端 **main**。常量两边一起改时，**后端先 push**，否则前端 CI 必红。

**提交信息禁止带 AI 工具署名 trailer**：`Co-authored-by: Grok Build`、`Cursor`、`Claude` 这类尾行一律不许写，作者只保留 `Linx <133340140+linx-zhang@users.noreply.github.com>`。提交前扫一眼 `git log -1 --pretty=%B`；已经进了 main 再想删只能 amend + `git push --force-with-lease` 重写历史（2026-12-17 发生过一次，两个仓库都重写过），代价远高于提交前多看一眼。

## 2. 上线前会跑什么（后端，CI 验、手工部署）

push 到 `main`、PR、手动触发都会跑后端 `.github/workflows/ci.yml`：`uv sync --frozen`、`pytest`、`ruff check src tests scripts`、`scripts/check-layers.py`、`scripts/check-api-doc.py`。`tests/test_migrations.py` 还会查迁移文件名、编号连续性和空文件。**CI 不部署、不碰线上 D1**，`pywrangler deploy` 仍要手工执行。细则与坑以**后端仓库 `AGENTS.md`** 为准；下面是速查。

**要求**：Python **3.14**（`UV_PYTHON=3.14`）、**uv ≥ 0.13.4**（`pywrangler` 会检查；系统自带偏旧时用单独新版 uv 或 `uv self update`）。

### Linux / bash

```bash
export UV_PYTHON=3.14
cd ~/repositories/tools/cf-api-worker   # 或你的 clone 路径

uv run --frozen pytest -q               # 数量以输出为准
uv run --frozen ruff check src tests scripts
uv run --frozen python scripts/check-layers.py
uv run --frozen python scripts/check-api-doc.py   # routes 与 docs/api.md 行数应相等

# 只在改了 migrations/*.sql 时（不要加 --yes）
yes | npx wrangler d1 migrations apply api-worker-db --remote

uv run --frozen pywrangler deploy       # 输出 Current Version ID，记下来
```

本地空库（仅 `--local`）：

```bash
npx wrangler d1 migrations apply api-worker-db --local
bash scripts/agent/seed-local.sh        # 写入邀请码 LOCAL-DEV-BOOT（admin）
# 再 uv run --frozen pywrangler dev，用该邀请码注册
```

### Windows / PowerShell

`Bash` 工具不可用时一律 PowerShell。**部署必须带完整 PATH**（缺 `System32` 会在 Pyodide 启动器里报 `findstr` 找不到；缺 nodejs 报 `No node executable`）：

```powershell
$env:Path = "C:\Users\LinxZhang\.local\bin;C:\Program Files\nodejs;C:\Windows\System32;C:\Windows;" + $env:Path
$env:UV_PYTHON = "3.14"
Set-Location -LiteralPath "D:\this_code\cloudflare-workers\api-worker"

uv run --frozen pytest -q               # 数量以输出为准
uv run --frozen ruff check src tests scripts
uv run --frozen python scripts/check-layers.py
uv run --frozen python scripts/check-api-doc.py

# 只在改了 migrations/*.sql 时（不要加 --yes，会吐 help 并崩溃）
"y" | .\node_modules\.bin\wrangler.cmd d1 migrations apply api-worker-db --remote

# 只在改了依赖时；--upgrade 才会让 pydantic-core 挑到有 wheel 的版本
& ".venv\Scripts\pywrangler.exe" sync --upgrade

& ".venv\Scripts\pywrangler.exe" deploy     # 输出 Current Version ID，记下来
```

冒烟（部署完必做）：

```powershell
Invoke-WebRequest "https://api-worker.linx-zhang.workers.dev/"
Invoke-WebRequest "https://api-worker.linx-zhang.workers.dev/api/posts?limit=3&offset=0"
```

```bash
curl -sS "https://api-worker.linx-zhang.workers.dev/"
curl -sS "https://api-worker.linx-zhang.workers.dev/api/posts?limit=3&offset=0"
```

### 后端命令的五个坑

1. **`--yes` 不能用**：`wrangler d1 migrations apply` 带 `--yes` 会打印 help 后进程崩溃（`UV_HANDLE_CLOSING`）。用 `"y" | ...` / `yes | ...` 走非交互确认。
2. **解释器版本**：`compatibility_date` 已越过 Pyodide 3.14 分界日，`pywrangler` 按 **3.14** 编依赖，`pylock.toml` 的 `requires-python >=3.14.2` 会和 3.12 本地解释器冲突。故 `UV_PYTHON=3.14`，`.python-version` 也是 `3.14`。
3. **uv ≥ 0.13.4**：旧 uv（如 0.12）跑 `pywrangler` 会直接报错要求升级。
4. **`pylock.toml` 是 gitignore 的生成物**：删掉不会丢东西，`pywrangler sync` 会重建；真正入库的是 `uv.lock`（`uv run --frozen` 依赖它）。
5. **Windows 上 `uv run` 包 `pywrangler` 可以，但 PATH 必须已补全**，否则报错发生在启动器里、不在 Python 侧。

### D1 查询的坑

- SQL **必须单行**，多行报 `incomplete input`。
- `PRAGMA auto_vacuum/page_count/freelist_count` 被拒（`ITE_AUTH` / 7500），`page_size` 可读。
- 读线上（Windows）：`& ".\node_modules\.bin\wrangler.cmd" d1 execute api-worker-db --remote --json --command "<单行 SQL>"`。
- 读线上（Linux）：`npx wrangler d1 execute api-worker-db --remote --json --command "<单行 SQL>"`。

## 3. 契约常量（13 项，CI 挡漂移）

真源在**后端**，前端 `src/constants.ts` 是手抄副本，`scripts/check-contract.mjs` 的 `CHECKS` 表逐项比对：

`PAGE_SIZE=20`（`deps.py:DEFAULT_PAGE_LIMIT`）、`MEMO_BODY_MAX=2000`、`POST_TITLE_MAX=200`、`COMMENT_BODY_MAX=5000`、`CLIP_TITLE_MAX=80`、`CLIP_BODY_MAX=20_000`、`ACTIVITY_MAX_BATCH=50`、`ACTIVITY_MAX_VISITOR_BATCH=20`、`BATCH_DELETE_MAX=50`、`ACTIVITY_VISITOR_WINDOW_MS=30_000`（单位差 ×1000）、`RESUME_TITLE_MAX=100`、`RESUME_NOTE_MAX=200`、`RESUME_HTML_MAX=50_000`。

改任何一边的数值都要同时改另一边，否则 CI 红。新增常量记得加进 `CHECKS` 表并本地跑一次：

```bash
# Linux：相对路径即可
node scripts/check-contract.mjs --api ../cf-api-worker
```

```powershell
node scripts/check-contract.mjs --api "D:\this_code\cloudflare-workers\api-worker"
```

脚本退出码约定：`0` 一致、`1` 漂移、`2` 找不到后端仓库（CI 里算失败，不会静默通过）。

## 4. 线上接口口径（别踩）

- 业务接口统一挂在 **`/api`** 下：`GET /api/posts`、`/api/memos`…（后端 `src/api/app.py` 的 `API_PREFIX`）。
  根路径只留给平台：`/` 是健康检查，`/docs`、`/openapi.json` 是 FastAPI 自带。前端拼地址一律用
  `src/api/client.ts` 的 **`API_ROOT`**，不要用 `API_BASE` 直接拼业务路径。
- `API_BASE` 默认 `https://linx-api-78i.pages.dev`，可用环境变量 **`VITE_API_BASE`** 覆盖（仅 dev / 显式注入；不是「硬编码永不变更」）。
- 分页参数是 **`limit` / `offset`**（`page`/`limit` 组合 → 422）。
- 软删语义：读用 `deleted_at IS NULL` 过滤，写用 `UPDATE ... SET deleted_at = datetime('now')`；全站时间统一 UTC datetime 字符串 `YYYY-MM-DD HH:MM:SS`，没有 date 型字段。

## 5. 索引与清理任务现状

- 存活行 partial index 已在线上：`idx_posts_live_created_id`、`idx_memos_live_user_created`、`idx_memos_live_user_done`、`idx_comments_live_post_created_id`（0015），以及消耗品的 `idx_consumable_items_live_user_created`、`idx_consumable_cycles_live_item_started`、`idx_consumable_cycles_live_item_ended`（0016）。旧的全量索引保留（带 author/q/done 过滤的查询还要用）。
- `posts` 列表计划仍是 `SCAN ... USING INDEX idx_posts_live_created_id`——表只有几十行，规划器认为全扫更便宜，但扫的是只含存活行的索引，属预期。
- 消耗品还有一条**唯一** partial index：`idx_consumable_cycles_open_item`（`item_id WHERE ended_on IS NULL AND deleted_at IS NULL`），保证一个物品同时只有一轮进行中；接口 409 只是友好提示，真正的兜底在这条索引。
- 简历有两条索引（0017）：`idx_resumes_live_created_id` 服务后台列表，`idx_resumes_single_default` 是 `is_default = 1 AND deleted_at IS NULL` 的唯一索引，保证全站同时只有一份默认简历；切换默认必须在同一事务里先清旧、再设新。
- 日更 cron 五步：activity 保留 30 天 → cache 清理 → memos 墓碑 180 天硬删 → 消耗品 items/cycles 墓碑 90 天硬删 → 失效简历分享短链立即删；日更**不再**折分析账本，`0 * * * *` 的小时触发器只折分析账本。memos / consumable_items 都是 AUTOINCREMENT，硬删后 id 依然永不复用。
  - **永不清理**：`users`、`resumes`、`posts`、`comments`、`invite_codes`——账号、简历、博客与邀请历史都是有价值数据；`resumes` 即使软删也保留，只删它失效的 `resume_shares`。
  - 消耗品删除顺序固定：先 `consumable_cycles` 再 `consumable_items`（外键 `item_id → consumable_items.id`），父行只有在没有子周期时才会被删。

## 6. 已知缺口（别误以为有闸门）

- **后端 CI 只验、不部署**：pytest / ruff / 迁移文件顺序会拦，但 `pywrangler deploy` 和线上冒烟仍靠人敲。
- **迁移无 dry-run**：`tests/test_migrations.py` 只查文件名、编号连续和文件非空；没有"部署前确认迁移已应用"的检查，先 deploy 后迁移不会报错，只会行为不对。
- **契约检查只覆盖前端一侧**：后端单独改 `models.py` 时，后端 CI 不跑 `check-contract.mjs`，要等下次前端 push 才暴露。
- **部署后冒烟是手敲的**，没脚本化。
- **Pages 的 `index.html` 有缓存**：`public/404.html` 回根路径必须带 `?v=Date.now()`；改回 `location.replace('/')` 会让手机深链刷新继续加载旧资源，表现为“发布没生效”。

## 7. 已验证的边界（别重复踩）

- 已否决：pickle→JSON（用户原话"随意 py 对象都可以保存"）、CSS hex 变量化、目录命名改造、原生 `input[type=date]`。CSS **按组件归属拆文件**已采纳（`pages/Space/` 下 `Space.css` 外壳 + `SpaceMemos.css` / `SpaceConsumables.css` / `SpaceCalendar.css`，各自就近 `import`），只是不引入颜色变量。
- 站内时间统一 UTC datetime；博客编辑必须支持全屏。
- **简历正文存在 D1 的 `resumes.content_html` 里**，渲染前要过 `src/utils/resumeHtml.ts` 的 `sanitizeResumeHtml()`：标签白名单不含 `article`（可用 `div/section/header/h1/h2/h3/p/ul/li/span/strong/em/br/hr/a`），类名白名单在 `ALLOWED_CLASSES`（现有 `ats-*` 13 个）。**新类名不登记就等于没写样式**，别当缓存问题排查。版式目标是机器可解析（单栏、标准区块名、`动词+对象+数字`bullet、`YYYY.MM – YYYY.MM`），不是视觉炫技。
- 打印分页有硬约束：`.ats-job-head` 必须 `break-inside: avoid`、`.ats-job-meta` 必须 `break-before: avoid`，否则公司名和任职时间会分到两页，解析器读出来"公司无时间"。改完必须导 PDF 看一眼分页，网页预览看不出来。

## 8. 视觉语言（动样式之前先读这一节）

站点的视觉基线是**无彩色（achromatic）单色阶梯**，不是"黑白灰"三个字那么简单。它由下面四层组成，写新界面时按层取用，不要自创第五层。

**① 中性阶梯**：全套取自同一套灰阶（Tailwind `gray`），靠明度和 1px hairline 表达层级，不用阴影色、不用品牌色。

| 用途 | 色值 | 说明 |
| --- | --- | --- |
| 页面底 | `#fbfbfc` | 比卡片再退一档，让白卡片浮起来 |
| 卡片 / 面板底 | `#ffffff` | 全站唯一的"最亮"层 |
| 分区底 / 表头 | `#f9fafb` `#f3f4f6` | 表头、次级容器 |
| 分隔线与边框 | `#e5e7eb`（常规）`#d1d5db`（强调、控件边） | 永远 1px，不加阴影 |
| 弱化文字 / 占位 | `#9ca3af` | 日期、单位、说明 |
| 次级文字 | `#6b7280` | 标签、辅助说明 |
| 正文 | `#4b5563` `#374151` | 长文本 |
| 主文字 / 实心控件 | `#1f2937`（`#111827` 用于标题） | 也是"选中"的填充色 |

**② 语义色**：状态色走**短清单**，不铺满全站，但不是"只准两个颜色"的硬禁令。

默认的两条已经够覆盖绝大多数场景：

- **危险 / 错误**：`#b91c1c` 配 `#fef2f2` 底与 `#fecaca` 边（删除、校验失败、失败日志）。
- **链接 / 单点强调**：`#2563eb`（正文链接、日历选中、财经曲线）。

真需要区分第三种状态（"成功"、"进行中"、"已完成"这类），可以引入一个新语义色，但得满足三条：**同一个状态全站只用一个色值**（别这里绿那里青）、**饱和度压住，不抢主文字**、**同一页面语义色不超过三种**。开新色时在 CSS 里写下它代表什么，否则半年后没人记得。

反过来说，也别为了"让界面活泼"顺手给标签、图标、卡片描边染色——那是把语义色当装饰用，一旦颜色和状态脱钩，颜色就不再传递任何信息，读者只能学会忽略它。想拉开层级优先用灰阶明度、字重和 1px 细边。

**③ 数据可视化是唯一允许"有颜色"的地方**，规则：

- 颜色必须**编码信息**才有资格出现；只是想让图好看，就继续用灰阶。
- 用**顺序型单色相色阶（sequential single-hue ramp）**：同色相、只调明度，4–5 档，饱和度 ≤ 40%。
- **禁止灰阶分档**：白底上 `#e5e7eb` 和 `#d1d5db` 肉眼分不出，图会变成一片糊。
- **禁止红黄绿色阶**：那是交通灯语义，会被读成"安全/警告/危险"的判定。
- 已授权的两条色阶，新图优先复用而不是另起一套：
  - 陶土：`#87554a` → `#b18d80` → `#ded0c9` → `#f0e7e2`（`Tools/dining.ts` 的 `tierColor`，餐饮热力图）
  - 蓝：`#2563eb` + 0.16→0.02 的竖向渐变填充（`FinanceTool` 的余额曲线）
- 维度超过色阶档数时，用**位置 / 形状 / 直接标注**扩展，不要加第二个色相。
- 一个例外：**逐行状态标记**（text diff）可以用局部背景色区分增删，取值沿用 GitHub diff 那套（增 `#e6ffec` / 行号列 `#ccffd8` / `+` `#1a7f37`，删 `#ffebe9` / 行号列 `#ffd7d5` / `−` `#cf222e`）。这是"颜色编码状态"的正例，不是装饰；但同页文字仍然全黑（`#111827`），别把未改动的行压灰。

**④ 图形几何不跟随容器**：柱宽、格边长、线宽必须封顶（`max-width` 或固定 px），只让**间距**随容器伸缩。反例就在这仓库里：后台"每日浏览"的柱宽写的是 `width: 100%`，铺满 `flex: 1` 的槽位，后台内容区 920px 时 7 天每根柱被拉到 100px 宽、168px 高，比例接近 1:1.5，看着像七块砖，手机 390px 反而正常。修法是给 `.analytics-bar` 一句 `max-width: 56px`——柱宽定住，宽屏只让柱距变大。同理，柱状图/条形图里"柱子宽度 = 容器宽度 / 类目数"这种写法不要再出现。

**⑤ 交互态用反白**：选中 / 激活 = `#1f2937` 实底 + 白字（`analytics-range-btn.active`、工具页 chip），hover = 底色提到 `#f3f4f6`，不用彩色描边表示焦点。

## 9. 图表选型的一句话判据

**先问"看的是趋势还是构成"**：趋势用折线或柱状（柱宽封顶，见第 8 节 ④）——时间轴天然等距，类目再多也是横向滚动而不是压缩变形；构成和排序用横条（标签直接放行首）；二维分布用热力图（格子边长固定）；单点数值用第四张大数字卡，不要为了凑图硬画。**位置和长度承载数值，颜色只做辅助**——反过来（用颜色深浅承载主数值）只在热力图这种二维场景使用。




