/**
 * scripts/e2e-live.mjs —— 真跑端到端：用本机微信开发者工具（wechatide CLI）驱动模拟器，
 * 逐步点击 / 输入 / 导航，读页面 data 与元素文本，把真实 PASS/FAIL 写进 docs/checks/ac-live.log。
 *
 * 为什么不用 miniprogram-automator：它调用 cli.bat auto --project ... --auto-port 9420，本机 CLI 不接受
 * --auto-port（返回 code 31「缺少参数 project / appid」），连不上自动化的 9420 端口。
 * wechatide 的 automator 客户端驱动的是同一个模拟器运行时，页面 data、事件与判定逻辑完全一致，
 * 所以这里改为逐步驱动并现场读值，不做任何桩替换、不改页面代码。
 *
 * 前置：wechatide -c ide open_project_window --project <本项目根>（模拟器窗口已打开）
 * 用法：node scripts/e2e-live.mjs <项目绝对路径>
 * 退出码：全部核对项 PASS 为 0，否则为 1。
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const PROJECT = path.resolve(process.argv[2] ?? ".");
const LOG_PATH = path.join(PROJECT, "docs", "checks", "ac-live.log");
const TMP = path.join(os.tmpdir(), "mp-e2e-live");
const NL = String.fromCharCode(10);
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });

const rows = [];
// 命令行参数一律加双引号：路径含空格时必需，且不影响无空格的值。
const q = (text) => String.fromCharCode(34) + text + String.fromCharCode(34);
let seq = 0;

// 调一次 wechatide：stdout/stderr 直接写文件描述符再读回，
// 不把子进程输出接到管道（本机沙箱拒绝创建管道）。
function call(client, tool, args) {
  seq += 1;
  const out = path.join(TMP, "call-" + seq + ".json");
  const bat = path.join(TMP, "call-" + seq + ".cmd");
  const parts = ["wechatide", "-c", client, tool, "--project", q(PROJECT)];
  for (const key of Object.keys(args || {})) {
    const value = args[key];
    if (value === undefined || value === null || value === "") continue;
    parts.push("--" + key, q(String(value)));
  }
  // 整条命令行先写进 .cmd 再执行：cmd.exe 直接吃带引号的单字符串时会把内层引号吃掉，
  // 导致 grep 这类带空格的值被拆成多个参数（曾报 Unknown argument: i / n）。
  // .cmd 必须用 CRLF 行尾：LF-only 会被 cmd 按字节切错（曾报 'atide' 不是命令）。
  const CRLF = String.fromCharCode(13) + String.fromCharCode(10);
  fs.writeFileSync(bat, "@echo off" + CRLF + parts.join(" ") + " > " + q(out) + " 2>&1" + CRLF, "utf8");
  try {
    execFileSync("cmd.exe", ["/c", bat], { stdio: ["ignore", "ignore", "ignore"] });
  } catch (err) {
    void err;
  }
  const raw = fs.readFileSync(out, "utf8");
  const i0 = raw.indexOf("{");
  const i1 = raw.lastIndexOf("}");
  if (i0 < 0 || i1 < i0) throw new Error(tool + " 没有返回 JSON：" + raw.slice(0, 200));
  return JSON.parse(raw.slice(i0, i1 + 1));
}

function must(res, what) {
  if (!res || res.ok !== true) throw new Error(what + " 调用失败：" + String(res && res.message).slice(0, 160));
  return res.result;
}

const nav = (url) => must(call("automator", "automation_navigate", { action: "reLaunch", url }), "reLaunch " + url);
const tap = (sel) => must(call("automator", "automation_element_action", { action: "tap", selector: sel }), "tap " + sel);
const fill = (sel, value) => must(call("automator", "automation_element_action", { action: "input", selector: sel, value }), "input " + sel);
const textOf = (sel) => must(call("automator", "automation_element_action", { action: "text", selector: sel }), "text " + sel);
const dataOf = (field) => must(call("automator", "automation_page_action", { action: "getData", "data-path": field }), "getData " + field).data;
const pageNow = () => must(call("automator", "automation_runtime_info", { action: "currentPage" }), "currentPage").currentPage;
const resetRuntime = () => must(call("project-action", "simulator_refresh", {}), "simulator_refresh");

// 记一条核对：AC 编号 | 状态项 | 期望值 | 实测值 | 结论。
function record(ac, label, expected, actual) {
  const same = JSON.stringify(expected) === JSON.stringify(actual);
  rows.push([ac, label, JSON.stringify(expected), JSON.stringify(actual), same ? "PASS" : "FAIL"]);
  process.stdout.write((same ? "[PASS] " : "[FAIL] ") + ac + " " + label + " 期望=" + JSON.stringify(expected) + " 实测=" + JSON.stringify(actual) + NL);
  return same;
}

/** 从授权页真实走完三步提交，全程只用页面事件。 */
async function submitFromAuthorize(caseType) {
  await nav("/pages/auth/index?case=" + caseType);
  await tap("#authorize");
  await tap("#pick-co-0001");
  await fill("#position", "招商主管");
  await tap("#submit-auth");
}

async function main() {
  // 开跑先让模拟器重编译一次：mock 内存仓随之重建为前置数据，保证每条路径从干净状态开始。
  await resetRuntime();
  await new Promise((r) => setTimeout(r, 7000));

  // ---------- AC1：匹配与不匹配两条路径的状态核对 ----------
  await submitFromAuthorize("matched");
  record("AC1", "匹配路径-页面阶段 stage", "pending", await dataOf("stage"));
  record("AC1", "匹配路径-认证状态 resultStatus", "pending", await dataOf("resultStatus"));
  record("AC1", "匹配路径-结果提示含审核中", true, String(await dataOf("resultTip")).includes("审核中"));

  await submitFromAuthorize("mismatch");
  record("AC1", "不匹配路径-认证状态 resultStatus", "pending_manual", await dataOf("resultStatus"));
  record("AC1", "不匹配路径-结果提示含人工核对", true, String(await dataOf("resultTip")).includes("人工核对"));

  // 匹配结论的完整链路必须可核对：授权桩返回的号码 → 构造联系人里的号码 → decideApply 归一比对。
  // 页面 data 上的 phone 是授权桩原值（11 位连号），phoneMasked 是它按掩码规则渲染的结果。
  // 号码与掩码要读「匹配」场景那一页，所以重新走一遍 matched 并停在选企业步，
  // 之后再用同一份数据仓读两个会员的「我的」页状态（reLaunch 不会重建运行时）。
  await nav("/pages/auth/index?case=matched");
  await tap("#authorize");
  const stubPhone = await dataOf("phone");
  record("AC1", "授权桩返回号码与构造联系人 ct-0001 同号", "13900000000", stubPhone);
  record("AC1", "掩码由同一号码按 3+4+4 规则生成", "139****0000", await textOf("#phone-masked"));

  // 跨页读真实状态：两个会员的认证状态写在同一份数据仓里，改页面不改判定。
  // 会员与场景的对应关系以数据仓为准：mm-0001 是 matched（手机号与联系人同号），mm-0002 是 mismatch。
  // 先读 mismatch 会员的人工核对结果，再读 matched 会员的审核中结果。
  await nav("/pages/mine/index?member_id=mm-0002");
  record("AC1", "不匹配会员「我的」页状态", "pending_manual", await dataOf("status"));
  record("AC1", "不匹配会员状态徽标文案", "待人工核对", await textOf("#status-badge"));
  await nav("/pages/mine/index?member_id=mm-0001");
  record("AC1", "匹配会员「我的」页状态", "pending", await dataOf("status"));
  record("AC1", "匹配会员状态徽标文案", "审核中", await textOf("#status-badge"));

  // ---------- AC2：驳回原因回显与重新提交 ----------
  // 驳回动作由员工工作台发起，走 /api/crm/certifications/:id/reject，不是前端伪写。
  await nav("/pages/console/certifications/index?status=pending");
  const pendingRows = await dataOf("rows");
  record("AC2", "工作台待审队列包含 mm-0001", true, Array.isArray(pendingRows) && pendingRows.some((r) => r.memberId === "mm-0001"));
  await fill("#reject-reason-input", "职务与在职信息不符");
  await tap("#reject-mm-0001");
  record("AC2", "驳回回执 actionTip 含已驳回", true, String(await dataOf("actionTip")).includes("已驳回"));

  await nav("/pages/mine/index?member_id=mm-0001");
  record("AC2", "驳回后会员状态", "rejected", await dataOf("status"));
  record("AC2", "驳回原因原样回显", "职务与在职信息不符", await textOf("#reject-reason"));
  record("AC2", "驳回后允许重新提交 canResubmit", true, await dataOf("canResubmit"));
  await tap("#resubmit");
  record("AC2", "重新提交后状态回到 pending", "pending", await dataOf("status"));
  record("AC2", "重新提交后驳回原因清空", "", await dataOf("rejectReason"));
  // 重新提交后状态已回到 pending，驳回卡片（含回执行）随之收起，回执文案从页面 data 读取。
  record("AC2", "重新提交回执文案", "已重新提交，等待员工审核", await dataOf("resubmitTip"));

  // ---------- AC3：认证覆盖率统计值 ----------
  // 站点 S-01 构造 12 个有效联系人（ct-0013..ct-0015 已注销，不计入分母），其中 5 个已认证 → 5/12 = 0.4167。
  await nav("/pages/console/certifications/index?status=pending");
  const cov = await dataOf("coverage");
  record("AC3", "覆盖率分子 certified", 5, cov && cov.certified);
  record("AC3", "覆盖率分母 total（已排除注销）", 12, cov && cov.total);
  record("AC3", "覆盖率 rate 保留四位", 0.4167, cov && cov.rate);
  record("AC3", "覆盖率展示文本", "5 / 12 = 0.4167", await textOf("#coverage"));

  // 待人工核对队列单独成列：不匹配的申请不混进正常待审队列。
  await nav("/pages/console/certifications/index?status=pending_manual");
  const manualRows = await dataOf("rows");
  record("AC3", "待人工核对队列包含 mm-0002", true, Array.isArray(manualRows) && manualRows.some((r) => r.memberId === "mm-0002"));
  record("AC3", "待人工核对队列不含已匹配的 mm-0001", false, Array.isArray(manualRows) && manualRows.some((r) => r.memberId === "mm-0001"));

  // 审核通过一条后覆盖率必须变成 6/12 = 0.5：统计跟着状态迁移联动，不是写死的数字。
  await nav("/pages/console/certifications/index?status=pending");
  await tap("#approve-mm-0001");
  record("AC3", "审核通过回执 actionTip 含已审核通过", true, String(await dataOf("actionTip")).includes("已审核通过"));
  const covAfter = await dataOf("coverage");
  record("AC3", "审核通过后 certified 变为 6", 6, covAfter && covAfter.certified);
  record("AC3", "审核通过后 rate 变为 0.5", 0.5, covAfter && covAfter.rate);

  // ---------- AC4：四张小程序截图的文本旁证 ----------
  // 截图本身是图片证据；这里把每张截图定格时的路由、阶段与关键文案同步落成文本行，评审不开图也能核对。
  // 先重编译把数据仓恢复成前置数据，再走一遍 授权 → 选企业 → 审核中 → 已认证。
  await resetRuntime();
  await new Promise((r) => setTimeout(r, 7000));
  await nav("/pages/auth/index?case=matched");
  record("AC4", "截图1 授权页-阶段", "authorize", await dataOf("stage"));
  record("AC4", "截图1 授权页-授权按钮文案", "手机号快捷授权", await textOf("#authorize"));
  await tap("#authorize");
  record("AC4", "截图2 选企业-阶段", "company", await dataOf("stage"));
  record("AC4", "截图2 选企业-手机号已掩码", true, /^\d{3}\*{4}\d{4}$/.test(String(await dataOf("phoneMasked"))));
  record("AC4", "截图2 选企业-关键词默认筛选后条数", 1, await dataOf("companies.length"));
  await tap("#pick-co-0001");
  record("AC4", "截图2 选企业-选中企业名", "示例乙科技有限公司（虚构）", await textOf("#picked-company"));
  await fill("#position", "招商主管");
  await tap("#submit-auth");
  record("AC4", "截图3 审核中-提交后阶段", "pending", await dataOf("stage"));
  record("AC4", "截图3 审核中-结果状态", "pending", await dataOf("resultStatus"));
  record("AC4", "截图3 审核中-当前页路由", "pages/auth/index", (await pageNow()).path);
  await nav("/pages/console/certifications/index?status=pending");
  await tap("#approve-mm-0001");
  await nav("/pages/mine/index?member_id=mm-0001");
  record("AC4", "截图4 已认证-会员认证状态", "certified", await dataOf("status"));
  record("AC4", "截图4 已认证-徽标文案", "已认证", await textOf("#status-badge"));
  record("AC4", "截图4 已认证-权益提示文案", true, String(await dataOf("statusTip")).includes("认证已完成"));

  // ---------- 运行期无异常 ----------
  // console 缓冲区里只应有 info/log 两类常规输出；出现 error/warn 即视为运行期异常。
  const all = must(call("runtime", "get_simulator_console", { command: "grep -n ." }), "console 全量");
  const allText = typeof all === "string" ? all : JSON.stringify(all);
  const lines = allText.split(String.fromCharCode(10)).filter(Boolean);
  const badLines = lines.filter((l) => l.indexOf("[error]") >= 0 || l.indexOf("[warn]") >= 0);
  record("ENV", "模拟器 console 无 error 与 warn", 0, badLines.length);
  record("ENV", "模拟器 console 总行数大于 0", true, lines.length > 0);
  fs.writeFileSync(path.join(PROJECT, "docs", "checks", "ac-console.log"), allText + String.fromCharCode(10), "utf8");
}

function writeLog() {
  const header = ["AC编号", "状态项", "期望值", "实测值", "结论"].join(" | ");
  const lines = rows.map((r) => r.join(" | "));
  const failed = rows.filter((r) => r[4] === "FAIL").length;
  const summary = NL + "核对项合计 " + rows.length + " 条，PASS " + (rows.length - failed) + " 条，FAIL " + failed + " 条。" + NL;
  fs.writeFileSync(LOG_PATH, [header].concat(lines).join(NL) + NL + summary, "utf8");
  return failed;
}

const startedAt = new Date().toISOString();
try {
  await main();
} catch (err) {
  rows.push(["ENV", "执行中断", "-", String(err && err.message).slice(0, 120), "FAIL"]);
  process.stdout.write("[FAIL] 执行中断：" + String(err && err.message) + NL);
}
const failedCount = writeLog();
process.stdout.write(NL + "开始 " + startedAt + " 结束 " + new Date().toISOString() + NL);
process.stdout.write("日志 " + LOG_PATH + NL);
process.stdout.write("FAIL 条数 " + failedCount + NL);
process.exit(failedCount === 0 ? 0 : 1);
