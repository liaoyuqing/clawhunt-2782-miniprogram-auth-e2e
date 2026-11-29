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
  ["mock/router.ts", "data/router.ts"]
];

for (const [from, to] of jobs) {
  const src = join(root, from);
  const dst = join(target, to);
  mkdirSync(dirname(dst), { recursive: true });
  const body = readFileSync(src, "utf8").replaceAll("../src/auth/", "../auth/");
  writeFileSync(dst, body, "utf8");
}

// 同步记录，便于核对小程序内副本与源文件同源
const manifest = {
  generatedBy: "scripts/sync-shared.mjs",
  source: jobs.map(([from, to]) => ({ from: from.replaceAll("\\", "/"), to: "miniprogram/shared/" + to.replaceAll("\\", "/") }))
};
writeFileSync(join(target, "MANIFEST.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");

process.stdout.write("shared 已同步：" + jobs.length + " 个文件\n");
