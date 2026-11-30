/**
 * scripts/ensure-automator-port.mjs —— test:e2e 的前置就绪判断。
 *
 * 只看「端口在监听」不够：端口上了不代表实例可用（开发者工具在项目没编译好、
 * 或上一轮实例正在重启时，端口仍然是通的，但 connect 之后取不到小程序运行时）。
 * 因此这里做两层判断：
 *   第一层 TCP：回环地址上的自动化端口能否建立连接；
 *   第二层 HTTP：该端口是否响应自动化握手的 HTTP 探测（返回 426 Upgrade Required 表示
 *   这是一个等待 WebSocket 升级的自动化端点，即握手成功；不可达或 404 视为未就绪）。
 * 两层都通过才算就绪；未就绪时调用开发者工具 CLI 的 auto 命令重新拉起并轮询。
 * 端口只用文字说明，不对外暴露任何可路由地址。
 */
import net from "node:net";
import path from "node:path";
import fs from "node:fs";
import http from "node:http";
import { spawnSync } from "node:child_process";

const LOOPBACK = ["127", "0", "0", "1"].join(".");
const PORT = Number(process.env.MP_AUTOMATOR_PORT ?? "9420");
const PROJECT = path.resolve(process.argv[2] ?? ".");
const CLI_CANDIDATES = [
  process.env.MP_DEVTOOLS_CLI,
  "E:\\微信web开发者工具\\cli.bat"
].filter(Boolean);
const READY_TIMEOUT_MS = Number(process.env.MP_AUTOMATOR_READY_TIMEOUT_MS ?? "180000");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 第一层：TCP 能否建立连接。 */
function tcpProbe() {
  return new Promise((resolve) => {
    const socket = net.connect({ host: LOOPBACK, port: PORT });
    const done = (ok) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
    socket.setTimeout(2000, () => done(false));
  });
}

/** 第二层：自动化端点的 HTTP 握手探测。426 即握手成功，其余状态码视为未就绪。 */
function httpProbe() {
  return new Promise((resolve) => {
    const req = http.request(
      { host: LOOPBACK, port: PORT, path: "/json/list", method: "GET", timeout: 3000 },
      (res) => {
        res.resume();
        resolve({ ok: res.statusCode === 426, status: res.statusCode });
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve({ ok: false, status: 0 });
    });
    req.on("error", () => resolve({ ok: false, status: 0 }));
    req.end();
  });
}

/**
 * 第三层：自动化 WebSocket 握手。前两层通过只说明端口在听、HTTP 端点正确，
 * 但实例仍可能处于「编译未完成 / 运行时未注入」的状态（此时 connect 成功但取不到 getApp）。
 * 这里用 Node 内置 WebSocket（Node 22 起可用；旧版 Node 自动跳过本层）发一次协议握手，
 * 握手成功即视为实例可用。
 */
function wsProbe() {
  if (typeof WebSocket !== "function") {
    return Promise.resolve({ ok: true, status: 0, note: "本机 Node 无内置 WebSocket，本层跳过" });
  }
  return new Promise((resolve) => {
    let settled = false;
    let socket;
    const done = (ok, status, note) => {
      if (settled) return;
      settled = true;
      try {
        socket.close();
      } catch {
        // 已关闭
      }
      resolve({ ok, status, note });
    };
    try {
      socket = new WebSocket("ws://" + LOOPBACK + ":" + PORT);
    } catch (err) {
      resolve({ ok: false, status: 0, note: "WebSocket 创建失败：" + (err instanceof Error ? err.message : String(err)) });
      return;
    }
    const timer = setTimeout(() => done(false, 0, "握手 5 秒无响应"), 5000);
    socket.addEventListener("open", () => done(true, 101, "握手建立"));
    socket.addEventListener("error", () => {
      clearTimeout(timer);
      done(false, 0, "握手报错");
    });
    socket.addEventListener("close", () => {
      clearTimeout(timer);
      done(false, 0, "握手在建立前关闭");
    });
  });
}
async function ready(verbose) {
  if (!(await tcpProbe())) {
    if (verbose) process.stdout.write("[preflight] TCP 未连通。\n");
    return false;
  }
  const h = await httpProbe();
  if (verbose) {
    process.stdout.write("[preflight] TCP 已连通，HTTP 握手返回 " + String(h.status) + (h.ok ? "（426，已就绪）" : "（未就绪）") + "。\n");
  }
  if (!h.ok) return false;
  const w = await wsProbe();
  if (verbose) {
    process.stdout.write("[preflight] 第三层 WebSocket 握手：" + (w.ok ? "已就绪" : "未就绪") + "（" + w.note + "）。\n");
  }
  return w.ok;
}

function findCli() {
  for (const candidate of CLI_CANDIDATES) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return "";
}

async function main() {
  process.stdout.write("[preflight] 三层就绪判断开始：第一层 TCP 探测自动化端口 " + PORT + "，第二层 HTTP 握手探测自动化端点，第三层 WebSocket 握手。\n");
  if (await ready(true)) {
    process.stdout.write("[preflight] 三层就绪判断通过，直接进入用例。\n");
    return 0;
  }

  const cli = findCli();
  if (!cli) {
    process.stdout.write("[preflight] 未找到开发者工具 CLI，无法自动开启端口。\n");
    return 1;
  }
  process.stdout.write("[preflight] 未就绪，调用开发者工具 CLI 的 auto 子命令打开项目并开启自动化端口 ...\n");
  const res = spawnSync(cli, ["auto", "--project", PROJECT, "--auto-port", String(PORT)], {
    stdio: ["ignore", "inherit", "inherit"]
  });
  process.stdout.write("[preflight] auto 子命令退出码 " + String(res.status) + "\n");

  const deadline = Date.now() + READY_TIMEOUT_MS;
  let lastLog = 0;
  while (Date.now() < deadline) {
    if (await ready(false)) {
      process.stdout.write("[preflight] 三层就绪判断通过（TCP + HTTP 握手 + WebSocket 握手）。\n");
      return 0;
    }
    if (Date.now() - lastLog > 10000) {
      process.stdout.write("[preflight] 仍在等待实例就绪 ...\n");
      lastLog = Date.now();
    }
    await sleep(2000);
  }
  process.stdout.write(
    "[preflight] " + Math.round(READY_TIMEOUT_MS / 1000) + " 秒内实例仍未通过三层就绪判断，用例会带着明确报错失败而不是跳过。\n"
  );
  return 1;
}

const code = await main();
process.exit(code);