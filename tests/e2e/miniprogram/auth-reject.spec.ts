/**
 * AC2 · 驳回后小程序展示驳回原因，重新提交后状态回到 pending。
 * 流程全部经由页面上的真实事件：会员提交 → 员工工作台驳回 → 会员端回显原因 → 重新提交。
 * 驳回动作走 /api/crm/certifications/:id/reject（与 mock server 同一份路由），不是前端伪写。
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  connectMiniProgram,
  resetStore,
  tap,
  fill,
  dataOf,
  textOf,
  waitForData,
  quit,
  type MiniProgram
} from "../helpers/automator-env";
import { COPY, REJECT_REASON } from "../../fixtures/auth-fixtures";

let mp: MiniProgram;

beforeAll(async () => {
  mp = await connectMiniProgram();
});

afterAll(async () => {
  if (mp) await quit(mp);
});

async function submitMatched(): Promise<void> {
  await mp.reLaunch("/pages/auth/index?case=matched");
  await waitForData(mp, "stage", "authorize", { page: "pages/auth/index" });
  await tap(mp, "#authorize");
  await waitForData(mp, "stage", "company", { page: "pages/auth/index" });
  await tap(mp, "#pick-co-0001");
  await waitForData(mp, "stage", "form", { page: "pages/auth/index" });
  await fill(mp, "#position", "招商主管");
  await tap(mp, "#submit-auth");
  await waitForData(mp, "stage", "pending", { page: "pages/auth/index" });
}

describe("AC2 驳回原因回显与重新提交（miniprogram-automator connect）", () => {
  it("驳回后展示原因，重新提交后回到 pending", async () => {
    await resetStore(mp);
    await submitMatched();
    expect(await dataOf(mp, "resultStatus")).toBe("pending");

    // 员工工作台：待审队列里必须有这条申请，驳回后回执含「已驳回」
    await mp.reLaunch("/pages/console/certifications/index?status=pending");
    await waitForData(mp, "statusFilter", "pending", { page: "pages/console/certifications/index" });
    const rows = (await dataOf(mp, "rows")) as Array<{ memberId: string }> | undefined;
    expect(Array.isArray(rows) && rows.some((r) => r.memberId === "mm-0001")).toBe(true);

    await fill(mp, "#reject-reason-input", REJECT_REASON);
    await tap(mp, "#reject-mm-0001");
    expect(String(await dataOf(mp, "actionTip"))).toContain("已驳回");

    // 会员端「我的」页：状态、原因、可重新提交三项
    await mp.reLaunch("/pages/mine/index?member_id=mm-0001");
    await waitForData(mp, "status", "rejected", { page: "pages/mine/index" });
    expect(await dataOf(mp, "rejectReason")).toBe(REJECT_REASON);
    expect(String(await textOf(mp, "#reject-reason"))).toBe(REJECT_REASON);
    expect(await dataOf(mp, "canResubmit")).toBe(true);

    // 重新提交：状态回到 pending，原因清空，回执文案固定
    await tap(mp, "#resubmit");
    await waitForData(mp, "status", "pending", { page: "pages/mine/index" });
    expect(await dataOf(mp, "rejectReason")).toBe("");
    expect(String(await dataOf(mp, "resubmitTip"))).toBe(COPY.resubmitTip);
    expect(String(await textOf(mp, "#status-badge"))).toBe("审核中");
  });
});