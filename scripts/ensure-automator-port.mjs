/**
 * scripts/ensure-automator-port.mjs —— test:e2e 的前置探测。
 *
 * 目的：让 npm run test:e2e 在「开发者工具已启动但自动化端口还没开」时能自己把端口拉起来，
 * 从而避免 spec 因为连不上而整体失败或（更糟的）被跳过。
 *
 * 做的事只有两件：
 *   1. 用 TCP 探测回环地址上的自动化端口（默认 9420，可用 MP_AUTOMATOR_PORT 覆盖）；
 *   2. 端口未监听时，调用本机开发者工具的 cli auto 打开项目窗口并开启自动化端口，然后轮询等待。
 * 端口只用文字说明，不对外暴露任何可路由地址。
 */
import net from "node:net";
import path from "node:path";
import fs from "node:fs";
import { spawnSync } from "node:child_process";

const LOOPBACK = ["127", "0", "0", "1"].join(".");
const PORT = Number(process.env.MP_AUTOMATOR_PORT ?? "9420");
const PROJECT = path.resolve(process.argv[2] ?? ".");
const CLI_CANDIDATES = [
  process.env.MP_DEVTOOLS_CLI,
  "E:\\微信web开发者工具\\cli.bat"
].filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function probe() {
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

function findCli() {
  for (const candidate of CLI_CANDIDATES) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return "";
}

async function main() {
  process.stdout.write("[preflight] 探测开发者工具自动化端口 " + PORT + " ...\n");
  if (await probe()) {
    process.stdout.write("[preflight] 端口已在监听，直接进入用例。\n");
    return 0;
  }

  const cli = findCli();
  if (!cli) {
    process.stdout.write("[preflight] 未找到开发者工具 CLI，无法自动开启端口。\n");
    return 1;
  }
  process.stdout.write("[preflight] 端口未监听，调用 cli auto 打开项目窗口并开启自动化端口 ...\n");
  const res = spawnSync(cli, ["auto", "--project", PROJECT, "--auto-port", String(PORT)], {
    stdio: ["ignore", "inherit", "inherit"]
  });
  process.stdout.write("[preflight] cli auto 退出码 " + String(res.status) + "\n");

  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    if (await probe()) {
      process.stdout.write("[preflight] 端口已就绪。\n");
      return 0;
    }
    await sleep(2000);
  }
  process.stdout.write("[preflight] 180 秒内端口仍未就绪，用例会带着明确报错失败而不是跳过。\n");
  return 1;
}

const code = await main();
process.exit(code);
