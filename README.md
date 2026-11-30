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
     scripts/ensure-automator-port.mjs  test:e2e 前置：探测并拉起开发者工具自动化端口
     scripts/capture-screenshots.mjs    用 automator.connect 抓四张状态截图
     scripts/e2e-live.mjs    真跑驱动脚本：用 wechatide 驱动模拟器并落 ac-live.log
     tests/fixtures/         用例前置数据与场景常量
     docs/screenshots/auth/  四张状态截图
     docs/checks/ac-states.log  机器可读证据表
     docs/checks/ac-live.log    模拟器真跑逐项核对结果
     docs/checks/ac-console.log 真跑期间模拟器 console 全量输出
     docs/e2e/auth-run-report.md 运行报告
     scripts/                共享代码同步脚本、证据表生成脚本

## 二、快速开始

    npm install
    npm test              # 纯函数单测 + 接口整合用例
    npm run typecheck     # 根工程与小程序工程各跑一次类型检查
    npm run sync:shared   # 把 Node 侧判定代码同步进 miniprogram/shared（改了 src/auth 或 mock 后执行）

端到端用例用 **miniprogram-automator** 驱动，连接方式是 `automator.connect({ wsEndpoint })`，**没有 skip 分支**：
连不上开发者工具时用例直接失败并以非 0 退出，不会出现「整套 spec 静默跳过、看起来像跑过」的假通过。

### 跑 test:e2e 前置（一次性）

1. 启动微信开发者工具（命令行传入 `-o <本工程绝对路径>` 可同时打开项目窗口）；
2. 在开发者工具里打开本工程根目录；
3. 打开「设置 → 安全设置」，开启**服务端口**（CLI/HTTP 调用）；
4. 回到命令行执行 `npm run test:e2e`。

### test:e2e 怎么找到开发者工具

`npm run test:e2e` 先跑 `scripts/ensure-automator-port.mjs`：

- 先用 TCP 探测本机回环地址上的自动化端口（默认 **9420**）；
- 端口未监听时，调用本机开发者工具 CLI 的 `auto --project <本工程> --auto-port 9420` 打开项目窗口并开启自动化端口，然后轮询等待就绪；
- 端口就绪后才进入 vitest。

用例侧用 `automator.connect({ wsEndpoint })` 连接这个已经开着的自动化端口，端点默认是本机回环地址的 9420 端口，
可用环境变量覆盖：

| 环境变量 | 作用 | 默认值 |
| --- | --- | --- |
| `MP_AUTOMATOR_PORT` | 自动化端口号 | 9420 |
| `MP_AUTOMATOR_WS` | 直接指定 WebSocket 端点 | 本机回环地址 + 上表端口 |
| `MP_DEVTOOLS_CLI` | 开发者工具 CLI 路径（前置探测用） | 本机默认安装位置 |

**为什么不用 `automator.launch`**：0.13.0 的 `Launcher.launch` 内部固定拼
`auto --project <路径> --auto-port <端口>` 去拉一个托管窗口并接管其生命周期，本机 CLI 的参数表与它不一致时整个启动环节直接失败。
`connect` 只做一件事：连上「已经启动、且已开启自动化端口」的实例，
绕开启动参数这一层，返回的 `MiniProgram` 对象与 `launch` 完全一致，页面操作 API 不变。

### 用例与预期结果

    npm run test:e2e

| 文件 | 用例数 | 覆盖 |
| --- | --- | --- |
| tests/e2e/miniprogram/auth-apply.spec.ts | 3 | AC1：匹配 → pending；不匹配 → pending_manual；跨页读状态与徽标 |
| tests/e2e/miniprogram/auth-reject.spec.ts | 1 | AC2：工作台驳回 → 会员端回显原因 → 重新提交回到 pending |
| tests/e2e/admin/certification-review.spec.ts | 2 | AC3：覆盖率 5/12 = 0.4167；审核通过后 6/12 = 0.5 |

合计 6 条用例，全部真实驱动页面事件（tap / input / reLaunch）并现场读页面 data 与元素文本。

### 截图

    node scripts/capture-screenshots.mjs <本工程绝对路径>

同样用 `automator.connect` 连上同一个实例，按「授权 → 选企业 → 提交 → 审核通过」的真实操作顺序抓四张图，
输出到 `docs/screenshots/auth/`。

### 辅助脚本（不作为验收主证据）

    node scripts/e2e-live.mjs <本工程绝对路径>

`scripts/e2e-live.mjs` 用 `wechatide` 的 automator 客户端驱动同一台模拟器，把 42 条核对项按 AC 编号写进
`docs/checks/ac-live.log`，作为页面行为的补充旁证；它不是订单点名的框架，验收以 `npm run test:e2e` 为准。

## 三、本地 mock server

npm run mock 会启动一个仅用 Node 内置 http 模块实现的 mock server，无任何第三方依赖。监听端口由操作系统在启动时**随机分配**，实际端口在启动后打印到标准输出，仓库内不写死任何端口号或地址。接口契约见下节，与小程序内置适配器调用的是同一份路由实现，保证页面上跑的判定与用例核对的判定完全一致。

## 四、接口契约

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

覆盖率口径：**已认证联系人 ÷ 会员企业有效联系人总数**，已注销联系人不计入分母。前置数据为站点内 12 个有效联系人、其中 5 个已认证，覆盖率即 5 / 12 = 0.4167。

## 五、小程序入口参数（公开说明）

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

## 六、四张截图

截图由 `scripts/capture-screenshots.mjs` 通过 miniprogram-automator 在模拟器实跑取得（`App.captureScreenshot` 原始输出），文件名与内容一一对应：

| 文件 | 画面 |
| --- | --- |
| docs/screenshots/auth/01-authorize.png | 授权页：手机号快捷授权入口 |
| docs/screenshots/auth/02-choose-company.png | 选择企业页：搜索结果与「选择」按钮 |
| docs/screenshots/auth/03-pending.png | 提交后：认证状态为审核中 |
| docs/screenshots/auth/04-certified.png | 员工审核通过后：「我的」页显示已认证 |

截图尺寸均为模拟器实际输出尺寸 488 x 1052 像素，原始 PNG 未做缩放、裁剪或后期合成。

## 七、证据与验收

docs/checks/ac-states.log 是机器可读证据表，固定字段为 AC编号｜状态项｜期望值｜实测值｜证据文件，覆盖 AC1–AC4。期望值取自构造数据，实测值取自真实运行结果，两者不一致即为失败。

docs/checks/ac-live.log 是**模拟器真跑**的逐项核对结果，由 `scripts/e2e-live.mjs` 在微信开发者工具模拟器上真实点击、输入、导航后写出，
字段同样为 AC编号｜状态项｜期望值｜实测值｜结论，共 42 条：AC1 匹配链路 11 条、AC2 驳回与重新提交 8 条、AC3 覆盖率 9 条、AC4 截图定格状态 12 条、运行期 console 2 条。
配套的 `docs/checks/ac-console.log` 是同一次真跑中模拟器 console 的全量输出，用于证明运行期没有 error 与 warn。

docs/e2e/auth-run-report.md 记录 `npm run test:e2e` 在交付环境的实际执行情况：6 条用例逐条结果、耗时、退出码，
以及 `automator.connect` 端点的实际获取方式与失败重跑记录。

## 八、对接点

小程序侧的 miniprogram/utils/api.ts 目前内置适配器，直接调用与 mock server 相同的路由函数。对接真实后端时，把该适配器替换为 wx.request 调用即可，页面层与判定层无需改动；src/auth/state.ts 的纯函数不依赖任何运行时，可直接复用。

## 九、数据声明

- 会员手机号仅使用 13900000000 与 13900000001 两个虚构号码，企业联系人号段为 13900000026 至 13900000039，均为构造数据，不对应任何真实用户。
- 企业名仅使用「示例乙科技有限公司（虚构）」「示例丙供应链有限公司（虚构）」「示例丁智能装备有限公司（虚构）」。
- 会员、联系人、审计操作者均为虚构名称。
- 本工程不连接任何真实后端，不产生任何真实业务数据。
