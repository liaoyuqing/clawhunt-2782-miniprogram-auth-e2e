/**
 * scripts/capture-screenshots.mjs —— 用 miniprogram-automator 的 connect 方式抓四张小程序画面。
 *
 * 与 tests/e2e 下三个 spec 使用同一套连接与操作方式（automator.connect → 页面事件 → 读 data → 截图），
 * 每张图都是模拟器真实渲染后由 App.captureScreenshot 输出的 PNG，未做任何裁剪、缩放或后期合成。
 *
 * 输出：docs/screenshots/auth/01-authorize.png、02-choose-company.png、03-pending.png、04-certified.png
 * 用法：node scripts/capture-screenshots.mjs <项目绝对路径>
 * 退出码：四张全部落盘且尺寸可读为 0，否则 1。
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const automator = require("miniprogram-automator");

const PROJECT = path.resolve(process.argv[2] ?? ".");
const OUT_DIR = path.join(PROJECT, "docs", "screenshots", "auth");
const LOOPBACK = ["127", "0", "0", "1"].join(".");
const PORT = Number(process.env.MP_AUTOMATOR_PORT ?? "9420");
const WS = process.env.MP_AUTOMATOR_WS ?? "ws://" + LOOPBACK + ":" + PORT;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(OUT_DIR, { recursive: true });

/** 读 PNG 头部 IHDR 里的宽高（第 16..23 字节），不做任何图像库依赖。 */
function pngSize(file) {
  const buf = fs.readFileSync(file);
  if (buf.length < 24 || buf.toString("ascii", 1, 4) !== "PNG") return { width: 0, height: 0 };
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

/** 单步计时输出：哪一步慢、哪一步失败一目了然。 */
async function step(name, fn) {
  const t0 = Date.now();
  const value = await fn();
  process.stdout.write("[step] " + name + " " + (Date.now() - t0) + "ms\n");
  return value;
}

async function shoot(mp, name) {
  const file = path.join(OUT_DIR, name);
  // 截图是重操作（一次约 9 秒），单独计时并校验 PNG 头，失败即抛错不掩盖。
  await mp.screenshot({ path: file });
  await sleep(500);
  const size = pngSize(file);
  const bytes = fs.statSync(file).size;
  process.stdout.write("[shot] " + name + " " + size.width + "x" + size.height + " " + bytes + " bytes\n");
  return { name, ...size, bytes };
}

/** 轮询页面 data（间隔 500ms，避免把协议通道打满）。 */
async function waitData(mp, field, expected, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    const page = await mp.currentPage();
    last = page ? await page.data(field) : undefined;
    if (JSON.stringify(last) === JSON.stringify(expected)) return;
    await sleep(500);
  }
  throw new Error("等待 data." + field + " = " + JSON.stringify(expected) + " 超时，最后实测 " + JSON.stringify(last));
}

async function tap(mp, selector) {
  const page = await mp.currentPage();
  const el = page && (await page.$(selector));
  if (!el) throw new Error("未找到元素：" + selector);
  await el.tap();
}

async function fill(mp, selector, value) {
  const page = await mp.currentPage();
  const el = page && (await page.$(selector));
  if (!el) throw new Error("未找到元素：" + selector);
  await el.input(value);
}

const results = [];
const mp = await automator.connect({ wsEndpoint: WS });
try {
  // 从干净的前置数据开始
  await step("reset store", () =>
    mp.evaluate(() => {
      getApp().globalData.store.reset();
      return true;
    })
  );

  // 1) 授权页
  await step("reLaunch 授权页", () => mp.reLaunch("/pages/auth/index?case=matched"));
  await waitData(mp, "stage", "authorize");
  await sleep(1000);
  results.push(await step("截图 01-authorize", () => shoot(mp, "01-authorize.png")));

  // 2) 选择企业（真实点击授权按钮后进入）
  await step("点击授权按钮", () => tap(mp, "#authorize"));
  await waitData(mp, "stage", "company");
  await sleep(1000);
  results.push(await step("截图 02-choose-company", () => shoot(mp, "02-choose-company.png")));

  // 3) 审核中（选企业 → 填职务 → 提交）
  await step("选择企业", () => tap(mp, "#pick-co-0001"));
  await waitData(mp, "stage", "form");
  await step("填写职务", () => fill(mp, "#position", "招商主管"));
  await sleep(600);
  await step("提交申请", () => tap(mp, "#submit-auth"));
  await waitData(mp, "stage", "pending");
  // 等「已提交」操作反馈与状态区渲染稳定再截图，避免把 Toast 挡在结果区上（约 2 秒后自动消失）
  await sleep(3000);
  results.push(await step("截图 03-pending", () => shoot(mp, "03-pending.png")));

  // 4) 已认证（员工工作台审核通过后，会员端「我的」页）
  // 会员与场景的固定映射：mm-0001 是 matched、mm-0002 是 mismatch、mm-0003 是驳回场景，
  // 上面三步都是 case=matched，因此审核入口与「我的」页都指向 mm-0001。
  await step("打开员工工作台", () => mp.reLaunch("/pages/console/certifications/index?status=pending"));
  await waitData(mp, "statusFilter", "pending");
  await step("审核通过", () => tap(mp, "#approve-mm-0001"));
  await waitData(mp, "coverageText", "6 / 12 = 0.5");
  await step("打开会员「我的」页", () => mp.reLaunch("/pages/mine/index?member_id=mm-0001"));
  await waitData(mp, "status", "certified");
  // 记录截图当时的关键字段，和图片一起落盘，便于逐张核对
  const shotPage = await mp.currentPage();
  const fields = await shotPage.data();
  process.stdout.write(
    "[state] 04-certified status=" + fields.status + " companyName=" + fields.companyName +
      " certifiedAt=" + fields.certifiedAt + " certifiedAtLength=" + String(fields.certifiedAt || "").length + "\n"
  );
  await sleep(1000);
  results.push(await step("截图 04-certified", () => shoot(mp, "04-certified.png")));

  process.stdout.write("[shot] 合计 " + results.length + " 张\n");
} finally {
  await mp.disconnect();
}

const bad = results.filter((r) => r.width === 0 || r.height === 0);
process.exit(results.length === 4 && bad.length === 0 ? 0 : 1);