/**
 * AC3 · 员工工作台审核：覆盖率统计与构造数据一致，审核通过后覆盖率上升。
 * 覆盖率口径：已认证联系人 ÷ 会员企业联系人总数（排除已注销联系人）。
 */
import { describe, it, expect } from "vitest";
import { AUTOMATOR_READY, launchMiniProgram, tap, fill, dataOf, quit, type MiniProgram } from "../helpers/automator-env";
import { EXPECTED_COVERAGE, SITE_ID } from "../../fixtures/auth-fixtures";

async function submitMatched(mp: MiniProgram): Promise<void> {
  await mp.navigateTo("/pages/auth/index?case=matched");
  await tap(mp, "#authorize");
  await tap(mp, "#pick-co-0001");
  await fill(mp, "#position", "招商主管");
  await tap(mp, "#submit-auth");
}

describe.skipIf(!AUTOMATOR_READY)("AC3 认证覆盖率统计", () => {
  it("初始覆盖率为 5 / 12 = 0.4167，与构造数据一致", async () => {
    const mp = await launchMiniProgram();
    try {
      await mp.navigateTo("/pages/console/certifications/index?status=pending");
      const coverage = await dataOf(mp, "coverage");
      expect(coverage).toEqual({
        certified: EXPECTED_COVERAGE.certified,
        total: EXPECTED_COVERAGE.total,
        rate: EXPECTED_COVERAGE.rate
      });
      expect(await dataOf(mp, "coverageText")).toBe(
        EXPECTED_COVERAGE.certified + " / " + EXPECTED_COVERAGE.total + " = " + EXPECTED_COVERAGE.rate
      );
    } finally {
      await quit(mp);
    }
  });

  it("审核通过后覆盖率上升为 6 / 12 = 0.5", async () => {
    const mp = await launchMiniProgram();
    try {
      await submitMatched(mp);
      await mp.navigateTo("/pages/console/certifications/index?status=pending");
      await tap(mp, "#approve-mm-0001");
      expect(await dataOf(mp, "coverageText")).toBe("6 / 12 = 0.5");

      await mp.redirectTo("/pages/mine/index?member_id=mm-0001");
      expect(await dataOf(mp, "status")).toBe("certified");
    } finally {
      await quit(mp);
    }
  });
});
