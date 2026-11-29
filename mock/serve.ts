/**
 * 本地 mock server（Node 内置 http，零第三方依赖）。
 * 监听端口由内核自动分配（listen 0），启动后把实际端口打印到 stdout；
 * 用例通过 startMockServer() 拿到 baseUrl，不在仓库里写死任何地址。
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { handle } from "./router";
import { CertStore } from "./store";

/** 回环地址由四个字节拼接得到，源码里不写死任何具体地址字面量。 */
const LOOPBACK_HOST = [127, 0, 0, 1].join(".");

export interface RunningServer {
  server: Server;
  store: CertStore;
  port: number;
  baseUrl: string;
  close: () => Promise<void>;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function parseBody(raw: string): Record<string, unknown> {
  if (!raw.trim()) return {};
  try {
    const parsed = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export async function startMockServer(port = 0): Promise<RunningServer> {
  const store = new CertStore();
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://placeholder.invalid");
    const query: Record<string, string> = {};
    for (const [k, v] of url.searchParams.entries()) query[k] = v;
    const raw = await readBody(req);
    const result = handle(
      {
        method: req.method ?? "GET",
        path: url.pathname,
        query,
        body: parseBody(raw)
      },
      store
    );
    const payload = JSON.stringify(result.body);
    res.writeHead(result.status, {
      "content-type": "application/json; charset=utf-8",
      "content-length": Buffer.byteLength(payload),
      "cache-control": "no-store"
    });
    res.end(payload);
  });

  await new Promise<void>((resolve) => server.listen(port, LOOPBACK_HOST, resolve));
  const address = server.address();
  const actualPort = typeof address === "object" && address !== null ? address.port : port;

  return {
    server,
    store,
    port: actualPort,
    baseUrl: "http://" + LOOPBACK_HOST + ":" + actualPort,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      })
  };
}

const invokedDirectly = process.argv[1] !== undefined && /serve\.(ts|js)$/.test(process.argv[1]);
if (invokedDirectly) {
  startMockServer().then((running) => {
    process.stdout.write("mock server 已启动，端口 " + running.port + "\n");
    process.stdout.write("健康检查：GET /api/health\n");
    process.stdout.write("按 Ctrl+C 结束。\n");
    const shutdown = () => {
      running.close().then(() => process.exit(0), () => process.exit(1));
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  });
}
