#!/usr/bin/env node
/**
 * 把仓库根目录的纯逻辑（src/auth、mock）同步到小程序工程内，
 * 让「小程序运行时」和「用例」共用同一份判定实现。
 *
 * 只做两件事：复制文件 + 把 ../src/auth/ 前缀改成小程序内的 ../auth/。
 * 不生成任何业务逻辑，源文件永远是仓库根目录那一份。
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const target = join(root, "miniprogram", "shared");

const jobs = [
  ["src/auth/types.ts", "auth/types.ts"],
  ["src/auth/state.ts", "auth/state.ts"],
  ["mock/seed.ts", "data/seed.ts"],
  ["mock/store.ts", "data/store.ts"],
  ["mock/router.ts", "data/router.ts"],
  ["src/auth/bridge.ts", "auth/bridge.ts"]
];

for (const [from, to] of jobs) {
  const src = join(root, from);
  const dst = join(target, to);
  mkdirSync(dirname(dst), { recursive: true });
  // 源文件里的相对前缀统一改写为小程序内的位置：../src/auth/ → ../auth/，../src/ → ./，
  // 这样同一份纯函数实现既能被仓库根的用例直接 import，也能被小程序运行时加载。
  const body = readFileSync(src, "utf8")
    .replaceAll("../src/auth/", "../auth/")
    .replaceAll("\"../src/", "\"../");
  writeFileSync(dst, body, "utf8");
}

// 同步记录，便于核对小程序内副本与源文件同源
const manifest = {
  projectId: "clawhunt-2782-miniprogram-auth-e2e",
  projectIdNote: "本工程运行时标记：app.ts 把它挂到 getApp().__project__，自动化连接据此校验实例身份",
  generatedBy: "scripts/sync-shared.mjs",
  source: jobs.map(([from, to]) => ({ from: from.replaceAll("\\", "/"), to: "miniprogram/shared/" + to.replaceAll("\\", "/") }))
};
writeFileSync(join(target, "MANIFEST.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");

// 同一份标记再生成一个常量模块：app.ts 从它取值，不直接 import JSON（避免依赖编译器的 resolveJsonModule）
writeFileSync(
  join(target, "data", "..", "project-id.ts"),
  "/** 本工程身份标记常量：由 scripts/sync-shared.mjs 从 MANIFEST.json 生成，请勿手改。 */" + "\n" +
    "export const PROJECT_ID = " + JSON.stringify(manifest.projectId) + ";\n",
  "utf8"
);

process.stdout.write("shared 已同步：" + jobs.length + " 个文件\n");