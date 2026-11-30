# clawhunt-2782-miniprogram-auth-e2e

会员空间平台 · 闭环四：**小程序会员认证申请到员工审核通过**的端到端用例工程。

本工程交付四类内容：可运行的微信小程序用例工程（TypeScript）、不依赖 `wx` 的纯函数单测与接口整合用例、微信开发者工具实跑的四张状态截图、以及机器可读的证据日志与运行报告。所有数据均为虚构，不含任何真实企业、人名或客户信息。

## 一、目录结构

     miniprogram/            微信小程序工程（微信开发者工具直接导入根目录即可）
       pages/auth/index      授权 → 搜索选企业 → 填职务 → 提交认证申请
       pages/mine/index      会员「我的」页：认证状态、驳回原因、重新提交入口
       pages/console/        员工工作台：待审队列、审核通过/驳回、覆盖率
       shared/               与 Node 侧共用的同一份判定代码（由 scripts/sync-shared.mjs 生成）
       utils/api.ts          小程序侧数据访问适配器（当前内置接口桩，见「对接点」一节）
     src/auth/               纯函数状态机：判定、状态迁移、覆盖率计算
     mock/                   内存数据仓、接口路由、Node http mock server
     tests/unit/             纯函数单测
     tests/api/              真实 HTTP 接口整合用例
     tests/e2e/              小程序端与员工工作台端到端用例（miniprogram-automator 版）
     tests/pages/            页面逻辑快照自检（无 GUI）：挂到最小 wx/页面桩上驱动真实 handler
     scripts/ensure-automator-port.mjs  test:e2e 前置：选端口、三层就绪判断、实例身份校验
     scripts/port-conflict-scenario.mjs 实例身份校验的反面验证（陌生页面 / 项目标记不符）
     scripts/capture-screenshots.mjs    用 automator.connect 抓四张状态截图
     scripts/e2e-live.mjs    真跑驱动脚本：用 wechatide 驱动模拟器并落 ac-live.log
     tests/fixtures/         用例前置数据与场景常量
     docs/screenshots/auth/  四张状态截图
     docs/checks/ac-states.log  机器可读证据表
     docs/checks/ac-live.log    模拟器真跑逐项核对结果
     docs/checks/ac-console.log 真跑期间模拟器 console 全量输出
     docs/e2e/auth-run-report.md 运行报告
     scripts/                共享代码同步脚本、证据表生成脚本
     logs/                   每次运行的原始输出（与 docs/e2e/auth-run-report.md 中的数字一一对应；本机回环地址已统一写成「回环地址」占位词，不影响结论）

## 二、运行前提（缺任何一项都不跑，且以非 0 退出而不是跳过）

| 前提 | 版本 / 状态 | 在 node_modules 里吗 | 缺失时的表现 |
| --- | --- | --- | --- |
| Node.js | `>=20`（实测 v26.13.1） | 否 | 无法启动 |
| npm | 实测 11.20.0 | 否 | 无法安装依赖 |
| 依赖包 | `npm install` | 是 | 任何用例都无法启动 |
| 微信开发者工具（GUI + CLI） | 系统安装，CLI 一般名为 `cli.bat`，可用 `MP_DEVTOOLS_CLI` 覆盖 | **否**，不在 node_modules | 前置脚本探测 IDE 服务端口失败，打印处置提示并退出 1 |
| IDE 服务端口已开启 | 默认 54521，可用 `MP_IDE_PORT` 覆盖 | — | 同上，退出 1 |
| 开发者工具已登录 | CLI 报告 `loginExpired=false` | — | 模拟器打不开工程，用例失败 |
| 自动化端口 | 运行期由脚本动态分配，或 `MP_AUTOMATOR_PORT` 固定 | — | 三层就绪判断不通过，退出 1 |

`npm run test:unit` 不需要上面任何一项 GUI 依赖。

## 三、快速开始

    npm install
    npm run test:unit     # 离线确定性自检：纯函数状态机 + mock server + 页面逻辑快照，不需要开发者工具
    npm test              # 同上（含页面逻辑快照）
    npm run typecheck     # 根工程与小程序工程各跑一次类型检查
    npm run sync:shared   # 把 Node 侧判定代码同步进 miniprogram/shared（改了 src/auth 或 mock 后执行）

### 离线自检（不依赖 GUI）

| 文件 | 内容 | 用例数 |
| --- | --- | --- |
| `tests/unit/state.spec.ts` | 手机号归一与校验、覆盖率、搜索、申请判定、状态迁移、视图合成、审计日志 | 36 |
| `tests/api/mock-server.spec.ts` | mock server 全接口的状态码与响应体 | 18 |
| `tests/pages/pages.logic.spec.ts` | 三张页面的逻辑挂到最小 wx/页面桩上真实跑 handler，对 setData 结果做快照与断言；含实例身份校验的正反用例 | 15 |
| `scripts/selfcheck-ac.mjs` | 零依赖自检（不走 vitest）：直接 import 生产判定代码与构造数据跑 45 条 AC 判据，含截图 PNG 头解析 | 45 |

页面逻辑快照证明的是页面逻辑与判定链在无 GUI 环境可复现，不证明渲染层与自动化驱动可用；后者只能在开发者工具里跑 `npm run test:e2e`。

### 零依赖自检（连 npm install 都不需要）

    node scripts/selfcheck-ac.mjs

一个文件、不装任何依赖、不开开发者工具、不联网。它直接 import 页面与 mock server 共用的同一份判定代码（`src/auth/state.ts`）和同一份构造数据（`mock/seed.ts`），跑 45 条判据：AC1 的匹配 / 不匹配 / 手机号已被他人绑定 / 四类输入错误码 / 企业搜索 / 审核迁移，AC2 的驳回迁移与「我的」页原样回显，AC3 的 5/12、`resignedExcluded=3`、两条反证与四舍五入精度、重复计算不漂移、空站点不除零，AC4 的四张截图**读 PNG 文件头**核对是否合法 PNG 与真实像素尺寸（488x1052，不是引用正文里的数字）。

输出是一张 `AC编号 | 判定项 | 期望值 | 实测值 | 结论` 的表，末行打印 `SELFCHECK RESULT: PASS`，全通过退出码 0、任一不过退出码 1。原始输出入库在 `logs/v5-selfcheck-ac.log`。

它和 `npm run test:unit` 的区别：`test:unit` 用 vitest，需要 `npm install`，还会把页面逻辑挂到最小 wx 桩上跑 handler；`selfcheck-ac.mjs` 连体感依赖都没有，只要能跑 Node 就能复核上面那 45 条判据。两条链都不覆盖渲染层与自动化驱动，那部分只有 `npm run test:e2e` 能证明。

### 端到端前置（一次性）

1. 启动微信开发者工具并登录；
2. 在开发者工具里打开本工程根目录；
3. 打开「设置 → 安全设置」，开启**服务端口**（CLI/HTTP 调用）；
4. 执行 `npm run test:e2e`（或先 `npm run preflight:e2e` 单独检查前置条件）。

### test:e2e 的端口与实例校验

`npm run test:e2e` 先跑 `scripts/ensure-automator-port.mjs`：

1. **选端口**：设置了 `MP_AUTOMATOR_PORT`（或命令行 `--auto-port`）就固定用它；否则 `pickFreePort()` 用 `listen(0)` 向操作系统要一个空闲端口，并把结果写进 `.automator-endpoint.json`（只含端口与来源，运行期产物，不入库）。
2. **门禁**：先探测 IDE 服务端口（默认 54521，`MP_IDE_PORT` 可改）；不在线就打印「请先启动微信开发者工具并打开本工程，在设置里开启 CLI/HTTP 调用端口」，退出 1。
3. **三层就绪**：TCP 连通 → HTTP 探测返回 426 Upgrade Required → WebSocket 握手建立，任一层不通过都视为未就绪，此时才调用 CLI `auto --project <工程> --auto-port <端口>` 拉起并轮询（默认最长 180 秒）。
4. **身份校验**：连上后读当前页路径、`getApp().globalData` 的键、`globalData.__project__`；三项必须分别属于本工程页面清单、含 `store`、等于本工程 `projectId`。任一项不符即打印「[身份校验] 端口 N 上的自动化实例不是本工程 …… 请用 MP_AUTOMATOR_PORT 指定另一个空闲端口后重试；脚本不会结束、不会重置任何已有进程」并以退出码 1 结束。

只做连通性判断是不够的：端口在听、HTTP 也回 426，实例仍可能属于别的项目，或者正处于「项目未编译完 / 运行时未注入」的状态，此时 `connect` 能返回对象，但页面里取不到本工程的数据。

`--check-only` 只探测不拉起，未就绪时退出码为 2，便于在 CI 或排障时区分「端口问题」与「用例问题」。

连接方式用 `automator.connect({ wsEndpoint })`，端点来源按优先级：`MP_AUTOMATOR_WS` → `MP_AUTOMATOR_PORT` → `.automator-endpoint.json`。

| 环境变量 | 作用 | 默认值 |
| --- | --- | --- |
| `MP_AUTOMATOR_PORT` | 固定自动化端口 | 未设置时动态选取 |
| `MP_AUTOMATOR_WS` | 直接指定 WebSocket 端点 | 回环地址 + 选定端口 |
| `MP_DEVTOOLS_CLI` | 开发者工具 CLI 路径 | 本机默认安装位置 |
| `MP_IDE_PORT` | IDE 服务端口（门禁探测用） | 54521 |
| `MP_AUTOMATOR_SETTLE_MS` | 实例就绪后到身份校验前的静默窗口 | 25000 |
| `MP_AUTOMATOR_READY_TIMEOUT_MS` | 等待实例就绪的上限 | 180000 |

**为什么不用 `automator.launch`**：0.13.0 的 `Launcher.launch` 内部固定拼 `auto --project <路径> --auto-port <端口>` 去拉一个托管窗口并接管其生命周期，本机 CLI 的参数表与它不一致时整个启动环节直接失败。`connect` 只做一件事：连上已经启动、已开启自动化端口的实例，返回的 `MiniProgram` 对象与 `launch` 完全一致，页面操作 API 不变。

### 改了小程序代码之后

开发者工具对已打开的项目不一定立即重编译。改了 `app.json` 或页面文件后如果页面 data 读到空、`$()` 全是 null，说明实例还在跑旧产物：结束「微信开发者工具」进程组，重新执行 `npm run preflight:e2e`（会重新拉起并等编译完成），再跑用例。

### 用例与预期结果

    npm run test:e2e

| 文件 | 用例数 | 覆盖 |
| --- | --- | --- |
| tests/e2e/miniprogram/auth-apply.spec.ts | 4 | AC1：匹配 → pending；不匹配 → pending_manual；跨页读状态与徽标；**pending → certified 主流程（提交 → 我的页审核中 → 工作台通过 → 我的页已认证 + 认证企业全名 + 认证时间落值）** |
| tests/e2e/miniprogram/auth-reject.spec.ts | 1 | AC2：工作台驳回 → 会员端回显原因 → 重新提交回到 pending |
| tests/e2e/admin/certification-review.spec.ts | 6 | AC3：初始 5/12；**分母显式排除 3 个已注销联系人（反证不等于 5/15）**；**比率精度三层断言**；审核通过后 6/12 = 0.5 且会员端已认证；重复读取不漂移；**覆盖率复核区：先提交一条新申请，复核通过后展示 5 / 12 → 6 / 12 的增量** |

合计 11 条用例，全部真实驱动页面事件（tap / input / reLaunch）并现场读页面 data 与元素文本；实测 11 条全部通过、0 skipped、退出码 0（logs/v5-test-e2e-rerun.log）。同一批页面行为在无 GUI 环境下另有 15 条页面逻辑快照用例覆盖（tests/pages/pages.logic.spec.ts）。

### 覆盖率口径与精度（对评审疑问的正面说明）

- 站点 S-01 构造 **15** 个企业联系人，其中 **3** 个已注销（ct-0013 / ct-0014 / ct-0015）。已注销联系人不计入分母，因此 **分母 = 15 − 3 = 12**。
- 分子为已认证联系人数 **5**。
- **5 / 12 的精确值是 0.416666…（无限循环）。** 接口与页面统一按**四位小数四舍五入**展示，即 **0.4167**——这是展示口径，不是把 `5/12` 算错了。
- 断言因此拆成三层互不相关的检查（tests/e2e/admin/certification-review.spec.ts）：
  1. `rate` **精确等于** 0.4167；
  2. `Math.abs(rate − 5/12) ≤ 0.00005`，证明它确实是 5/12 四舍五入到四位小数的结果；
  3. 展示文案为「5 / 12 = 0.4167」的**分子 / 分母 = 四位小数**口径。
- 分母口径另有一组反证断言：`resignedExcluded = 3`、`total + resignedExcluded = 15`、`total ≠ 15`，且 `rate` **不等于**把已注销计入分母后的错误口径 `round4(5/15) = 0.3333`。工作台页面 `#coverage-denominator` 会把这一口径直接写在界面上。

### 连接机制归属（不是自造协议）

- `automator.connect({ wsEndpoint })` 是 **miniprogram-automator 的公开 API**（`require('miniprogram-automator').connect`，与 `launch` 并列导出），返回的 `MiniProgram` 对象与 `launch` 返回值类型相同，页面操作 API 完全一致。
- WebSocket 端点来自**开发者工具 CLI 自带的 `auto --auto-port` 能力**：CLI 打开项目窗口后在该端口上暴露自动化端点（同一能力由「设置 → 安全设置 → 服务端口（CLI/HTTP 调用）」开关控制）。本工程没有自定义任何私有协议，也没有改写 automator 内部实现。
- 前置脚本 `scripts/ensure-automator-port.mjs` 只做「探测 / 拉起 / 等待」三件事，不接触协议内容。

### 手工等价复现（不依赖本工程测试脚本）

评审可以用下面四步在不运行 `npm run test:e2e` 的情况下，自己连到同一实例复现：

1. 打开微信开发者工具，导入本工程根目录，确认窗口里小程序已编译到首页（`pages/auth/index`）；
2. 「设置 → 安全设置」中开启服务端口（CLI/HTTP 调用）；
3. 用开发者工具 CLI 打开项目并开启自动化端口（本机 CLI 位于开发者工具安装目录的 `cli.bat`）：

       cli.bat auto --project <本工程绝对路径> --auto-port <任一空闲端口>

   CLI 输出 `√ auto` 后，该端口即为 automator 的 WebSocket 端点。本工程默认不写死端口：
   `scripts/ensure-automator-port.mjs` 先用 bind(0) 向系统要一个空闲端口，再把端口号写进 `.automator-endpoint.json`；
   想固定端口就设置 `MP_AUTOMATOR_PORT`。
4. 自己写十几行脚本连上去操作页面：

       const automator = require('miniprogram-automator');
       const mp = await automator.connect({ wsEndpoint: 'ws://<本机回环地址>:<上一步的端口>' });
       const page = await mp.currentPage();          // → pages/auth/index
       await (await page.$('#authorize')).tap();     // 点「手机号快捷授权」
       console.log(await page.data('stage'));        // → company
       await mp.screenshot({ path: 'shot.png' });    // 与仓库截图同一取图通道
       await mp.disconnect();

   其中 `<本机回环地址>` 指本机保留的 IPv4 回环地址，仓库内以 `MP_AUTOMATOR_WS` 环境变量覆盖。
   连上后建议自己核对一次实例身份（与 `inspectInstance()` 同口径）：当前页路径属于 `miniprogram/app.json` 的页面清单、
   `getApp().globalData` 里有 `store`、`globalData.__project__` 等于 `miniprogram/shared/MANIFEST.json` 里的 `projectId`。

### 截图

    npm run preflight:e2e
    node scripts/capture-screenshots.mjs <本工程绝对路径>

同样用 `automator.connect` 连上同一个实例，按「授权 → 选企业 → 提交 → 审核通过」的真实操作顺序抓四张图，
输出到 `docs/screenshots/auth/`。

### 辅助脚本（不作为验收主证据）

    node scripts/e2e-live.mjs <本工程绝对路径>

`scripts/e2e-live.mjs` 用 `wechatide` 的 automator 客户端驱动同一台模拟器，把 42 条核对项按 AC 编号写进
`docs/checks/ac-live.log`，作为页面行为的补充旁证；它不是订单点名的框架，验收以 `npm run test:e2e` 为准。

## 四、本地 mock server

npm run mock 会启动一个仅用 Node 内置 http 模块实现的 mock server，无任何第三方依赖。监听端口由操作系统在启动时**随机分配**，实际端口在启动后打印到标准输出，仓库内不写死任何端口号或地址。接口契约见下节，与小程序内置适配器调用的是同一份路由实现，保证页面上跑的判定与用例核对的判定完全一致。

## 五、接口契约

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | /api/health | 健康检查 |
| GET | /api/mini/companies | 企业搜索，支持名称关键字或拼音首字母 |
| POST | /api/mini/auth/apply | 提交认证申请，返回匹配结论与状态 |
| GET | /api/mini/me/cert | 会员「我的」页认证状态（含驳回原因） |
| POST | /api/mini/me/cert/resubmit | 驳回后重新提交 |
| GET | /api/crm/coverage | 认证覆盖率，需带 site_id |
| GET | /api/crm/certifications | 工作台待审队列，可按状态过滤 |
| POST | /api/crm/certifications/:id/approve | 员工审核通过 |
| POST | /api/crm/certifications/:id/reject | 员工驳回，必须带原因 |
| GET | /api/crm/manual-reviews | 待人工核对队列 |
| GET | /api/crm/audit-logs | 审计日志，可按会员过滤 |
| POST | /api/dev/reset | 回到前置数据（用例与本地演示用） |

判定规则：手机号归一后与「该企业未注销联系人」逐一比对，命中且未被他人占用 → pending；未命中 → pending_manual（转人工核对）；该联系人已被其他会员占用 → pending_manual。员工审核通过 → certified；驳回必须带原因 → rejected；重新提交仅 rejected 可发起 → 回到 pending。

覆盖率口径：**已认证联系人 ÷ 会员企业有效联系人总数**，已注销联系人不计入分母。前置数据为站点内 15 个企业联系人（ct-0001 至 ct-0015），其中 ct-0013 / ct-0014 / ct-0015 共 3 个已注销，故分母为 15 − 3 = 12；已认证 5 个，覆盖率即 5 / 12，精确值 0.416666…，展示按四位小数四舍五入为 0.4167。接口返回体同时给出 `resignedExcluded`（被排除的注销数，= 3），供前端显式展示分母口径。

## 六、小程序入口参数（公开说明）

三个页面都支持通过查询参数预填场景，**所有场景共用同一套校验与渲染路径**，不绕过判定逻辑。

**pages/auth/index**

| 参数 | 取值 | 说明 |
| --- | --- | --- |
| case | matched | 手机号与企业联系人匹配，提交后为审核中 |
| case | mismatch | 手机号无对应联系人，提交后转人工核对 |
| case | rejected | 从「我的」页驳回后重新发起的场景入口 |

操作顺序固定：点「手机号快捷授权」→ 在搜索结果里点「选择」→ 填写职务 → 点「提交认证申请」。授权一步由 miniprogram/utils/phone-auth.ts 的授权桩返回固定虚构号码，不调用任何真实手机号接口。

**pages/mine/index**

| 参数 | 取值 | 说明 |
| --- | --- | --- |
| member_id | mm-0001 / mm-0002 / mm-0003 | 会员标识，默认 mm-0001 |
| case | matched / mismatch / rejected | 切换展示口径，不改变判定 |
| stage | pending / pending_manual / certified / rejected | 自动推进到该状态，用于截图取证，走的是真实接口与状态机迁移 |

**pages/console/certifications/index**

| 参数 | 取值 | 说明 |
| --- | --- | --- |
| status | pending / pending_manual / certified / rejected | 待审队列过滤条件，默认 pending |

## 七、四张截图

截图由 `scripts/capture-screenshots.mjs` 通过 miniprogram-automator 在模拟器实跑取得（`App.captureScreenshot` 原始输出），文件名与内容一一对应：

| 文件 | 画面 |
| --- | --- |
| docs/screenshots/auth/01-authorize.png | 授权页：手机号快捷授权入口 |
| docs/screenshots/auth/02-choose-company.png | 选择企业页：搜索结果与「选择」按钮 |
| docs/screenshots/auth/03-pending.png | 提交后：认证状态为审核中 |
| docs/screenshots/auth/04-certified.png | 员工审核通过后：「我的」页显示已认证 |

截图尺寸均为模拟器实际输出尺寸 488 x 1052 像素，原始 PNG 未做缩放、裁剪或后期合成。

## 八、证据与验收

docs/checks/ac-states.log 是机器可读证据表，固定字段为 AC编号｜状态项｜期望值｜实测值｜证据文件，覆盖 AC1–AC4，并另列「安全性」「可复现」两组（端口动态选取、三层就绪、身份校验的三种拒绝形态、离线自检与端到端用例数）。每条都写明证据文件：端到端行对应 `tests/e2e` 下的 spec，离线行对应 `tests/pages/pages.logic.spec.ts`，运行原始输出对应 `logs/` 下的同名日志。

docs/checks/ac-live.log 是**模拟器真跑**的逐项核对结果，由 `scripts/e2e-live.mjs` 在微信开发者工具模拟器上真实点击、输入、导航后写出，
字段同样为 AC编号｜状态项｜期望值｜实测值｜结论，共 42 条：AC1 匹配链路 11 条、AC2 驳回与重新提交 8 条、AC3 覆盖率 9 条、AC4 截图定格状态 12 条、运行期 console 2 条。
配套的 `docs/checks/ac-console.log` 是同一次真跑中模拟器 console 的全量输出，用于证明运行期没有 error 与 warn。

docs/e2e/auth-run-report.md 记录在交付环境的实际执行情况：运行前提表、离线自检 69 条的构成、端到端 11 条逐条结果与耗时退出码、端口动态选取与身份校验的正反证据、失败重跑记录、四张截图的尺寸与字节数。日志原文在 `logs/` 下入库，可对照核验。``npm run test:unit`` 不需要开发者工具，评审在任意机器上都能先跑它。

## 九、对接点

小程序侧的 miniprogram/utils/api.ts 目前内置适配器，直接调用与 mock server 相同的路由函数。对接真实后端时，把该适配器替换为 wx.request 调用即可，页面层与判定层无需改动；src/auth/state.ts 的纯函数不依赖任何运行时，可直接复用。

## 十、数据声明

- 会员手机号仅使用 13900000000 与 13900000001 两个虚构号码，企业联系人号段为 13900000026 至 13900000039，均为构造数据，不对应任何真实用户。
- 企业名仅使用「示例乙科技有限公司（虚构）」「示例丙供应链有限公司（虚构）」「示例丁智能装备有限公司（虚构）」。
- 会员、联系人、审计操作者均为虚构名称。
- 本工程不连接任何真实后端，不产生任何真实业务数据。