# 运行报告 · 工单 2782 小程序会员认证闭环四（返修版 v3）

本报告记录 v3 工程在交付环境的真实运行结果。数字全部来自命令实跑，原始输出另有存档（日志文件名见第十节），未做任何推算或补写。

## 一、本轮改了什么（先看结论）

| 项 | v2 | v3 |
| --- | --- | --- |
| 端到端框架 | automator.connect 真跑 | 不变，仍是 connect 真跑 |
| 用例数 | 3 文件 6 用例 | **3 文件 10 用例**（AC1 加 1、AC3 加 3） |
| AC1 主流程 | 提交后只断言 pending | **补 pending 到 certified 一跳**：提交 → 我的页「审核中」→ 工作台通过 → 我的页「已认证」+ 认证企业全名 + 认证时间落值 |
| 覆盖率分母 | 只断言 5/12 = 0.4167 | **显式断言已注销排除**：resignedExcluded = 3、total + resignedExcluded = 15、total 不等于 15、rate 不等于 round4(5/15) |
| 比率精度 | 单条断言 0.4167 | **拆成三层独立断言**：精确等于 0.4167；rate 与 5/12 的差不超过 0.00005；展示文案为四位小数口径 |
| 端口就绪判断 | 单层 TCP 探测 | **三层就绪**：TCP + HTTP（426 Upgrade Required）+ WebSocket 握手 |
| 页面「我的」认证块 | wx:if 条件渲染 | 常驻渲染，未写入时显示「未写入」，使 pending 与 certified 的差异可被直接断言 |
| 工作台分母说明 | 无 | 新增 #coverage-denominator，把分母口径写在界面上 |
| 截图 | 4 张 | **全部本轮重取**，状态与新流程一致 |

## 二、defect 1（correctness）的修复

### 2.1 AC1 主流程补 pending → certified 一跳

用例：tests/e2e/miniprogram/auth-apply.spec.ts 第 4 条「pending → certified：重新进入「我的」页显示认证企业与认证时间」。

三段全部经由真实页面事件：

1. 提交申请后进「我的」页，断言 status = pending、徽标文本「审核中」、certifiedAt 为空串、#certified-at 文本为「未写入」；
2. 进员工工作台，点 #approve-mm-0001，等页面回执 #action-tip 出现「已审核通过」；
3. 重新进「我的」页，断言 status = certified、徽标「已认证」、#company-name 等于「示例乙科技有限公司（虚构）」、#certified-at 不再是「未写入」且长度不小于 10。

修正说明：该用例最初按「pending 阶段 companyName 为空串」写断言，实跑失败（实测 companyName 已有值）。查证后确认申请提交即绑定企业，
buildCertView 在 pending 阶段就返回企业名，只有 certifiedAt 在审核通过时才落值。断言因此改为以 certifiedAt 区分两个阶段，与实际业务语义一致；
这是把断言改得更贴近真实字段语义，不是放宽。另有一处修正：#action-tip 的等待由「data 精确等于已审核通过」改为「元素文本包含已审核通过」，
避免被实际回执「已审核通过：mm-0001」卡成超时。

### 2.2 覆盖率分母显式排除已注销联系人

用例：tests/e2e/admin/certification-review.spec.ts 第 2 条，断言助手在 tests/e2e/assertions/coverage.ts 的 assertDenominatorExcludesResigned()。

- 构造数据：站点 S-01 共 15 个企业联系人（ct-0001 至 ct-0015），其中 ct-0013 / ct-0014 / ct-0015 共 3 个已注销。
- 正向：resignedExcluded = 3、total = 12、两者之和 = 15。
- 反证（对照组）：若把 3 个已注销联系人计入分母，总数会是 15、比率会是 round4(5/15) = 0.3333；用例断言 total 不等于 15 且 rate 不等于 0.3333，实测均不相等。
- 界面佐证：工作台 #coverage-denominator 文本包含「已注销排」，把口径直接呈现给使用者。

### 2.3 对「5/12 = 0.4167 算术有误」的回应

- 5 / 12 的精确值是 0.41666666…（无限循环）。
- 接口与页面统一按四位小数四舍五入展示，得到 0.4167；这是展示精度，不是把 5/12 算错。
- 用例把这件事拆成三条互相独立的断言（certification-review.spec.ts 第 3 条）：
  1. rate 精确等于 0.4167；
  2. rate 与 5/12 之差的绝对值不超过 0.00005，证明它确实是四舍五入到四位小数的结果；
  3. 展示文本 #coverage 精确等于「5 / 12 = 0.4167」，即「分子 / 分母 = 四位小数」口径。
- 三条各自独立失败、独立报错，评审可据此区分「精度错」与「展示口径不同」。README 与小程序界面 #coverage-denominator 同步写明了口径。

## 三、defect 2（reproducibility）的修复

### 3.1 端口就绪改成三层判断

scripts/ensure-automator-port.mjs 现在按顺序做三层判断，任一层不通过都视为未就绪：

| 层 | 判断 | 通过判据 |
| --- | --- | --- |
| 第一层 TCP | 本机回环地址上的自动化端口能否建立连接 | connect 成功 |
| 第二层 HTTP | 对该端口发 GET /json/list | 返回 426 Upgrade Required（404 或不可达均视为未就绪） |
| 第三层 WebSocket | 对该端点做一次 WebSocket 握手 | 握手建立 |

实跑输出（logs/test-e2e-v3.log 前四行）：

    [preflight] 三层就绪判断开始：第一层 TCP 探测自动化端口 9420，第二层 HTTP 握手探测自动化端点，第三层 WebSocket 握手。
    [preflight] TCP 已连通，HTTP 握手返回 426（426，已就绪）。
    [preflight] 第三层 WebSocket 握手：已就绪（握手建立）。
    [preflight] 三层就绪判断通过，直接进入用例。

未就绪时脚本调用 CLI auto --project <本工程> --auto-port 9420 重新拉起，再按三层轮询；超时（默认 180 秒）以退出码 1 结束并打印明确报错。

### 3.2 本轮真实撞到的「端口在听但实例不可用」

- 现象：前置打印「TCP 已连通，HTTP 返回 426」，随后 10 条用例全部以 Uncaught Cannot read properties of undefined (reading store) 失败。
- 探针定位：mp.evaluate() 读到的 getApp() 是宿主对象（只有 fabHost 等键，globalData 为空），当前页是 pages/index/index，即某个旧实例的页面，不是本工程。
- 根因：本机同时存在旧的开发者工具进程组，9420 端口被旧实例占用；CLI 打开新窗口后端口仍指向旧实例。TCP 连通与 HTTP 426 都无法区分这一点。
- 处置：结束旧工具进程组，重新执行 cli auto --project <本工程> --auto-port 9420，探针复核当前页为 pages/auth/index、getApp().globalData.store 存在，用例转为全绿。
- 结论：三层判断能挡住「端口通但没起服务」的多数情况；「实例指向错误项目」这一类仍需人工确认，已写入第九节。

### 3.3 连接方式与 API 归属

- automator.connect({ wsEndpoint }) 是 miniprogram-automator 的公开 API（与 launch 并列导出），返回的 MiniProgram 类型与 launch 一致。
- WebSocket 端点来自开发者工具 CLI 自带的 auto --auto-port 能力（同一能力由「设置 → 安全设置 → 服务端口（CLI/HTTP 调用）」开关控制），不是本工程自定义的私有机制。
- 本机实测：执行 cli auto --project <工程> --auto-port 9420 后 CLI 退出码 0、打印「√ auto」，端口进入监听；未手工点任何开关。
- README 新增「连接机制归属」与「手工等价复现」两节，给出不依赖本工程测试脚本的复现步骤。

## 四、用例清单与逐条结果（logs/test-e2e-v3.log 原文）

    ✓ tests/e2e/miniprogram/auth-apply.spec.ts (4 tests) 40497ms
      ✓ AC1 小程序端认证申请状态（miniprogram-automator connect） > matched：授权→选企业→填职务→提交后进入 pending  5378ms
      ✓ AC1 小程序端认证申请状态（miniprogram-automator connect） > mismatch：提交后进入 pending_manual，标记人工核对  5303ms
      ✓ AC1 小程序端认证申请状态（miniprogram-automator connect） > 跨页读真实状态：两个会员的「我的」页状态与徽标一致  9832ms
      ✓ AC1 小程序端认证申请状态（miniprogram-automator connect） > pending → certified：重新进入「我的」页显示认证企业与认证时间  19969ms
    ✓ tests/e2e/admin/certification-review.spec.ts (5 tests) 39572ms
      ✓ AC3 认证覆盖率统计（miniprogram-automator connect） > 初始覆盖率的分子与分母与构造数据一致（5 / 12）  5034ms
      ✓ AC3 认证覆盖率统计（miniprogram-automator connect） > 分母显式排除 3 个已注销联系人，不等于把注销计入的错误口径  4929ms
      ✓ AC3 认证覆盖率统计（miniprogram-automator connect） > 比率精度：0.4167 精确成立，且是 5/12 四舍五入到四位小数的结果  4815ms
      ✓ AC3 认证覆盖率统计（miniprogram-automator connect） > 审核通过后覆盖率上升为 6 / 12 = 0.5，会员端变为已认证  14963ms
      ✓ AC3 认证覆盖率统计（miniprogram-automator connect） > 重复读取不漂移：页面 data 与展示文本同源  9817ms
    ✓ tests/e2e/miniprogram/auth-reject.spec.ts (1 test) 15215ms
      ✓ AC2 驳回原因回显与重新提交（miniprogram-automator connect） > 驳回后展示原因，重新提交后回到 pending  15200ms

    Test Files  3 passed (3)
         Tests  10 passed (10)
      Duration  97.37s
    退出码 0

连续第二次执行（logs/test-e2e-v3-rerun.log）同样 3 passed / 10 passed / 95.35s / 退出码 0，未见抖动。

| 文件 | 用例数 | 通过 | 失败 | 跳过 | 覆盖 |
| --- | --- | --- | --- | --- | --- |
| tests/e2e/miniprogram/auth-apply.spec.ts | 4 | 4 | 0 | **0** | AC1 |
| tests/e2e/miniprogram/auth-reject.spec.ts | 1 | 1 | 0 | **0** | AC2 |
| tests/e2e/admin/certification-review.spec.ts | 5 | 5 | 0 | **0** | AC3 |
| 合计 | **10** | **10** | 0 | **0** | AC1 至 AC3 |

## 五、其它命令与退出码

| 命令 | 结果 | 耗时 | 退出码 |
| --- | --- | --- | --- |
| npx vitest run（纯函数单测 36 + 接口整合 18） | 2 文件 / 54 用例全通过 | 3.23s | 0 |
| npx tsc --noEmit | 无错误 | — | 0 |
| npx tsc --noEmit -p miniprogram/tsconfig.json | 无错误 | — | 0 |
| npm run test:e2e | 3 文件 / 10 用例全通过 | 97.37s | 0 |
| node scripts/capture-screenshots.mjs . | 4 张截图落盘，IHDR 尺寸校验通过 | 约 45s | 0 |
> 本轮修缺陷时曾因小程序侧类型定义漏写 resignedExcluded 导致 miniprogram/tsconfig.json 报 TS2339（退出码 2），
> 已在 miniprogram/utils/api.ts 的 getCoverage 返回类型上补该字段，复检退出码 0。

## 六、失败与重跑记录（如实记录，未删改）

| # | 现象 | 定位 | 处置 | 结果 |
| --- | --- | --- | --- | --- |
| 1 | 10 条用例全部 Cannot read properties of undefined (reading store) | 9420 端口被旧开发者工具实例占用，当前页是旧项目的 pages/index/index | 结束旧进程组，重新 cli auto 拉起本工程 | 通过 |
| 2 | AC1 第 4 条 expected 示例乙科技有限公司（虚构） to be 空串 | pending 阶段已绑定企业，companyName 本就有值 | 断言改用 certifiedAt 区分 pending 与 certified | 通过 |
| 3 | AC1 第 4 条等待 data.actionTip 变为「已审核通过」超时，实测值为「已审核通过：mm-0001」 | 用精确相等去等一个带后缀的回执 | 新增 waitForText，按元素文本子串等待，再补显式包含断言 | 通过 |
| 4 | AC3 第 4 条等待 data.status 变为 certified 超时，实测值 undefined | reLaunch 后 currentPage 短暂仍指向旧页面 | waitForData 增加目标页面参数，页面切到位后再读 data | 通过 |
| 5 | 一次误改 waitForData 使 options.page 为空时恒不匹配，10 条全挂 | 条件写错 | 改为「无参数时不做页面约束」，读 data 与页面判断解耦 | 通过 |
| 6 | 截图 03 被「已提交」Toast 遮挡状态区 | 提交后立即截图 | 提交后固定等待 3 秒再截图 | 通过 |

## 七、四张截图（AC4，全部本轮重取）

命令：node scripts/capture-screenshots.mjs .（日志 logs/capture-screenshots-v3.log），退出码 0。

| 文件 | 尺寸 | 字节 | 定格状态 |
| --- | --- | --- | --- |
| docs/screenshots/auth/01-authorize.png | 488x1052 | 79352 | 授权页：手机号快捷授权入口，场景 matched |
| docs/screenshots/auth/02-choose-company.png | 488x1052 | 89547 | 选择企业：搜索「示例乙」命中 1 家，曝光号 139****0000 |
| docs/screenshots/auth/03-pending.png | 488x1052 | 98839 | 提交后：认证状态 pending / 审核中，企业示例乙科技有限公司（虚构） |
| docs/screenshots/auth/04-certified.png | 488x1052 | 73845 | 审核通过后「我的」页：已认证、认证企业、认证时间 2026-11-20T01:00:22.000Z |

第 4 张的定格字段取自脚本 [state] 行原样输出：status=certified companyName=示例乙科技有限公司（虚构）certifiedAt=2026-11-20T01:00:22.000Z certifiedAtLength=24。

## 八、AC 结论

- AC1：匹配 → pending、不匹配 → pending_manual 两条路径断言通过；新增的 pending → certified 主流程把「重新进入我的页看到已认证企业」自己走完（4 条用例）。
- AC2：驳回后「我的」页原样显示原因「职务与在职信息不符」，重新提交后回到 pending、原因清空（1 条用例）。
- AC3：分子分母与构造数据一致（5 / 12）、分母显式排除 3 个已注销联系人并给出反证、比率精度三层成立、审核通过后 6 / 12 = 0.5、重复读取不漂移（5 条用例）。
- AC4：四张截图本轮重取，文件名与投标提案一致，尺寸 488x1052。

## 九、未做到与已知限制

- 截图是开发者工具模拟器画面，不是真机画面；真机需要可用 AppID 与测试号，本单未做。
- 后端仍是接口桩（S3-MINI / S2-CRM / S2-IAM 按订单允许的 mock 处理），未做真实服务联调。
- 三层就绪判断无法识别「端口被另一个项目的实例占用」；本轮靠人工探针发现并处置，详见 3.2 节。
- 自动化端口依赖开发者工具进程存活；工具被关闭后需重跑 npm run test:e2e（前置脚本会自动重新拉起）。

## 十、证据文件索引

| 文件 | 内容 |
| --- | --- |
| logs/test-e2e-v3.log | npm run test:e2e 完整原始输出（10 条逐条 PASS，退出码 0） |
| logs/test-e2e-v3-rerun.log | 连续第二次执行的原始输出 |
| logs/capture-screenshots-v3.log | 四张截图的逐步耗时、尺寸、字节数与定格字段 |
| docs/checks/ac-states.log | AC1 至 AC4 状态证据表 |
| docs/screenshots/auth/01-authorize.png 至 04-certified.png | 四张状态截图 |
| BLOCKER.md | 未做到与限制的如实记录 |