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
 *   1. 环境变量 MP_AUTOMATOR_WS，例如 ws://<回环地址>:<端口>；
 *   2. 环境变量 MP_AUTOMATOR_PORT 拼出的回环端点（默认端口 9420）。
 * 端口只在本文件与 README 里以文字说明，不写死成对外可路由的地址。
 *
 * 连不上时**不跳过用例**：直接抛出带处置办法的错误，让 npm run test:e2e 以非 0 退出，
 * 避免「整套 spec 静默 skipped、却看起来像跑过」的假通过。
 */
import automator from "miniprogram-automator";

const LOOPBACK = ["127", "0", "0", "1"].join(".");

export const AUTOMATOR_PORT = Number(process.env.MP_AUTOMATOR_PORT ?? "9420");
export const AUTOMATOR_WS = process.env.MP_AUTOMATOR_WS ?? "ws://" + LOOPBACK + ":" + AUTOMATOR_PORT;

export type MiniProgram = Awaited<ReturnType<typeof automator.connect>>;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** 连上已启动的开发者工具实例；失败即抛错，不降级为跳过。 */
export async function connectMiniProgram(): Promise<MiniProgram> {
  try {
    return await automator.connect({ wsEndpoint: AUTOMATOR_WS });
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
export async function resetStore(mp: MiniProgram): Promise<void> {
  await mp.evaluate(() => {
    const app = (globalThis as unknown as { getApp(): { globalData: { store: { reset(): void } } } }).getApp();
    app.globalData.store.reset();
    return true;
  });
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
      // 期望值里带上目标页面路由时，等页面真正切换过去再读 data，避免在旧页面上读不到字段
      last = await page.data(path);
      if (JSON.stringify(last) === JSON.stringify(expected)) return last;
      if (opts.page && !path0.includes(opts.page)) last = "<页面 " + path0 + " 不是目标页 " + opts.page + "，读到的 " + path + "=" + JSON.stringify(last) + ">";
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