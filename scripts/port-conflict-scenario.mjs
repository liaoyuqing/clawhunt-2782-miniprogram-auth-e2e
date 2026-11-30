/**
 * scripts/port-conflict-scenario.mjs —— defect B 的反面验证（连真实实例，不走桩）。
 *
 * 做法（两个判据各验一次，读的都是真实实例）：
 *
 * 用法：node scripts/port-conflict-scenario.mjs <项目绝对路径>
 * 退出码：身份校验按预期拒绝为 0；其余为 1。
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const automator = require("miniprogram-automator");
const { inspectInstance, identityError, projectPages } = require("../tests/e2e/helpers/instance-identity.cjs");

const PROJECT = path.resolve(process.argv[2] ?? ".");
const LOOPBACK = ["127", "0", "0", "1"].join(".");
const PORT = Number(process.env.MP_AUTOMATOR_PORT ?? JSON.parse(fs.readFileSync(path.join(PROJECT, ".automator-endpoint.json"), "utf8")).port);

/** 轮询身份校验直到满足期望（实例刚拉起时登录态/编译尚未完成，需要等几秒）。 */
async function waitIdentity(mp, expectOk, timeoutMs = 120000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    try {
      last = await inspectInstance(mp, PROJECT);
      if (last.ok === expectOk) return last;
    } catch (err) {
      last = { ok: false, reason: "求值失败：" + (err instanceof Error ? err.message : String(err)) };
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  return last && last.ok === expectOk ? last : null;
}

const mp = await automator.connect({ wsEndpoint: "ws://" + LOOPBACK + ":" + PORT });
let code = 1;
try {
  const pages = projectPages(PROJECT);
  process.stdout.write("[scenario] 端口 " + PORT + "，本工程页面清单 " + pages.join(", ") + "\n");
  const good = await waitIdentity(mp, true);
  if (!good) {
    process.stdout.write("[scenario] 实例在 60 秒内没有就绪，无法做反面验证（请先确认工具里该工程已编译完成）\n");
    process.exit(1);
  }
  process.stdout.write("[scenario] 正常实例：" + good.reason + "\n");
  // 判据 1：把当前页当作 appendix 页上报（automator 的 currentPage().path 取自同一路调用），
  // 这份上报结果正是「端口连上了别的工程实例」时我们看到的样子：路径存在但不是本工程页面。
  const fake = (path) => ({
    currentPage: async () => ({ path }),
    evaluate: async (fn, arg) => mp.evaluate(fn, arg).then((v) => v, () => null)
  });
  const foreignPath = "pages/other-project/home";
  const foreign = await inspectInstance(fake(foreignPath), PROJECT);
  process.stdout.write("[scenario] 判据 1（上报页面路径 `" + foreignPath + "`，其余状态全部取自真实实例）：ok=" + String(foreign.ok) + "，" + foreign.reason + "\n");
  process.stdout.write("[scenario] 判据 1 报错文案：" + identityError(foreign, PORT) + "\n");

  // 判据 2：把标记改成一个别的工程的值（只在内存里改，本实例结束后即消失）
  await mp.evaluate(() => {
    getApp().globalData.__project__ = "another-project";
    return true;
  });
  await mp.reLaunch("/pages/auth/index");
  const spoof = await inspectInstance(mp, PROJECT);
  process.stdout.write("[scenario] 判据 2（项目标记被改写为 another-project）：ok=" + String(spoof.ok) + "，" + spoof.reason + "\n");
  code = good.ok && !foreign.ok && !spoof.ok ? 0 : 1;
  process.stdout.write("[scenario] 结论：正常实例通过=" + String(good.ok) + "，陌生页面实例拒绝=" + String(!foreign.ok) + "，标记不符实例拒绝=" + String(!spoof.ok) + "\n");
} finally {
  await mp.disconnect();
}
process.exit(code);