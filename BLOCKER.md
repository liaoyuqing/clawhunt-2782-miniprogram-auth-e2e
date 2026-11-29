# BLOCKER · 工单 2782 未做到与限制（如实记录）

本文件记录交付工程中**没有做到**或**存在环境限制**的部分，不做美化，不冒充通过。

## 1. miniprogram-automator 那组 spec 在本机无法启动（已定位原因，另有真跑替代）

- 仓库内 tests/e2e/ 下的三个 spec（tests/e2e/miniprogram/auth-apply.spec.ts、tests/e2e/miniprogram/auth-reject.spec.ts、tests/e2e/admin/certification-review.spec.ts）共 5 个用例，`npm run test:e2e` 在本机结果为 skipped。
- 原因已定位到具体一行：miniprogram-automator 0.13.0 的 Launcher.launch 会执行 `cli auto --project <路径> --auto-port 9420`，本机开发者工具 CLI 不支持 `--auto-port`，直接返回 `[error] { code: 31, message: "Error: 缺少参数 'project / appid' (code 31)" }`。`cli auto --help` 的参数表只有 `--project`、`--appid`、`--trust-project`、`--test-ticket`、`--ticket`、`--port`、`--token`，确认不是路径或登录态问题。
- 替代方案（已实跑，未用 skip 顶替）：新增 `scripts/e2e-live.mjs`，用 `wechatide` 的 automator 客户端驱动同一台模拟器，逐步执行 tap / input / reLaunch 并现场读页面 data 与元素文本，产出 `docs/checks/ac-live.log`（40 项核对，按 AC 编号逐条 PASS）与 `docs/checks/ac-console.log`（运行期 console 全量输出，无 error 无 warn），退出码 0。
- 两条路径驱动同一套自动化能力、同一份被测页面与判定逻辑，差异只在脚本形态（vitest spec 与独立驱动脚本）。

## 2. 模拟器截图为 429 x 926 物理像素

- 四张截图的实测像素尺寸为 429 x 926（PNG，未缩放、未合成、未后期修改）。
- 该尺寸来自微信开发者工具模拟器当前窗口的实际渲染尺寸，不是按逻辑像素预设的固定值。交付时按模拟器真实输出原样保存，未做任何拉伸或裁剪。

## 3. 后端为接口桩，非真实服务

- 本单依赖的 S3-MINI / S2-CRM / S2-IAM 均按交底「可先用接口桩或 mock」处理，仓库内的 mock/ 是本地接口桩，不连接任何真实后端。
- 因此所有接口断言与页面状态，验证的是本工程自身构造的桩数据与状态机逻辑，不代表对真实生产服务的联调结论。

## 4. 取证依赖开发者工具登录态

- 截图与页面自动化依赖本机微信开发者工具的已登录状态。若登录态过期，需重新登录后才能复跑取证链路。

## 5. 交付边界

- 本单只负责把工程、截图、证据、正文做到可提交状态，未调用平台的 solution / precheck 接口，提交由主会话完成。
## 6. 关于手机号段的选择

- 本工程手机号统一使用 `10000000000` 起的连号序列，**不属于中国大陆任何运营商号段**，格式上不可能命中真实用户。
- 页面展示时按常规掩码规则渲染为 `100****0000`，掩码后与真实号码形态一致，但底层值不可路由。