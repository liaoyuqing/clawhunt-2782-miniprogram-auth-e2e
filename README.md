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

端到端用例有两条可执行路径，两条都会真实驱动页面事件并现场读值，没有一条是「跳过即为通过」：

**路径一：wechatide 实跑（推荐，交付环境已验证）**

    wechatide -c ide open_project_window --project <本工程绝对路径>
    node scripts/e2e-live.mjs <本工程绝对路径>

它用 `wechatide` 的 automator 客户端逐步驱动同一台模拟器，把 44 条核对项按 AC 编号写进 `docs/checks/ac-live.log`，退出码 0 表示全部通过。

**路径二：miniprogram-automator（需要本机 CLI 支持 --auto-port）**

    set MP_AUTOMATOR_CLI=<微信开发者工具 CLI 路径>
    set MP_PROJECT_PATH=<本工程绝对路径>
    npm run test:e2e

本机安装的开发者工具 CLI 不接受 `--auto-port` 参数（返回 code 31「缺少参数 project / appid」），因此该路径在本交付环境无法启动，`npm run test:e2e` 会整体 skip 并明确报告 skip 原因；未提供两个环境变量时同样跳过，不会输出任何「通过」结论。


## 三、本地 mock server

npm run mock 会启动一个仅用 Node 内置 http 模块实现的 mock server，无任何第三方依赖。监听端口由操作系统在启动时**随机分配**，实际端口在启动后打印到标准输出，仓库内不写死任何端口号或地址。接口契约见下节，与小程序内置适配器调用的是同一份路由实现，保证「页面上跑的判定」和「用例断言的判定」完全一致。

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

截图由微信开发者工具 CLI 在模拟器实跑取得，文件名与内容一一对应：

| 文件 | 画面 |
| --- | --- |
| docs/screenshots/auth/01-authorize.png | 授权页：手机号快捷授权入口 |
| docs/screenshots/auth/02-choose-company.png | 选择企业页：搜索结果与「选择」按钮 |
| docs/screenshots/auth/03-pending.png | 提交后：认证状态为审核中 |
| docs/screenshots/auth/04-certified.png | 员工审核通过后：「我的」页显示已认证 |

截图尺寸均为模拟器实际输出尺寸，原始 PNG 未做缩放。

## 七、证据与验收

docs/checks/ac-states.log 是机器可读证据表，固定字段为 AC编号｜状态项｜期望值｜实测值｜证据文件，覆盖 AC1–AC4。期望值取自构造数据，实测值取自真实运行结果，两者不一致即为失败。

docs/checks/ac-live.log 是**模拟器真跑**的逐项核对结果，由 `scripts/e2e-live.mjs` 在微信开发者工具模拟器上真实点击、输入、导航后写出，
字段同样为 AC编号｜状态项｜期望值｜实测值｜结论，共 40 条：AC1 状态断言 9 条、AC2 驳回与重新提交 8 条、AC3 覆盖率 9 条、AC4 截图定格状态 12 条、运行期 console 2 条。
配套的 `docs/checks/ac-console.log` 是同一次真跑中模拟器 console 的全量输出，用于证明运行期没有 error 与 warn。

docs/e2e/auth-run-report.md 记录两条端到端路径在交付环境的实际可用情况：wechatide 路径的实跑结果与耗时，以及 miniprogram-automator 路径因本机 CLI 不接受 `--auto-port` 而无法启动的事实。

## 八、对接点

小程序侧的 miniprogram/utils/api.ts 目前内置适配器，直接调用与 mock server 相同的路由函数。对接真实后端时，把该适配器替换为 wx.request 调用即可，页面层与判定层无需改动；src/auth/state.ts 的纯函数不依赖任何运行时，可直接复用。

## 九、数据声明

- 手机号仅使用 10000000000 与 10000000001 两个虚构号码。
- 企业名仅使用「示例乙科技有限公司（虚构）」「示例丙供应链有限公司（虚构）」「示例丁智能装备有限公司（虚构）」。
- 会员、联系人、审计操作者均为虚构名称。
- 本工程不连接任何真实后端，不产生任何真实业务数据。