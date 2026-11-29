/**
 * AC1 · 小程序端认证申请：匹配与不匹配两条路径的状态断言。
 * 两条路径走同一套页面与校验逻辑，只通过入口参数 case 预填场景。
 */
import { describe, it, expect } from "vitest";
import { AUTOMATOR_READY, launchMiniProgram, tap, fill, dataOf, quit, type MiniProgram } from "../helpers/automator-env";

/** 从授权页一路提交到出结果：所有操作都是真实事件，不绕过判定。 */
async function submitFromAuthorize(mp: MiniProgram, caseType: "matched" | "mismatch"): Promise<void> {
  await mp.navigateTo("/pages/auth/index?case=" + caseType);
  await tap(mp, "#authorize");
  await tap(mp, "#pick-co-0001");
  await fill(mp, "#position", "招商主管");
  await tap(mp, "#submit-auth");
}

describe.skipIf(!AUTOMATOR_READY)("AC1 小程序端认证申请状态", () => {
  it("matched：提交后进入 pending，不做人工核对", async () => {
    const mp = await launchMiniProgram();
    try {
      await submitFromAuthorize(mp, "matched");
      expect(await dataOf(mp, "stage")).toBe("pending");
      expect(await dataOf(mp, "resultStatus")).toBe("pending");
      expect(await dataOf(mp, "resultTip")).toContain("审核中");
    } finally {
      await quit(mp);
    }
  });

  it("mismatch：提交后进入 pending_manual，标记人工核对", async () => {
    const mp = await launchMiniProgram();
    try {
      await submitFromAuthorize(mp, "mismatch");
      expect(await dataOf(mp, "stage")).toBe("pending");
      expect(await dataOf(mp, "resultStatus")).toBe("pending_manual");
      expect(await dataOf(mp, "resultTip")).toContain("人工核对");
    } finally {
      await quit(mp);
    }
  });
});
