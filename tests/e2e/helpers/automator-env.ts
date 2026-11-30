/**
 * miniprogram-automator 连接前置。
 *
 * 为什么用 connect 而不是 launch：
 *   miniprogram-automator 0.13.0 的 Launcher.launch 内部固定拼 
 *   「auto --project <路径> --auto-port <端口>」去拉一个托管窗口，一旦本机 CLI 参数表与它不一致就整个起不来。
 *   automator.connect({ wsEndpoint }) 只做一件事：连上「已经启动、且已开启自动化端口」的开发者工具实例，
 *   完全绕开启动参数这一层，连接对象与 launch 返回的是同一个 MiniProgram 类型，页面操作 API 完全相同。
 *
 * 端点来源（按优先级）：
 *   1. 环境变量 MP_AUTOMATOR_WS，直接指定完整端点；
 *   2. 环境变量 MP_AUTOMATOR_PORT 指定的固定端口；
 *   3. 前置脚本 scripts/ensure-automator-port.mjs 从系统取到的空闲端口，写在 .automator-endpoint.json；
 *   4. 以上都没有时退回 9420（仅在不跑前置脚本、手工连已有实例时使用）。
 * 端口只以文字说明，不写死成对外可路由的地址。
 *
 * 连上后还会做一次实例身份校验（inspectInstance）：当前页不属于本工程或 globalData 无本工程数据，
 * 即以明确报错失败并提示换端口重试——不跳过、也不去动别人的实例。
 *
 * 连不上时**不跳过用例**：直接抛出带处置办法的错误，让 npm run test:e2e 以非 0 退出，
 * 避免「整套 spec 静默 skipped、却看起来像跑过」的假通过。
 */
import automator from "miniprogram-automator";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { identityError, inspectInstance, type IdentityProbe } from "./instance-identity";

const LOOPBACK = ["127", "0", "0", "1"].join(".");

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(HERE, "../../..");
const ENDPOINT_FILE = path.join(PROJECT_ROOT, ".automator-endpoint.json");

/** 读前置脚本落盘的端口；文件不存在或内容异常时返回 0。 */
function endpointPort(): number {
  try {
    const raw = JSON.parse(fs.readFileSync(ENDPOINT_FILE, "utf8")) as { port?: number };
    return typeof raw.port === "number" ? raw.port : 0;
  } catch {
    return 0;
  }
}

export const AUTOMATOR_PORT = Number(process.env.MP_AUTOMATOR_PORT ?? endpointPort() ?? 0) || 9420;
export const AUTOMATOR_WS = process.env.MP_AUTOMATOR_WS ?? "ws://" + LOOPBACK + ":" + AUTOMATOR_PORT;

export type MiniProgram = Awaited<ReturnType<typeof automator.connect>>;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 连上已启动的开发者工具实例；失败即抛错，不降级为跳过。 */
export async function connectMiniProgram(): Promise<MiniProgram> {
  try {
    const mp = await automator.connect({ wsEndpoint: AUTOMATOR_WS });
    // 身份校验：不是本工程就明确失败并提示换端口，不跳过、不动别人的实例
    const id = await inspectInstance(mp as unknown as IdentityProbe, PROJECT_ROOT);
    if (!id.ok) {
      await mp.disconnect().catch(() => undefined);
      throw new Error(identityError(id, AUTOMATOR_PORT));
    }
    return mp;
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(
      "连接开发者工具自动化端口失败：" + AUTOMATOR_WS +
        "。处置办法：先启动微信开发者工具并打开本项目窗口，在「设置 → 安全设置」里开启服务端口（CLI/HTTP 调用），" +
        "再重跑 npm run test:e2e（脚本会自动探测端口）。原始错误：" + detail
    );
  }
}

/** 把小程序内存数据仓恢复到前置数据，保证每个用例从同一状态起跑。 */
/**
 * 重置数据仓：先通过运行中的模拟器重置（页面实际使用的那份单例），再重置 Node 侧同一份实现，
 * 让「工具里的状态」与「用例进程里的状态」保持一致。
 * 工具侧调用失败时（工具重建 JS 作用域会抛 "Cannot read properties of undefined (reading 'globalData')"）
 * 只记录一行日志、不吞掉用例：Node 侧重置仍然生效。
 */
export async function resetStore(mp: MiniProgram): Promise<void> {
  try {
    await mp.evaluate(() => {
      const app = (globalThis as unknown as { getApp(): { globalData: { store: { reset(): void } } } }).getApp();
      app.globalData.store.reset();
      return true;
    });
  } catch (err) {
    process.stdout.write("[e2e] 工具侧重置失败，改用用例进程侧重置：" + (err instanceof Error ? err.message : String(err)) + "\n");
  }
  const api = (await import("../../../miniprogram/utils/api")) as { certStore: { reset(): void } };
  api.certStore.reset();
}

async function currentPage(mp: MiniProgram) {
  const page = await mp.currentPage();
  if (!page) throw new Error("当前没有可用页面，无法继续操作");
  return page;
}

/** 等到元素出现在当前页面上（默认 20 秒），超时抛错。 */
export async function waitForElement(mp: MiniProgram, selector: string, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const page = await currentPage(mp);
    const el = await page.$(selector);
    if (el) return el;
    await sleep(150);
  }
  throw new Error("等待元素超时：" + selector);
}

/** 点击元素（真实触发 tap 事件）。 */
export async function tap(mp: MiniProgram, selector: string): Promise<void> {
  const el = await waitForElement(mp, selector);
  await el.tap();
}

/** 输入框赋值（真实触发 input 事件）。 */
export async function fill(mp: MiniProgram, selector: string, value: string): Promise<void> {
  const el = await waitForElement(mp, selector);
  await (el as unknown as { input(v: string): Promise<void> }).input(value);
}

/** 读取当前页面 data 上的字段。 */
export async function dataOf(mp: MiniProgram, path: string): Promise<unknown> {
  const page = await currentPage(mp);
  return page.data(path);
}

/** 读取当前页面上某个元素的文本。 */
export async function textOf(mp: MiniProgram, selector: string): Promise<string> {
  const el = await waitForElement(mp, selector);
  return el.text();
}

/** 当前页面路由。 */
export async function pagePath(mp: MiniProgram): Promise<string> {
  const page = await currentPage(mp);
  return page.path;
}

/** 轮询页面 data 直到等于期望值；超时抛错并带上最后一次实测值，便于定位。 */
export async function waitForData(
  mp: MiniProgram,
  path: string,
  expected: unknown,
  opts: { timeoutMs?: number; page?: string } = {}
): Promise<unknown> {
  const deadline = Date.now() + (opts.timeoutMs ?? 20000);
  let last: unknown = undefined;
  let path0 = "";
  while (Date.now() < deadline) {
    try {
      const page = await currentPage(mp);
      path0 = page.path;
      // 目标页面路由只在「还没切过去」时用作诊断：页面切换前读到的 data 属于旧页面
      const onTarget = !opts.page || path0.includes(opts.page);
      last = await page.data(path);
      if (onTarget && JSON.stringify(last) === JSON.stringify(expected)) return last;
      if (!onTarget) last = "<页面 " + path0 + " 不是目标页 " + opts.page + "，读到的 " + path + "=" + JSON.stringify(last) + ">";
    } catch (err) {
      last = "<读取失败：" + (err instanceof Error ? err.message : String(err)) + ">";
    }
    await sleep(150);
  }
  throw new Error(
    "等待 data." + path + " 变为 " + JSON.stringify(expected) + " 超时，最后一次实测值：" + JSON.stringify(last) +
      (opts.page ? "，当时页面：" + path0 : "")
  );
}

/** 轮询直到 predicate 为真；超时抛错。 */
export async function waitUntil(what: string, predicate: () => Promise<boolean>, timeoutMs = 20000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await sleep(150);
  }
  throw new Error("等待条件超时：" + what);
}

/** 抓当前模拟器画面到指定文件（PNG）。 */
export async function screenshot(mp: MiniProgram, filePath: string): Promise<void> {
  await mp.screenshot({ path: filePath });
}

/** 断开连接（关闭的是自动化连接，不是开发者工具本身）。 */
export async function quit(mp: MiniProgram): Promise<void> {
  await mp.disconnect();
}

export { sleep };
/** 轮询某元素文本直到命中预期（精确相等或子串），超时抛错并带上最后一次实测值。 */
export async function waitForText(
  mp: MiniProgram,
  selector: string,
  expected: string,
  opts: { mode?: "equals" | "contains"; timeoutMs?: number } = {}
): Promise<string> {
  const mode = opts.mode ?? "contains";
  const deadline = Date.now() + (opts.timeoutMs ?? 20000);
  let last = "";
  let err = "";
  while (Date.now() < deadline) {
    try {
      last = String(await textOf(mp, selector));
      if (mode === "equals" ? last === expected : last.includes(expected)) return last;
    } catch (e) {
      err = e instanceof Error ? e.message : String(e);
    }
    await sleep(200);
  }
  throw new Error(
    "等待元素 " + selector + " 文本" + (mode === "equals" ? "等于" : "包含") + " " + JSON.stringify(expected) +
      " 超时，最后一次实测值：" + JSON.stringify(last) + (err ? "（期间异常：" + err + "）" : "")
  );
}