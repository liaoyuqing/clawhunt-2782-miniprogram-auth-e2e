/**
 * AC3 · 员工工作台审核：覆盖率统计值与构造数据一致，审核通过后覆盖率联动上升。
 * 覆盖率口径：已认证联系人 ÷ 会员企业联系人总数（排除已注销联系人）。
 * 期望值来自 tests/fixtures/auth-fixtures.ts 的手算基准，不从被测接口反推。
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
import { EXPECTED_COVERAGE } from "../../fixtures/auth-fixtures";
import { assertCoverageMatchesFixture } from "../assertions/coverage";

let mp: MiniProgram;

beforeAll(async () => {
  mp = await connectMiniProgram();
});

afterAll(async () => {
  if (mp) await quit(mp);
});

async function submitMatched(): Promise<void> {
  await mp.reLaunch("/pages/auth/index?case=matched");
  await waitForData(mp, "stage", "authorize");
  await tap(mp, "#authorize");
  await waitForData(mp, "stage", "company");
  await tap(mp, "#pick-co-0001");
  await waitForData(mp, "stage", "form");
  await fill(mp, "#position", "招商主管");
  await tap(mp, "#submit-auth");
  await waitForData(mp, "stage", "pending");
}

describe("AC3 认证覆盖率统计（miniprogram-automator connect）", () => {
  it("初始覆盖率为 5 / 12 = 0.4167，与构造数据一致", async () => {
    await resetStore(mp);
    await mp.reLaunch("/pages/console/certifications/index?status=pending");
    await waitForData(mp, "statusFilter", "pending");

    const coverage = (await dataOf(mp, "coverage")) as { certified: number; total: number; rate: number };
    expect(coverage).toEqual({
      certified: EXPECTED_COVERAGE.certified,
      total: EXPECTED_COVERAGE.total,
      rate: EXPECTED_COVERAGE.rate
    });
    // 独立断言助手：逐字段比对构造数据，附带差异说明
    assertCoverageMatchesFixture({ siteId: "S-01", ...coverage });
    expect(String(await textOf(mp, "#coverage"))).toBe("5 / 12 = 0.4167");
  });

  it("审核通过后覆盖率上升为 6 / 12 = 0.5，会员端变为已认证", async () => {
    await resetStore(mp);
    await submitMatched();

    await mp.reLaunch("/pages/console/certifications/index?status=pending");
    await waitForData(mp, "statusFilter", "pending");
    await tap(mp, "#approve-mm-0001");
    await waitForData(mp, "coverageText", "6 / 12 = 0.5");
    expect(String(await dataOf(mp, "actionTip"))).toContain("已审核通过");

    await mp.reLaunch("/pages/mine/index?member_id=mm-0001");
    await waitForData(mp, "status", "certified");
    expect(String(await textOf(mp, "#status-badge"))).toBe("已认证");
    expect(String(await dataOf(mp, "statusTip"))).toContain("认证已完成");
  });
});
