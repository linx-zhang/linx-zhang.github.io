---
pin: 1
---

# 关于本站

一个个人站点，用同一套前端应用承担门户、知识库、博客、工具箱、个人空间和简历；页面托管在 GitHub Pages 上，需要写数据的功能（账号、文章、评论、备忘录、共享剪切板、活跃日志）走 Cloudflare Worker + D1。

## 站点由哪几块组成

| 路由 | 内容 |
| --- | --- |
| `/` | 门户首页：知识库 / 博客 / 简历三张入口卡，下面接最新文章列表 |
| `/wiki` | 知识库：分类总览、侧边栏、单篇阅读，支持全屏 |
| `/blog` | 博客：文章列表、详情与评论、页内写作面板（工具栏 + 实时预览） |
| `/tools` | 工具箱：二十一个中等图标入口，点进去独占整页 |
| `/space` | 个人空间：备忘录（到期日优先）/ 消耗品两个板块，只有本人能读写；页头日期两板块共用 |
| `/profile` | 独立简历页，不套全站导航，按 A4 排版，可导出 PDF |
| `/r/<code>` | 简历限时分享短链，与简历页共用渲染；过期、撤销或简历删除后提示失效 |
| `/admin` | 管理后台：用户（默认）、文章、简历、日志、分析五个分区；邀请码是独立分区，入口在「用户」页标题行 |

## 技术栈

- **前端**：Vite 8 + React 19 + TypeScript + React Router 7；下拉、日期范围、弹窗、确认框、头像全部自研，没有引入第三方 UI 库
- **后端**：Cloudflare Python Worker（FastAPI 风格）+ D1；响应统一为 `{ code, detail, data }`，前端 `request()` 解包 `data`
- **部署**：`npm run build` 写 `docs/`（不入库），`.github/workflows/build.yml` 在 push `main` 时跑 lint + test + build，校验产物后用 `upload-pages-artifact` + `deploy-pages` 发到 GitHub Pages——产物只活在 Actions 的 artifact 里，仓库不再存一份，也就不存在「产物和源码对不上」这种漂移
- **深链兜底**：`public/404.html` 把原始路径暂存到 `sessionStorage` 再回根路径，`main.tsx` 在路由初始化前用 `history.replaceState` 恢复，刷新 `/blog/:id`、`/admin` 这类深链不会停在 404

## 知识库的内容是怎么进来的

源文件只放在 `raw-docs/`，`public/wiki/` 是生成物，不要手改。目录按「内容性质」分两层，而不是按语言分：

| 分类 | 目录 | 装什么 |
| --- | --- | --- |
| `project` | `raw-docs/project/` | 本站自身的工程长文：总览、前端、后端、代码度量 |
| `notes` | `raw-docs/notes/` | 语言与工具速查：`cpp` / `golang` / `js` / `python` / `devops` 各是二级主题 |
| `systems` | `raw-docs/systems/` | 企业系统源码解析：统一认证、密码迁移、客服调度、会话模型、机器人 |
| `rbac` | `raw-docs/rbac/` | 多租户 RBAC：元数据引擎、功能/行/列权限、组织闭包、审计与风险 |

构建链路：

1. `npm run wiki`（`dev` / `build` 前自动触发）扫描 `raw-docs/**/*.{md,markdown,html}`
2. Markdown 原样复制成 `public/wiki/<slug>.md`，**构建期不预渲染 HTML**；标题、摘要、分类、二级主题、置顶权重抽出来写进索引
3. HTML 产成 `public/wiki-files/<slug>.html`：缺 `<html>` 的片段会补外壳，外链脚本在构建期下载到本地再改写路径；放 `/wiki-files` 是为了避开 Pages 对 `/wiki/<slug>` 的 `.html` 兜底，否则直连会绕过 SPA
4. 产出 `public/wiki/index.json`，前端运行时 `fetch` 清单：md 取源文本用 `MarkdownView` 就地渲染，html 用 `iframe` 直连

两个约定：

- **置顶靠 frontmatter**：文件头写 `pin: 1`（正整数越小越靠前），`index.json` 里带 `pin`，列表页按它排序并显示「置顶」角标。本站 `project` 这一组固定占前四位；`systems` / `rbac` 不参与置顶。
- **分类排序按篇数**：分类 chip 按「篇数降序、同数按名字」排，新加的分类不会因为字母序被塞到列表最后。

硬约定：**HTML 文档禁止外链 CDN**，字体、样式、脚本、图片一律相对路径或内联，否则断网或镜像时排版会崩。md 没有独立静态页，需要长期可分享的文档请用 html 形式。

## 本站工程长文

- [深入前端：静态托管上的单页应用](/wiki/project/frontend)
- [深入后端：Cloudflare Worker + D1 的工程化](/wiki/project/backend)
- [代码量与复杂度：这个个人站的真实体量](/wiki/project/metrics)


## 工具箱里有什么

| 工具 | 说明 | 数据来源 |
| --- | --- | --- |
| 万年历 | 月视图带农历、节气与节日，点某天看干支与距下一个节点几天 | 本地 |
| 时间戳转换 | 10 位秒 / 13 位毫秒与日期互转 | 本地 |
| MBTI / 星座 | 12 组二选一给 E/I、S/N、T/F、J/P 四维倾向，四个维度按钮，点开左右对照说明与场景；生日用纯数字下拉（1–12 月 / 1–31 日），点底部星座卡也能看详情 | 本地 |
| UUID / 密码 | UUID、随机密码，字符集自选，可排除易混字符 | 本地 |
| 共享剪切板 | 贴一段日志生成免登录短链，24 小时自动失效 | 后端 `/api/clips` + D1 |
| 文件哈希 | 拖入本地文件算 MD5 / SHA-1 / SHA-256 / SHA-512，可粘贴官方值核对 | 本地（WASM） |
| 股票跟踪 | 输入多个关注名称，复制提示词让豆包返回「日 K + 结论」合并 JSON；本地算 MA / RSI / 波动 / 回撤，日 K 与趋势图切换，RSI 冷热条只做提示、不给买卖指令；解析成功后结果与名单存本机缓存，重开页面先显示上次那轮 | 本地（不抓行情；缓存只在浏览器） |
| JSON 格式化 | 格式化 / 压缩 / 树形折叠 / 报错定位 | 本地 |
| 命名转换 | 任意风格的变量名（user_id / userId / USER_ID）一次给出八种写法，逐条复制；缩写按普通词处理，命中 id、url 这类有分歧的缩写时才补一行小字 | 本地 |
| SQL 格式化 | 按子句换行、关键字大写 | 本地 |
| 正则测试 | 修饰符、捕获组 / 命名组、匹配高亮、替换预览，零宽匹配也能逐条列出 | 本地 |
| 文本 Diff | 双文件上传 / 拖放，按行号对照增删改，可忽略行尾空白 | 本地 |
| JWT 解析 | Header / Payload 展开、标准 claim 表、过期与剩余时间；只解析不校验签名 | 本地 |
| URL 编解码 | 拆 base / query / hash，参数表可启停、增删、排序，实时生成编码 URL | 本地 |
| Cron 表达式 | 5 段与常用宏解析，按本机时区算接下来 5 次；也能按频率反推表达式 | 本地 |
| 颜色转换 | 色卡上按住拖动选色，HEX / RGB / HSL / alpha 互转，WCAG 对比度与 AA・AAA 判断 | 本地 |
| 二维码生成 | 纠错等级、导出尺寸、中心 logo（方形 / 圆角 / 圆形），下载 PNG | 本地 |
| 图片压缩 | JPG / PNG / WebP 转 WebP / JPEG / PNG，长边上限与质量可调，单张 ≤ 1 GB，全程本机处理，可下载 | 本地 |
| 复利定投 | 本金 + 每月定投，算期末总额、累计投入与收益，逐年曲线和明细 | 本地 |
| 字符编码 | ASCII 全表 128 码位（控制 / 可打印两张表全量铺开，可搜可点行复制）；文本与 UTF-8 / UTF-16LE / GBK 字节互转、逐字符码位表；贴乱码给三条逆向修复候选并按可读性排序 | 本地 |

除共享剪切板外都在浏览器本地计算，不发请求、不留内容。短链的 code 本身就是凭据：不往 URL 里塞 token，也不提供列表接口，过期与非法码返回同一个 404，避免探测。

入口页按「常用优先」排列：万年历、时间戳、MBTI / 星座、UUID / 密码、餐饮红线、共享剪切板、文件哈希这七项排在最前，股票跟踪接在第 8 位，正好占满前两行；其余开发工具随后（最后一个是字符编码）。4 列布局，最后一行不足 4 个时保持左对齐，不居中、不重排。

## 本地开发与发布

```bash
npm install        # Node 需要 ^20.19 或 >=22.12

npm run dev        # http://localhost:5173，predev 会先生成知识库产物
npm run wiki       # 只生成知识库产物
npm run build      # 类型检查 + 构建到 docs/
npm run preview    # 预览 docs/ 产物
npm run lint       # oxlint
```

两条容易踩的坑：

- **构建前先停掉 `npm run dev`**。dev server 的文件监听会锁住目录，报 `EPERM: rename docs_build -> docs`。构建脚本本身会先建到 `docs_build` 再整目录替换，失败时还会尝试还原，但别赌这一下。
- `docs/.nojekyll` 由构建脚本每次生成，**不能手写也不能删**。GitHub Pages 默认跑 Jekyll，会把 `docs/wiki/**/*.md` 再渲染一份同名 html，症状是已删除的路径 GET 还能 200。

## 账号与权限

- 登录态：token 存 `localStorage` 的 `blog_access_token`，启动时请求 `GET /api/auth/me` 拿用户与权限码
- 权限码由后端下发、前端只消费，形如 `resource:action:scope`（`post:update:own`、`user:delete:any`、`activity:read:any`…）；`RequirePermission` 负责未登录引导与无权限提示
- 个人空间、备忘录全部 self-scoped，owner 由 token 决定；`/admin` 用 `ADMIN_AREA_PERMISSIONS` 六选一（文章改/删、用户读、日志读、邀请码读、简历管理任一）作为入口，更细的分区再各自校验
- 重置密码后旧 token 立即失效，前端收到 `auth:unauthorized` 自动退出

## 已知取舍

- 页面级只为 `Docs` / `Blog` / `PostDetail` 做了按需加载，工具箱里每个工具组件、写作面板的 `MarkdownView` 也是按需加载；首页、目录、空间、后台仍在主包里，换来的是常用页切换不闪占位
- 不引入任何 UI 组件库：看着朴素，但样式和交互都是自己的，不会为了改一个下拉去跟库的版本
- 知识库 md 是运行时渲染，所以没有「静态页面可被搜索引擎抓取」这层收益，这是体积与一致性的取舍

---

相关链接：[仓库 README](https://github.com/linx-zhang/linx-zhang.github.io#readme) · [返回首页](/)



