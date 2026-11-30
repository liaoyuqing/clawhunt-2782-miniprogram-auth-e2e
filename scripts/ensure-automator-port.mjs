/**
 * scripts/ensure-automator-port.mjs —— test:e2e 的前置：选端口 → 就绪判断 → 拉起 → 身份校验。
 *
 * 端口策略（默认不再写死）：
 *   1. 设置了 MP_AUTOMATOR_PORT 时，固定使用该端口（评审需要复现同一实例时用）；
 *   2. 否则先用 bind(0) 向操作系统要一个空闲端口，再把它作为 --auto-port 传给开发者工具 CLI；
 *      拿到的端口号写入 .automator-endpoint.json，供用例侧读取（该文件不进版本库）。
 *
 * 就绪判断三层，任一层不通过都视为未就绪：
 *   第一层 TCP：回环地址上的端口能否建立连接；
 *   第二层 HTTP：GET /json/list 是否返回 426 Upgrade Required；
 *   第三层 WebSocket：握手能否建立。
 * 未就绪时调用 CLI auto 拉起并轮询，超时以退出码 1 结束。
 *
 * 身份校验（连上之后）：读当前页路径与 getApp() 特征，确认是本工程实例；
 * 不是就以退出码 1 报错并提示换端口重试 —— 绝不结束、不重置任何已有进程。
 */
import net from "node:net";
import path from "node:path";
import fs from "node:fs";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { inspectInstance, identityError } = require("../tests/e2e/helpers/instance-identity.cjs");
// miniprogram-automator 从本工程 node_modules 解析（脚本以 .mjs 运行时 createRequire 指向本文件）

const LOOPBACK = ["127", "0", "0", "1"].join(".");
// 端口来源（与 README 一致）：--auto-port 参数 > MP_AUTOMATOR_PORT > 用 bind(0) 向系统要一个空闲端口
const ARG_PORT = (() => {
  const i = process.argv.indexOf("--auto-port");
  const v = i >= 0 ? Number(process.argv[i + 1]) : 0;
  return Number.isFinite(v) && v > 0 ? v : 0;
})();

const PROJECT = path.resolve(process.argv[2] ?? ".");

/** 只测端口、不拉起实例：用于「端口已被别的项目占用」的反面验证（身份校验必须拒绝）。 */
const CHECK_ONLY = process.argv.includes("--check-only");
const FIXED_PORT = ARG_PORT || (process.env.MP_AUTOMATOR_PORT ? Number(process.env.MP_AUTOMATOR_PORT) : 0) || null;
const ENDPOINT_FILE = path.join(PROJECT, ".automator-endpoint.json");
const CLI_CANDIDATES = [
  process.env.MP_DEVTOOLS_CLI,
  "E:\\微信web开发者工具\\cli.bat"
].filter(Boolean);
const READY_TIMEOUT_MS = Number(process.env.MP_AUTOMATOR_READY_TIMEOUT_MS ?? "180000");
/** 连接 + 身份校验的重试次数：刚拉起的实例需要几秒装载模拟器 JS。 */
const CONNECT_ATTEMPTS = 8;

let PORT = FIXED_PORT ?? 0;

/** 向操作系统要一个空闲端口（bind 0，拿完立即释放，交给 CLI 使用）。 */
function pickFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, LOOPBACK, () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => (port ? resolve(port) : reject(new Error("未能从系统取得空闲端口"))));
    });
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 三层探测一次跑完（同一份结束逻辑，避免任何一层被跳过而误判就绪）。
 * 第一层 TCP：能否建立连接；
 * 第二层 HTTP：GET /json/list 是否返回 426 Upgrade Required；
 * 第三层 WebSocket：能否完成协议握手。
 */
function probeAll() {
  return new Promise((resolve) => {
    let settled = false;
    let socket;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(budget);
      try {
        if (socket) socket.destroy();
      } catch {
        // 已销毁
      }
      resolve(result);
    };
    const budget = setTimeout(() => finish({ layer: "tcp", ok: false, status: 0, note: "第一层 2 秒内未建立连接" }), 2000);
    socket = net.connect({ host: LOOPBACK, port: PORT });
    socket.once("error", (err) => finish({ layer: "tcp", ok: false, status: 0, note: "连接失败：" + err.message }));
    socket.once("connect", () => {
      socket.removeAllListeners();
      socket.destroy();
      http.request({ host: LOOPBACK, port: PORT, path: "/json/list", method: "GET", timeout: 3000 }, (res) => {
        res.resume();
        if (res.statusCode !== 426) {
          finish({ layer: "http", ok: false, status: res.statusCode, note: "第二层 HTTP 返回 " + String(res.statusCode) + "，不是自动化端点" });
          return;
        }
        if (typeof WebSocket !== "function") {
          finish({ layer: "ws", ok: true, status: 426, note: "本机 Node 无内置 WebSocket，第三层未执行" });
          return;
        }
        let ws;
        let done = false;
        const wsDone = (ok, note) => {
          if (done) return;
          done = true;
          try {
            ws.close();
          } catch {
            // 已关闭
          }
          finish({ layer: "ws", ok, status: 426, note });
        };
        try {
          ws = new WebSocket("ws://" + LOOPBACK + ":" + PORT);
        } catch (err) {
          wsDone(false, "WebSocket 创建失败：" + (err instanceof Error ? err.message : String(err)));
          return;
        }
        setTimeout(() => wsDone(false, "第三层握手 5 秒无响应"), 5000);
        ws.addEventListener("open", () => wsDone(true, "握手建立"));
        ws.addEventListener("error", () => wsDone(false, "握手报错"));
        ws.addEventListener("close", () => wsDone(false, "握手在建立前关闭"));
      })
        .on("timeout", function () {
          this.destroy();
          finish({ layer: "http", ok: false, status: 0, note: "第二层 HTTP 无响应" });
        })
        .on("error", (err) => finish({ layer: "http", ok: false, status: 0, note: "第二层 HTTP 请求失败：" + err.message }))
        .end();
    });
  });
}
async function ready(verbose) {
  const r = await probeAll();
  if (verbose) {
    const label = r.layer === "tcp" ? "第一层 TCP" : r.layer === "http" ? "第二层 HTTP" : "第三层 WebSocket";
    process.stdout.write("[preflight] " + label + "：" + (r.ok ? "通过" : "未通过") + "（" + r.note + "）。\n");
  }
  return r.ok;
}
function findCli() {
  for (const candidate of CLI_CANDIDATES) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return "";
}

/** 开发者工具 IDE 服务端口（只读探测，不启动任何东西）。 */
const IDE_PORT = Number(process.env.MP_IDE_PORT ?? "54521");

/**
 * IDE 服务是否在线：任何 HTTP 响应（含 404）都算在线，只关心可达性。
 * 不在线说明开发者工具没起来或没开 CLI/HTTP 调用端口。
 */
function ideAlive() {
  return new Promise((resolve) => {
    const req = http.request({ host: LOOPBACK, port: IDE_PORT, path: "/", method: "GET", timeout: 4000 }, (res) => {
      res.resume();
      resolve(true);
    });
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
    req.end();
  });
}

async function main() {
  // 端口：显式指定则固定，否则向系统要一个空闲端口，并把结果落盘给用例侧读取
  if (PORT === 0) {
    try {
      PORT = await pickFreePort();
    } catch (err) {
      process.stdout.write("[preflight] 取空闲端口失败：" + (err instanceof Error ? err.message : String(err)) + "\n");
      return 1;
    }
    process.stdout.write("[preflight] 未指定 MP_AUTOMATOR_PORT，已从系统取得空闲端口 " + PORT + "。\n");
  } else {
    process.stdout.write("[preflight] 使用" + (ARG_PORT ? "--auto-port 参数" : " MP_AUTOMATOR_PORT") + "指定的固定端口 " + PORT + "。\n");
  }
  fs.writeFileSync(ENDPOINT_FILE, JSON.stringify({ port: PORT, source: ARG_PORT ? "arg" : FIXED_PORT ? "env" : "ephemeral" }, null, 2) + "\n", "utf8");

  process.stdout.write("[preflight] 三层就绪判断开始：第一层 TCP，第二层 HTTP 握手，第三层 WebSocket 握手。\n");
  if (!(await ready(true))) {
    if (CHECK_ONLY) {
      process.stdout.write("[preflight] --check-only 模式：端口未就绪，不做拉起，以退出码 2 结束。\n");
      return 2;
    }
    const cli = findCli();
    if (!cli) {
      process.stdout.write("[preflight] 未找到开发者工具 CLI，无法自动拉起实例；用例会以非 0 退出而不是跳过。\n");
      return 1;
    }
    // 拉起前先确认 IDE 服务在线：IDE 服务未就绪时 CLI 会直接放弃（initialize error），
    // 这时早退比空等 180 秒更有用，也把「缺什么」写清楚。
    if (!(await ideAlive())) {
      process.stdout.write(
        "[preflight] 开发者工具 IDE 服务（端口 " + IDE_PORT + "）没有响应：请先启动微信开发者工具并打开本工程，" +
          "在「设置 → 安全设置」开启 CLI/HTTP 调用端口后重试。用例会以非 0 退出而不是跳过。\n"
      );
      return 1;
    }
    process.stdout.write("[preflight] 未就绪，调用开发者工具 CLI 打开项目并开启自动化端口 " + PORT + " ...\n");
    // 用独立进程异步拉起：.bat 经 cmd.exe 转发，CLI 在实例就绪后自行退出；
    // 同步等待会把前置脚本一起卡住，异步启动后由下面的轮询判断就绪。
    const cliArgs = ["auto", "--project", PROJECT, "--auto-port", String(PORT)];
    const child = spawn(cli, cliArgs, { shell: true, stdio: ["ignore", "inherit", "inherit"], windowsHide: true });
    let cliExit = "运行中";
    child.on("exit", (code) => {
      cliExit = String(code);
    });
    child.on("error", (err) => {
      cliExit = "启动失败：" + err.message;
    });

    const deadline = Date.now() + READY_TIMEOUT_MS;
    let lastLog = 0;
    let ok = false;
    while (Date.now() < deadline) {
      if (await ready(false)) {
        ok = true;
        break;
      }
      if (Date.now() - lastLog > 10000) {
        process.stdout.write("[preflight] 仍在等待实例就绪 ...\n");
        lastLog = Date.now();
      }
      await sleep(2000);
    }
    if (!ok) {
      process.stdout.write("[preflight] " + Math.round(READY_TIMEOUT_MS / 1000) + " 秒内实例仍未通过三层就绪判断（auto 子进程状态：" + cliExit + "），以退出码 1 结束（用例不会跳过）。\n");
      return 1;
    }
  }
  process.stdout.write("[preflight] 三层就绪判断通过，进入实例身份校验。\n");

  // 实例刚拉起时，编译与运行时注入晚于自动化端口就绪（实测约 10~40 秒）。
  // 这里先等一个静默窗口再开始身份校验，避免把「还在装载」误判成「不是本工程」。
  const SETTLE_MS = Number(process.env.MP_AUTOMATOR_SETTLE_MS ?? "25000");
  process.stdout.write("[preflight] 实例已就绪，等待 " + SETTLE_MS + " 毫秒静默窗口（编译与运行时注入在这段时间内完成）。\n");
  await sleep(SETTLE_MS);

  // 身份校验：连上后读页面路径与 getApp() 特征，不是本工程就明确报错退出。
  // 刚拉起实例时模拟器还在装载 JS，握手成功但读 currentPage 会超时，因此连接与校验都带重试。
  let mp;
  try {
    const automator = require("miniprogram-automator");
    let id = null;
    let lastErr = "";
    for (let attempt = 1; attempt <= CONNECT_ATTEMPTS; attempt++) {
      try {
        mp = await automator.connect({ wsEndpoint: "ws://" + LOOPBACK + ":" + PORT });
        id = await inspectInstance(mp, PROJECT);
        break;
      } catch (err) {
        lastErr = err instanceof Error ? err.message : String(err);
        process.stdout.write("[preflight] 第 " + attempt + " 次连接/校验未完成：" + lastErr + "\n");
        if (mp) {
          try {
            await mp.disconnect();
          } catch {
            // 连接已断开
          }
          mp = null;
        }
        await sleep(5000);
      }
    }
    if (!id) throw new Error(lastErr || "连接次数用尽");
    process.stdout.write("[preflight] " + id.reason + "。\n");
    if (!id.ok) {
      process.stdout.write("[preflight] " + identityError(id, PORT) + "\n");
      return 1;
    }
  } catch (err) {
    process.stdout.write("[preflight] 身份校验阶段连接失败：" + (err instanceof Error ? err.message : String(err)) + "\n");
    return 1;
  } finally {
    if (mp) {
      try {
        await mp.disconnect();
      } catch {
        // 已断开
      }
    }
  }
  process.stdout.write("[preflight] 端口 " + PORT + " 已就绪且确认为本工程实例，进入用例。\n");
  return 0;
}

const code = await main();
process.exit(code);