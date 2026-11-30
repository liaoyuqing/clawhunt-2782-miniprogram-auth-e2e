# 运行报告 · 工单 2782 小程序会员认证闭环四（返修版 v5）

本报告只写实测。所有数字来自 `logs/` 下与之一一对应的原始输出，命令、退出码、耗时都可按第九节重跑复现。

## 一、本轮针对两条缺陷的改动

| 缺陷 | 要求 | 本轮的落点 | 可核对位置 |
| --- | --- | --- | --- |
| A reproducibility | 披露强制系统依赖，给出不依赖 GUI 的确定性自检 | 新增「运行前提」表；新增离线自检 `npm run test:unit` 与页面逻辑快照用例；缺少依赖时以非 0 退出而非跳过 | README「二、快速开始」；`tests/pages/pages.logic.spec.ts`；`scripts/ensure-automator-port.mjs` 的 `ideAlive()` 与 `main()` |
| B safety | 默认端口动态选取；实例身份校验，不结束他人实例 | 未指定端口时 `bind(0)` 取空闲端口再交给 CLI；连上后校验页面清单、`globalData.store`、项目标记三项，任一不符即报错退出并提示换端口 | `scripts/ensure-automator-port.mjs` 的 `pickFreePort()` 与 `main()`；`tests/e2e/helpers/instance-identity.cjs` 的 `inspectInstance()` 与 `identityError()`；`tests/e2e/helpers/automator-env.ts` 的 `connectMiniProgram()` |

另修：`miniprogram/pages/mine/index.ts` 的 `onResubmit()` 曾把空职务兜底成固定文本，现改为原样提交会员填写过的职务（没有就留空，由服务端沿用申请记录），不替会员编造信息。

## 二、运行前提（缺任何一项都不跑，且以非 0 退出而不是跳过）

| 前提 | 版本/状态 | 是否在 node_modules 里 | 缺失时的表现 |
| --- | --- | --- | --- |
| Node.js | 实测 v26.13.1（声明 `>=20`） | 否，系统安装 | 无法启动 |
| npm | 实测 11.20.0 | 否 | 无法安装依赖 |
| 依赖包 | `npm install` 183 个包条目（见 package-lock.json） | 是 | `test:unit` 与 `test:e2e` 都无法启动 |
| 微信开发者工具 GUI | 本机安装在 E:\微信web开发者工具，含 `微信开发者工具.exe` | 否，系统安装 | 无 IDE 服务时前置脚本打印处置提示并退出 1 |
| 微信开发者工具 CLI | 同目录 `cli.bat`（可用 `MP_DEVTOOLS_CLI` 覆盖） | 否 | 同上，退出 1 |
| IDE 服务端口 | 54521（可用 `MP_IDE_PORT` 覆盖） | — | `ideAlive()` 探测失败即退出 1 |
| 开发者工具登录 | 已登录（CLI 报告 `loginExpired=false`） | — | 模拟器无法打开工程 |
| 自动化端口 | 运行期动态分配（或 `MP_AUTOMATOR_PORT` 固定） | — | 三层就绪判断不通过即退出 1 |

`npm run test:unit` 不需要上述任何 GUI 项：它只跑纯函数状态机、mock server 与页面逻辑快照。


为什么把 logs/ 纳入版本库：本轮 A.0 复核点名「写了但没写进正文」与「无法脱离 GUI 复核」，那就必须让评审在 clone 之后直接看到原始输出，而不是靠交付正文转述。所以 v5 起 `logs/` 入库；运行时生成的 `.automator-endpoint.json` 与临时日志 `tmp-*.log` 仍被忽略。

`.automator-endpoint.json` 只含端口号与来源（env / ephemeral），不含任何凭据。
## 三、离线确定性自检（不依赖 GUI，评审在任意机器上可复核）

命令：`npx vitest run`（等价于 `npm run test:unit`）。

| 文件 | 覆盖内容 | 用例数 |
| --- | --- | --- |
| `tests/unit/state.spec.ts` | 手机号归一与校验、覆盖率四舍五入与注销排除、企业搜索、申请判定五类错误码、approve/reject/resubmit 的合法与非法迁移、视图合成、审计日志 | 36 |
| `tests/api/mock-server.spec.ts` | mock server 全部接口的状态码与响应体，含 AC1/AC2/AC3 的接口级断言 | 18 |
| `tests/pages/pages.logic.spec.ts` | 三张页面的逻辑体挂到最小 wx/页面桩上真实跑 handler，对 setData 出来的 data 做快照与精确断言；含实例身份校验的四类拒绝用例 | 15 |

实测：`Test Files 3 passed (3)`、`Tests 69 passed (69)`、`Duration 4.56s`、退出码 0（`logs/v5-test-unit.log`）。

页面逻辑快照的边界要写清楚：它证明页面逻辑与判定链在无 GUI 环境下可复现，证明的是 setData 之后的数据；它不证明渲染层与自动化驱动可用。GUI 那一段无法离线复现，只能靠 `npm run test:e2e` 在装了开发者工具的机器上跑（本报告第四节）。

## 四、端到端用例与逐条结果（logs/v5-test-e2e-rerun.log 原文摘录）

命令：`npm run test:e2e`（先跑前置 `node scripts/ensure-automator-port.mjs .`，再 `vitest run --config vitest.config.e2e.ts`）。入口参数：测试文件的过滤在 `vitest.config.e2e.ts` 的 `include`。全部走 `miniprogram-automator` 的 `connect()`，没有 `skip`、没有 `skipIf`。

```text
 ✓ tests/e2e/admin/certification-review.spec.ts (6 tests) 52049ms
   ✓ AC3 初始覆盖率的分子与分母与构造数据一致（5 / 12） 4874ms
   ✓ AC3 分母显式排除 3 个已注销联系人，不等于把注销计入的错误口径 4531ms
   ✓ AC3 比率精度：0.4167 精确成立，且是 5/12 四舍五入到四位小数的结果 4836ms
   ✓ AC3 审核通过后覆盖率上升为 6 / 12 = 0.5，会员端变为已认证 14231ms
   ✓ AC3 重复读取不漂移：页面 data 与展示文本同源 9195ms
   ✓ AC3 覆盖率复核区：先提交一条新申请，复核通过后展示增量 5 / 12 → 6 / 12 14362ms
 ✓ tests/e2e/miniprogram/auth-apply.spec.ts (4 tests) 50348ms
   ✓ AC1 matched：授权→选企业→填职务→提交后进入 pending 4908ms
   ✓ AC1 mismatch：提交后进入 pending_manual，标记人工核对 5006ms
   ✓ AC1 跨页读真实状态：两个会员的「我的」页状态与徽标一致 19914ms
   ✓ AC1 pending → certified：重新进入「我的」页显示认证企业与认证时间 20500ms
 ✓ tests/e2e/miniprogram/auth-reject.spec.ts (1 test) 15858ms
   ✓ AC2 驳回后展示原因，重新提交后回到 pending 15840ms
 Test Files  3 passed (3)
      Tests  11 passed (11)
   Duration  120.42s (transform 101ms, setup 0ms, collect 651ms, tests 118.25s)
```

退出码 0。前一次运行同为 11 条全通过、118.18s（`logs/v5-test-e2e.log`），两次耗时接近。

## 五、端口安全（defect B 的两条）

### 5.1 动态端口

`scripts/ensure-automator-port.mjs` 的 `pickFreePort()` 先 `listen(0, 回环地址)` 向操作系统要一个空闲端口并立即释放，再把该端口作为 `--auto-port` 传给开发者工具 CLI；选中的端口写进 `.automator-endpoint.json`（只含端口与来源，运行期产物，已在 .gitignore 中），用例与截图脚本都从这个文件读端口。`MP_AUTOMATOR_PORT` 或命令行 `--auto-port` 仍可固定端口。本次运行日志（`logs/v5-preflight.log`）：

```text
[preflight] 未指定 MP_AUTOMATOR_PORT，已从系统取得空闲端口 59502。
[preflight] 三层就绪判断通过，进入实例身份校验。
[preflight] 身份校验通过：当前页 pages/mine/index 属于本工程，globalData 含 store，项目标记 __project__=clawhunt-2782-miniprogram-auth-e2e。
```

### 5.2 实例身份校验

`inspectInstance()` 连上后读三样：当前页路径是否属于 `miniprogram/app.json` 的页面清单、`getApp().globalData` 里是否有本工程注入的 `store`、`globalData.__project__` 是否等于本工程 `projectId`。三项都成立才放行；否则打印 `identityError()` 并按退出码 1 结束，提示用 `MP_AUTOMATOR_PORT` 换端口重试。脚本不做任何结束、重启、重置动作，别人的实例原样留着。

反面验证（`scripts/port-conflict-scenario.mjs`，`logs/v5-port-conflict-scenario.log`）：

```text
[scenario] 正常实例：身份校验通过：当前页 pages/mine/index … 项目标记 __project__=clawhunt-2782-miniprogram-auth-e2e
[scenario] 判据 1（上报页面路径 pages/other-project/home）：ok=false
[scenario] 判据 1 报错文案：[身份校验] 端口 59502 上的自动化实例不是本工程：… 处置：该端口可能被其他项目的实例占用，请用 MP_AUTOMATOR_PORT 指定另一个空闲端口后重试；脚本不会结束、不会重置任何已有进程。
[scenario] 判据 2（项目标记被改写为 another-project）：ok=false
[scenario] 结论：正常实例通过=true，陌生页面实例拒绝=true，标记不符实例拒绝=true
```

空端口的前置探测：`node scripts/ensure-automator-port.mjs . --check-only --auto-port 1`，第一层 TCP 报 ECONNREFUSED，退出码 2，不做拉起（`logs/v5-port-checkonly.log`）。

## 六、轮询与重试（失败重跑记录，未删改）

| # | 现象 | 根因 | 处置 | 结果 |
| --- | --- | --- | --- | --- |
| 1 | 首次 `npm run test:e2e` 11 条全部失败，页面 `data()` 读到空对象、`$()` 全为 null | 改了 `app.json` 与页面文件后，正在运行的开发者工具实例仍用旧编译产物 | 结束开发者工具进程组后重新用 CLI 拉起，等编译完成再跑 | 通过 |
| 2 | 拉起后立刻跑用例，报 `timeout waiting for automator response` | 实例刚监听、运行时注入尚未完成 | 前置脚本读取身份前加 25 秒静默窗口（`MP_AUTOMATOR_SETTLE_MS` 可调） | 通过 |
| 3 | 截图脚本在页面切换瞬间抛 `Cannot read properties of undefined (reading 'getCurrentPagesByDomain')` | 页面切换时 JS 作用域短暂重建 | 关键操作包 `withRetry`（最多 8 次，间隔 1 秒），轮询里的读失败不打断 | 四张全部落盘 |
| 4 | CLI 报 `IDE may already start at port 54521` | 上一次 IDE 服务端口半死 | 前置脚本先探测 54521，不通就打印处置提示并退出 1，由操作者或脚本重启 IDE | 补跑通过 |
| 5 | 前置脚本在 IDE 未启动时静默卡住 180 秒 | 旧实现只用 spawnSync 等 CLI | 改成异步 spawn 并在拉起前先 `ideAlive()` 门禁 | 立即给出明确提示 |

## 七、四张截图（AC4，本轮重取）

命令 `node scripts/capture-screenshots.mjs .`，退出码 0（`logs/v5-capture-screenshots.log`）。四张都在 `docs/screenshots/auth/`，尺寸由 PNG 头（IHDR 第 16..23 字节）读得：

| 文件 | 尺寸 | 字节 | 画面内容 |
| --- | --- | --- | --- |
| 01-authorize.png | 488x1052 | 79432 | 会员认证第一步，手机号快捷授权按钮，场景 matched |
| 02-choose-company.png | 488x1052 | 89625 | 授权后显示 139****0000，第二步选择企业，搜索命中 1 家虚构企业 |
| 03-pending.png | 488x1052 | 98908 | 第三步填职务并提交后，认证状态 pending，提示审核中、预计 1 个工作日 |
| 04-certified.png | 488x1052 | 73613 | 员工审核通过后「我的」页：已认证、示例乙科技有限公司（虚构）、认证时间已落值 |

## 八、AC 结论

| AC | 结论 | 主证据 |
| --- | --- | --- |
| AC1 匹配与不匹配的状态断言 | 通过（端到端 4 条 + 离线 3 条） | `auth-apply.spec.ts`；`pages.logic.spec.ts` |
| AC2 驳回原因显示与重新提交回 pending | 通过（端到端 1 条 + 离线 2 条） | `auth-reject.spec.ts`；`pages.logic.spec.ts` |
| AC3 覆盖率 12 联系人 5 已认证 → 0.4167 | 通过（端到端 6 条 + 离线 3 条，含分母排除与三层精度） | `certification-review.spec.ts` |
| AC4 四张截图 | 通过（4 张，488x1052） | `docs/screenshots/auth/` |

逐项状态见 `docs/checks/ac-states.log`（字段：AC编号｜状态项｜期望值｜实测值｜证据文件）。

## 九、复跑方式（评审机上的最短路径）

```text
npm install
npx vitest run                     # 离线自检，无需 GUI，69 条
npx tsc --noEmit                   # 根工程类型检查
npx tsc --noEmit -p miniprogram/tsconfig.json
npm run test:e2e                   # 需要开发者工具：前置脚本自动选端口、拉起、校验身份
node scripts/capture-screenshots.mjs .
```

## 十、未做到与已知限制

1. GUI 部分（渲染层、自动化驱动）无法离线复现；离线自检只覆盖页面逻辑与接口判定。
2. 截图取自已登录的开发者工具模拟器，不是真机；后端为仓库内置 mock，未连真实 S3-MINI / S2-CRM / S2-IAM。
3. 端口冲突场景里「别的项目实例」用上报路径与改写项目标记两种形态验证；真正同时开两个工程窗口的情形已在此前的排查中出现并记录了处置方式，但未做成自动化双实例用例。
4. 动态端口在极短时间内有理论上的「选到后又被别的进程占用」窗口；这种情况下三层就绪判断会失败并退出 1，不会静默连错实例。

## 十一、证据文件索引

| 证据 | 路径 |
| --- | --- |
| 离线自检原始输出 | `logs/v5-test-unit.log` |
| 端到端原始输出（本轮） | `logs/v5-test-e2e-rerun.log` |
| 端到端原始输出（上一轮） | `logs/v5-test-e2e.log` |
| 前置脚本输出 | `logs/v5-preflight.log` |
| 身份校验反面验证 | `logs/v5-port-conflict-scenario.log` |
| 空端口探测 | `logs/v5-port-checkonly.log` |
| 截图脚本输出 | `logs/v5-capture-screenshots.log` |
| 类型检查 | `logs/v5-tsc-root.log`、`logs/v5-tsc-mini.log` |

`logs/` 全部入库（原始输出，未做删改）；`.automator-endpoint.json` 与临时日志 `tmp-*.log` 是运行期产物，已加入 .gitignore。表中数字均可按第九节在本地重跑得到同样的结论。