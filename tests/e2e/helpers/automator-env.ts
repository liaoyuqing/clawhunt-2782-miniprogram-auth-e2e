/**
 * miniprogram-automator 连接与页面操作前置。
 *
 * 只有显式提供 CLI 路径与项目路径（环境变量 MP_AUTOMATOR_CLI / MP_PROJECT_PATH）时
 * 才尝试连接微信开发者工具；缺失时相关用例整体跳过，不产生任何「通过」结论，
 * 也不伪造运行结果。本工程在交付环境里用微信开发者工具的 wechatide CLI 完成实际取证，
 * 这组 spec 是同一套场景的可复跑自动化脚本。
 */
import { resolve } from "node:path";
import automator from "miniprogram-automator";

export const AUTOMATOR_CLI = process.env.MP_AUTOMATOR_CLI ?? "";
export const AUTOMATOR_PROJECT = process.env.MP_PROJECT_PATH ?? "";
export const AUTOMATOR_READY = AUTOMATOR_CLI !== "" && AUTOMATOR_PROJECT !== "";

export type MiniProgram = Awaited<ReturnType<typeof automator.launch>>;

/** 连接开发者工具并打开项目窗口。 */
export async function launchMiniProgram(): Promise<MiniProgram> {
  return automator.launch({
    cliPath: AUTOMATOR_CLI,
    projectPath: resolve(AUTOMATOR_PROJECT),
    timeout: 240000,
    trustProject: true
  });
}

async function currentPage(mp: MiniProgram) {
  const page = await mp.currentPage();
  if (!page) throw new Error("当前没有可用页面，无法继续操作");
  return page;
}

/** 点击元素（真实触发 tap 事件）。 */
export async function tap(mp: MiniProgram, selector: string): Promise<void> {
  const page = await currentPage(mp);
  const el = await page.$(selector);
  if (!el) throw new Error("未找到元素：" + selector);
  await el.tap();
}

/** 输入框赋值（真实触发 input 事件）。 */
export async function fill(mp: MiniProgram, selector: string, value: string): Promise<void> {
  const page = await currentPage(mp);
  const el = await page.$(selector);
  if (!el) throw new Error("未找到元素：" + selector);
  await (el as unknown as { input(v: string): Promise<void> }).input(value);
}

/** 读取当前页面 data 上的字段。 */
export async function dataOf(mp: MiniProgram, path: string): Promise<unknown> {
  const page = await currentPage(mp);
  return page.data(path);
}

/** 关闭连接，供用例 finally 调用。 */
export async function quit(mp: MiniProgram): Promise<void> {
  await mp.disconnect();
}
