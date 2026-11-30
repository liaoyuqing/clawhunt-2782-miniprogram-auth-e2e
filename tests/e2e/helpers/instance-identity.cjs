/**
 * 自动化实例身份校验（供 scripts/ensure-automator-port.mjs 与 tests/e2e/helpers 共用）。
 *
 * 为什么需要：端口通、HTTP 回 426、WebSocket 能握手，只说明那是一个自动化端点，
 * 不说明它是**本工程的**实例。本机同时跑多个项目时，旧项目的实例会占着同一个端口，
 * 连上去读到的页面与会话数据都属于别的工程。
 *
 * 校验（只读，不修改任何东西）：当前页路径属于本工程 app.json 的页面清单，
 * 且 getApp().globalData 里存在本工程注入的 store；两者缺一即判非本工程。
 * 失败时抛出带处置提示的错误：换端口重试，**绝不结束、不重置别人的实例**。
 */
const fs = require("node:fs");
const path = require("node:path");

/**
 * 本工程运行时标记：app.ts 在 launch 时把它挂到 getApp().globalData 上（值取自 miniprogram/shared/project-id.ts）。
 * 只有本工程编译出来的实例才有这个标记，这是区分「本工程实例」与「别的项目实例」最硬的判据。
 */
function projectMarker(projectRoot) {
  const manifestPath = path.join(projectRoot, "miniprogram", "shared", "MANIFEST.json");
  const raw = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const id = raw && typeof raw.projectId === "string" ? raw.projectId : "";
  if (!id) throw new Error("MANIFEST.json 里没有 projectId，无法做实例身份校验：" + manifestPath);
  return { key: "__project__", value: id };
}

/** 从 app.json 读本工程页面清单，避免维护会漂移的副本。 */
function projectPages(projectRoot) {
  const appJson = path.join(projectRoot, "miniprogram", "app.json");
  const raw = JSON.parse(fs.readFileSync(appJson, "utf8"));
  const pages = Array.isArray(raw.pages) ? raw.pages : [];
  if (pages.length === 0) throw new Error("app.json 里没有页面清单，无法做实例身份校验：" + appJson);
  return pages.map((p) => "/" + String(p).replace(/^\//, ""));
}

/**
 * 读取实例身份。mp 只需提供 currentPage() 与 evaluate()（automator 的 MiniProgram 就是）。
 * 不抛异常，返回结构化结论，由调用方决定如何报错与退出。
 */
async function inspectInstance(mp, projectRoot) {
  const pages = projectPages(projectRoot);
  const marker = projectMarker(projectRoot);
  const page = await mp.currentPage();
  const currentPath = page && page.path ? page.path : "";

  // 一次求值取三样东西：getApp 是否存在、globalData 的键、本工程标记的值
  let probe = { hasApp: false, globalKeys: [], markerValue: null, error: null };
  try {
    const raw = await mp.evaluate((key) => {
      const app = typeof getApp === "function" ? getApp() : null;
      return {
        hasApp: !!app,
        globalKeys: app && app.globalData ? Object.keys(app.globalData) : [],
        // 标记挂在 getApp().globalData 上（Automator 的 evaluate 不会把 getApp() 的自定义属性回传）
        markerValue: app && app.globalData && app.globalData[key] !== undefined ? app.globalData[key] : null
      };
    }, marker.key);
    probe = { hasApp: !!(raw && raw.hasApp), globalKeys: Array.isArray(raw && raw.globalKeys) ? raw.globalKeys : [], markerValue: raw ? raw.markerValue : null, error: null };
  } catch (err) {
    probe.error = err instanceof Error ? err.message : String(err);
  }

  // automator 的 currentPage().path 不带前导斜杠，app.json 的页面清单带，比较前统一去掉
  const normalize = (p) => String(p || "").replace(/^\/+/, "");
  const target = normalize(currentPath);
  const pathOfProject = pages.some((p) => target === normalize(p) || target.startsWith(normalize(p) + "/"));
  const hasStore = probe.globalKeys.includes("store");
  // 项目标记必须与本工程一致：它由 app.ts 在 launch 时写入，别的工程不会有相同的值
  const hasMarker = probe.markerValue === marker.value;
  const ok = pathOfProject && hasStore && hasMarker;
  const reason = ok
    ? "身份校验通过：当前页 " + currentPath + " 属于本工程，globalData 含 store，项目标记 " + marker.key + "=" + marker.value
    : "身份校验失败：当前页 " + (currentPath || "<空>") + "，本工程页面为 " + pages.join(", ") +
      "，globalData 键为 [" + probe.globalKeys.join(", ") + "]，项目标记 " + marker.key + "=" +
      (probe.markerValue === null ? "<缺失>" : String(probe.markerValue)) + "（本工程应为 " + marker.value + "）" +
      (probe.error ? "，求值报错：" + probe.error : "");
  return { currentPath, globalKeys: probe.globalKeys, pages, markerValue: probe.markerValue, ok, reason };
}

/** 身份校验失败的统一报错文案：引导换端口重试，不做任何破坏性动作。 */
function identityError(id, port) {
  return (
    "[身份校验] 端口 " + port + " 上的自动化实例不是本工程：" + id.reason +
    "。处置：该端口可能被其他项目的实例占用，请用 MP_AUTOMATOR_PORT 指定另一个空闲端口后重试；" +
    "脚本不会结束、不会重置任何已有进程。"
  );
}

module.exports = { projectPages, projectMarker, inspectInstance, identityError };