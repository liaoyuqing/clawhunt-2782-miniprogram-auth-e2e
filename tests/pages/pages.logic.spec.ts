/**
 * 页面逻辑快照自检：不启动微信开发者工具、不连自动化端口，
 * 直接把 miniprogram/ 下三张页面的逻辑（Page 配置对象）挂到最小的 wx/页面桩上跑一遍，
 * 对页面实际 setData 出来的 data 做快照与断言。
 *
 * 它证明的是：页面逻辑与判定链路（匹配/不匹配、驳回回显、重新提交、覆盖率渲染值）在无 GUI 环境里
 * 也能复现；它不证明渲染层与自动化驱动可用 —— 那部分只能在开发者工具里跑，见运行报告。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { certStore } from "../../miniprogram/utils/api";
import { identityError, inspectInstance, projectMarker, projectPages } from "../../tests/e2e/helpers/instance-identity";
import { describe, expect, it } from "vitest";
import { PHONE_MATCHED, REJECT_REASON, SITE_ID } from "../../mock/seed";
import type { CertStatus } from "../../src/auth/types";

interface PageData {
  [key: string]: unknown;
}

interface PageLike {
  data: PageData;
  setData(patch: Partial<PageData>): void;
  [key: string]: unknown;
}

/** 页面实例：data 之外还有页面方法，方法按「接受任意实参」暴露给断言用。 */
interface PageContext {
  data: PageData;
  setData(patch: Partial<PageData>): void;
  [key: string]: unknown;
}

interface MountedPage {
  ctx: PageContext;
  data(): PageData;
}


/** 快照里去掉会随运行时刻变化的字段，只保留可复现的业务值。 */
const VOLATILE = ["resubmitTip", "actionTip", "submitting", "resubmitting"];

function stable(data: PageData): PageData {
  const out: PageData = {};
  for (const key of Object.keys(data).sort()) {
    if (VOLATILE.includes(key)) continue;
    const value = data[key];
    out[key] = value && typeof value === "object" && !Array.isArray(value) ? stable(value as PageData) : value;
  }
  return out;
}

/** 每个用例都重新 import 一次页面模块，并先清掉模块缓存，避免复用上一用例残留的数据。 */
const AUTH_PAGE = "miniprogram/pages/auth/index.ts";
const MINE_PAGE = "miniprogram/pages/mine/index.ts";
const CONSOLE_PAGE = "miniprogram/pages/console/certifications/index.ts";

/**
 * 页面模块写成 .mjs 形式按路径动态 import：页面代码属于小程序工程的 tsconfig（依赖 itypings 里的 wx/Page 声明），
 * 根工程 tsconfig 不编译它；vitest 走 esbuild 转换，运行时与类型检查各用各的配置。
 */
const AUTH_MODULE = "../../miniprogram/pages/auth/index.ts";
const MINE_MODULE = "../../miniprogram/pages/mine/index.ts";
const CONSOLE_MODULE = "../../miniprogram/pages/console/certifications/index.ts";

async function loadDefinition(specifier: string): Promise<PageLike> {
  const mod = (await import(/* @vite-ignore */ new URL(specifier, import.meta.url).href)) as { pageDefinition?: PageLike };
  if (!mod.pageDefinition) throw new Error("页面模块没有导出 pageDefinition：" + specifier);
  return mod.pageDefinition;
}

const PAGE_MODULES: Record<string, string> = {
  "miniprogram/pages/auth/index.ts": AUTH_MODULE,
  "miniprogram/pages/mine/index.ts": MINE_MODULE,
  "miniprogram/pages/console/certifications/index.ts": CONSOLE_MODULE
};

/** 页面定义在模块被导入时由 Page() 接收并同时具名导出，这里直接取具名导出。 */
async function mountPage(relative: string): Promise<MountedPage> {
  const specifier = PAGE_MODULES[relative];
  if (!specifier) throw new Error("未登记的页面：" + relative);
  const def = await loadDefinition(specifier);

  const ctx: PageContext = {
    data: JSON.parse(JSON.stringify(def.data ?? {})) as PageData,
    setData(patch: Partial<PageData>) {
      Object.assign(this.data, patch);
    }
  };
  for (const key of Object.keys(def)) {
    const value = def[key];
    if (typeof value === "function") ctx[key] = (value as (...args: never[]) => unknown).bind(ctx);
  }
  return { ctx, data: () => ctx.data };
}

function tap(dataset: Record<string, string>) {
  return { currentTarget: { dataset } } as never;
}

function input(value: string) {
  return { detail: { value } } as never;
}


/** 每个用例开始前把页面实际使用的那份数据仓恢复成前置数据。 */
function resetStore(): void {
  certStore.reset();
}

describe("页面逻辑快照（无 GUI）", () => {
  it("AC1 申请页：匹配场景提交后渲染出审核中", async () => {
    const { ctx, data } = await mountPage(AUTH_PAGE);
    (ctx.onLoad as (q: Record<string, string>) => void)({ case: "matched" });
    expect(data().stage).toBe("authorize");
    (ctx.onAuthorize as () => void)();
    expect(data().phone).toBe("13900000000");
    expect(data().phoneMasked).toBe("139****0000");
    (ctx.onSelectCompany as (e: unknown) => void)(tap({ id: "co-0001", name: "示例乙科技有限公司（虚构）" }));
    (ctx.onPositionInput as (e: unknown) => void)(input("招商主管"));
    (ctx.onSubmit as () => void)();
    const d = data();
    expect(stable(d)).toMatchSnapshot();
    expect(d.resultStatus).toBe("pending");
    expect(String(d.resultTip)).toContain("审核中");
  });

  it("AC1 申请页：不匹配场景渲染出待人工核对", async () => {
    const { ctx, data } = await mountPage(AUTH_PAGE);
    (ctx.onLoad as (q: Record<string, string>) => void)({ case: "mismatch" });
    (ctx.onAuthorize as () => void)();
    (ctx.onSelectCompany as (e: unknown) => void)(tap({ id: "co-0001", name: "示例乙科技有限公司（虚构）" }));
    (ctx.onPositionInput as (e: unknown) => void)(input("招商专员"));
    (ctx.onSubmit as () => void)();
    expect(stable(data())).toMatchSnapshot();
    expect(data().resultStatus).toBe("pending_manual");
    expect(String(data().resultTip)).toContain("人工核对");
  });

  it("AC2 我的页：驳回原因原样回显，重新提交后回到审核中", async () => {
    resetStore();
    const { ctx, data } = await mountPage(MINE_PAGE);
    (ctx.onLoad as (q: Record<string, string>) => void)({ member_id: "mm-0001", case: "matched", stage: "rejected" });
    const rejected = data();
    expect(stable(rejected)).toMatchSnapshot();
    expect(rejected.status as string).toBe("rejected");
    expect(rejected.rejectReason).toBe(REJECT_REASON);
    expect(rejected.canResubmit).toBe(true);
    (ctx.onResubmit as () => void)();
    const after = data();
    expect(stable(after)).toMatchSnapshot();
    expect(after.status as string).toBe("pending");
    expect(after.rejectReason).toBe("");
    expect(after.canResubmit).toBe(false);
    expect(String(after.resubmitTip)).toContain("已重新提交");
  });

  it("AC3 工作台：覆盖率渲染文本与构造数据一致", async () => {
    resetStore();
    const { ctx, data } = await mountPage(CONSOLE_PAGE);
    (ctx.onLoad as (q: Record<string, string>) => void)({ status: "pending" });
    expect(stable(data())).toMatchSnapshot();
    expect(data().coverageText).toBe("5 / 12 = 0.4167");
    const auth = await mountPage(AUTH_PAGE);
    (auth.ctx.onLoad as (q: Record<string, string>) => void)({ case: "matched" });
    (auth.ctx.onAuthorize as () => void)();
    (auth.ctx.onSelectCompany as (e: unknown) => void)(tap({ id: "co-0001", name: "示例乙科技有限公司（虚构）" }));
    (auth.ctx.onPositionInput as (e: unknown) => void)(input("招商主管"));
    (auth.ctx.onSubmit as () => void)();
    const console2 = await mountPage(CONSOLE_PAGE);
    (console2.ctx.onLoad as (q: Record<string, string>) => void)({ status: "pending" });
    expect(console2.data().reviewable).toBe(true);
    expect(console2.data().reviewMemberId).toBe("mm-0001");
    (console2.ctx.onApprove as (e: unknown) => void)(tap({ memberid: "mm-0001" }));
    expect(console2.data().coverageText).toBe("6 / 12 = 0.5");
    expect(console2.data().coverageDelta).toBe("5 / 12 = 0.4167 → 6 / 12 = 0.5");
  });

  it("站点常量取自共享种子，页面快照与用例断言用同一个站点", () => {
    expect(SITE_ID).toBe("S-01");
    expect(REJECT_REASON).toBe("职务与在职信息不符");
  });

  it("AC4 授权环节：未授权时不能提交，授权后手机号以掩码展示", async () => {
    const { ctx, data } = await mountPage(AUTH_PAGE);
    (ctx.onLoad as (q: Record<string, string>) => void)({ case: "matched" });
    expect(data().phone).toBe("");
    expect(data().phoneMasked).toBe("");
    (ctx.onSubmit as () => void)();
    expect(data().errorMsg).toBe("手机号格式不正确，请重新授权");
    (ctx.onAuthorize as () => void)();
    expect(data().phone).toBe(PHONE_MATCHED);
    expect(data().phoneMasked).toBe("139****0000");
    expect(String(data().authMode)).toContain("测试桩");
    resetStore();
    const pending = await mountPage(MINE_PAGE);
    (pending.ctx.onLoad as (q: Record<string, string>) => void)({ member_id: "mm-0001", case: "matched", stage: "pending" });
    expect(pending.data().statusText).toBe("审核中");
  });

  it("AC4 选择企业环节：搜索只命中虚构企业", async () => {
    const { ctx, data } = await mountPage(AUTH_PAGE);
    (ctx.onLoad as (q: Record<string, string>) => void)({ case: "matched" });
    (ctx.onAuthorize as () => void)();
    (ctx.onKeywordInput as (e: unknown) => void)(input("示例乙"));
    const names = (data().companies as Array<{ name: string }>).map((c) => c.name);
    expect(names).toContain("示例乙科技有限公司（虚构）");
    (ctx.onKeywordInput as (e: unknown) => void)(input("不存在的企业"));
    expect((data().companies as unknown[]).length).toBe(0);
    (ctx.onSubmit as () => void)();
    expect(data().errorMsg).toBe("请选择要认证的企业");
  });

  it("我的页：手机号不匹配的会员显示待人工核对", async () => {
    resetStore();
    const { ctx, data } = await mountPage(MINE_PAGE);
    (ctx.onLoad as (q: Record<string, string>) => void)({ member_id: "mm-0002", case: "mismatch", stage: "pending_manual" });
    expect(data().status).toBe("pending_manual");
    expect(data().statusText).toBe("待人工核对");
    expect(data().canResubmit).toBe(false);
  });

  it("工作台：驳回原因为空时给出提示且队列不变，填了原因才真正驳回", async () => {
    resetStore();
    // 先让 mm-0001 进入待审队列，工作台才有可操作的记录
    const auth = await mountPage(AUTH_PAGE);
    (auth.ctx.onLoad as (q: Record<string, string>) => void)({ case: "matched" });
    (auth.ctx.onAuthorize as () => void)();
    (auth.ctx.onSelectCompany as (e: unknown) => void)(tap({ id: "co-0001", name: "示例乙科技有限公司（虚构）" }));
    (auth.ctx.onPositionInput as (e: unknown) => void)(input("招商主管"));
    (auth.ctx.onSubmit as () => void)();
    const { ctx, data } = await mountPage(CONSOLE_PAGE);
    (ctx.onLoad as (q: Record<string, string>) => void)({ status: "pending" });
    expect((data().rows as unknown[]).length).toBe(1);
    (ctx.onReasonInput as (e: unknown) => void)(input("   "));
    const before = JSON.stringify(data().rows);
    (ctx.onReject as (e: unknown) => void)(tap({ memberid: "mm-0001" }));
    expect(data().actionTip).toBe("驳回失败：驳回原因不能为空：会员端需要展示驳回原因");
    expect(JSON.stringify(data().rows)).toBe(before);
    (ctx.onReasonInput as (e: unknown) => void)(input(REJECT_REASON));
    (ctx.onReject as (e: unknown) => void)(tap({ memberid: "mm-0001" }));
    expect(data().actionTip).toBe("已驳回：mm-0001");
    expect((data().rows as unknown[]).length).toBe(0);
  });

  it("工作台：同一条目重复审核被状态机拒绝，覆盖率不会重复抬高", async () => {
    resetStore();
    const auth = await mountPage(AUTH_PAGE);
    (auth.ctx.onLoad as (q: Record<string, string>) => void)({ case: "matched" });
    (auth.ctx.onAuthorize as () => void)();
    (auth.ctx.onSelectCompany as (e: unknown) => void)(tap({ id: "co-0001", name: "示例乙科技有限公司（虚构）" }));
    (auth.ctx.onPositionInput as (e: unknown) => void)(input("招商主管"));
    (auth.ctx.onSubmit as () => void)();
    const { ctx, data } = await mountPage(CONSOLE_PAGE);
    (ctx.onLoad as (q: Record<string, string>) => void)({ status: "pending" });
    (ctx.onApprove as (e: unknown) => void)(tap({ memberid: "mm-0001" }));
    const text1 = data().coverageText;
    expect(text1).toBe("6 / 12 = 0.5");
    (ctx.onApprove as (e: unknown) => void)(tap({ memberid: "mm-0001" }));
    expect(data().coverageText).toBe(text1);
    expect(data().actionTip).toBe("审核失败：非法迁移：仅 pending 或 pending_manual 可审核通过，当前为 certified");
  });
});

describe("自动化实例身份校验（无 GUI 自检）", () => {
  // 页面清单从 miniprogram/app.json 读取，路径按本文件位置反推仓库根目录
  const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

  it("从 app.json 读出本工程页面清单", () => {
    const pages = projectPages(projectRoot);
    expect(pages).toContain("/pages/auth/index");
    expect(pages).toContain("/pages/mine/index");
    expect(pages).toContain("/pages/console/certifications/index");
  });

  it("本工程实例：页面属于清单、globalData 含 store、项目标记一致 → 通过", async () => {
    const marker = projectMarker(projectRoot);
    expect(marker.value).toBe("clawhunt-2782-miniprogram-auth-e2e");
    const mp = {
      currentPage: async () => ({ path: "pages/auth/index" }),
      // 桩实例只需回一个「本工程实例」该有的求值结果，参数形态与 automator 的 evaluate(fn, key) 一致
      evaluate: async (_fn: () => unknown, key: string) => ({
        hasApp: true,
        globalKeys: [marker.key, "store"],
        markerValue: key === marker.key ? marker.value : null
      })
    };
    const id = await inspectInstance(mp, projectRoot);
    expect(id.ok).toBe(true);
    expect(String(id.reason)).toContain("身份校验通过");
  });

  it("同源但未装载本工程运行时的实例：页面路径相同、项目标记缺失 → 仍然拒绝", async () => {
    const mp = {
      currentPage: async () => ({ path: "pages/auth/index" }),
      evaluate: async () => ({ hasApp: true, globalKeys: [], markerValue: null })
    };
    const id = await inspectInstance(mp, projectRoot);
    expect(id.ok).toBe(false);
    expect(String(id.reason)).toContain("项目标记");
  });

  it("冒名实例：页面与 globalData 都像，但项目标记不同 → 拒绝", async () => {
    const mp = {
      currentPage: async () => ({ path: "pages/auth/index" }),
      evaluate: async () => ({ hasApp: true, globalKeys: ["store"], markerValue: "some-other-project" })
    };
    const id = await inspectInstance(mp, projectRoot);
    expect(id.ok).toBe(false);
    expect(String(id.reason)).toContain("some-other-project");
  });

  it("别的项目实例：页面不在清单且无本工程 globalData → 明确失败并给出换端口处置", async () => {
    const mp = {
      currentPage: async () => ({ path: "pages/index/index" }),
      evaluate: async () => ({ hasApp: true, globalKeys: ["fabHost"], markerValue: null })
    };
    const id = await inspectInstance(mp, projectRoot);
    expect(id.ok).toBe(false);
    const msg = identityError(id, 9999);
    expect(msg).toContain("[身份校验]");
    expect(msg).toContain("MP_AUTOMATOR_PORT");
    expect(msg).toContain("不会结束、不会重置任何已有进程");
  });
});