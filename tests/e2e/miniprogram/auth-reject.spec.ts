/**
 * AC2 · 驳回后小程序展示驳回原因，重新提交后状态回到 pending。
 * 流程：会员提交 → 员工工作台驳回 → 会员端回显原因 → 重新提交。
 */
import { describe, it, expect } from "vitest";
import {
  AUTOMATOR_READY,
  launchMiniProgram,
  tap,
  fill,
  dataOf,
  quit,
  type MiniProgram
} from "../helpers/automator-env";
import { COPY, REJECT_REASON } from "../../fixtures/auth-fixtures";

async function submitMatched(mp: MiniProgram): Promise<void> {
  await mp.navigateTo("/pages/auth/index?case=matched");
  await tap(mp, "#authorize");
  await tap(mp, "#pick-co-0001");
  await fill(mp, "#position", "招商主管");
  await tap(mp, "#submit-auth");
}

describe.skipIf(!AUTOMATOR_READY)("AC2 驳回原因回显与重新提交", () => {
  it("驳回后展示原因，重新提交后回到 pending", async () => {
    const mp = await launchMiniProgram();
    try {
      await submitMatched(mp);
      expect(await dataOf(mp, "resultStatus")).toBe("pending");

      await mp.navigateTo("/pages/console/certifications/index?status=pending");
      await tap(mp, "#reject-mm-0001");
      expect(await dataOf(mp, "actionTip")).toContain("已驳回");

      await mp.redirectTo("/pages/mine/index?member_id=mm-0001");
      expect(await dataOf(mp, "status")).toBe("rejected");
      expect(await dataOf(mp, "rejectReason")).toBe(REJECT_REASON);
      expect(await dataOf(mp, "canResubmit")).toBe(true);

      await tap(mp, "#resubmit");
      expect(await dataOf(mp, "status")).toBe("pending");
      expect(await dataOf(mp, "rejectReason")).toBe("");
      expect(await dataOf(mp, "resubmitTip")).toBe(COPY.resubmitAction.replace("重新提交", "已重新提交，等待员工审核"));
    } finally {
      await quit(mp);
    }
  });
});
