/**
 * AC3 · 员工工作台审核：覆盖率统计值与构造数据一致，审核通过后覆盖率联动上升。
 * 覆盖率口径：已认证联系人 ÷ 会员企业联系人总数（分母排除已注销联系人）。
 * 期望值来自 tests/fixtures/auth-fixtures.ts 的手算基准，不从被测接口反推。
 *
 * 五条用例各自只断一件事，避免「一个大断言里混了精度、口径、展示」：
 *   1. 初始分子分母与构造数据一致（5 / 12）；
 *   2. 分母确实排除了 3 个已注销联系人（resignedExcluded = 3，且不等于把注销计入的错误口径）；
 *   3. 比率精度三层断言（精确 0.4167、|rate − 5/12| ≤ 0.00005、展示文案口径）；
 *   4. 审核通过后覆盖率上升为 6 / 12 = 0.5，会员端变为已认证；
 *   5. 同一门户读取两次，覆盖率不漂移（页面 data 与展示文本同源）；
 *   6. 覆盖率复核区：先提交一条新申请，复核区才出现，点「复核通过」后展示文案增量可见。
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
  waitForText,
  quit,
  type MiniProgram
} from "../helpers/automator-env";
import { EXPECTED_COVERAGE } from "../../fixtures/auth-fixtures";
import {
  assertCoverageMatchesFixture,
  assertDenominatorExcludesResigned,
  assertRatePrecision
} from "../assertions/coverage";

let mp: MiniProgram;

type CoverageData = { certified: number; total: number; rate: number; resignedExcluded: number };

beforeAll(async () => {
  mp = await connectMiniProgram();
});

afterAll(async () => {
  if (mp) await quit(mp);
});

async function openConsole(): Promise<CoverageData> {
  await mp.reLaunch("/pages/console/certifications/index?status=pending");
  await waitForData(mp, "statusFilter", "pending", { page: "pages/console/certifications/index" });
  return (await dataOf(mp, "coverage")) as CoverageData;
}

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

describe("AC3 认证覆盖率统计（miniprogram-automator connect）", () => {
  it("初始覆盖率的分子与分母与构造数据一致（5 / 12）", async () => {
    await resetStore(mp);
    const coverage = await openConsole();
    expect(coverage.certified).toBe(EXPECTED_COVERAGE.certified);
    expect(coverage.total).toBe(EXPECTED_COVERAGE.total);
    // 独立断言助手：逐字段比对构造数据，附带差异说明
    assertCoverageMatchesFixture({ siteId: "S-01", ...coverage });
  });

  it("分母显式排除 3 个已注销联系人，不等于把注销计入的错误口径", async () => {
    await resetStore(mp);
    const coverage = await openConsole();
    expect(coverage.resignedExcluded).toBe(3);
    // 站点共 15 个联系人，其中 3 个已注销 → 分母 12
    expect(coverage.total + coverage.resignedExcluded).toBe(15);
    // 复核区只在存在「待复核的申请记录」时出现（防止拿已有数据重复审核去抬高指数）
    expect(await dataOf(mp, "reviewable")).toBe(false);
    const detail = assertDenominatorExcludesResigned({ siteId: "S-01", ...coverage });
    // 反证：若把 3 个已注销联系人计入分母，会是 5 / 15 = 0.3333，实测必须不是这个值
    expect(detail.wrongTotal).toBe(15);
    expect(coverage.total).not.toBe(15);
    expect(coverage.rate).not.toBe(detail.wrongRate);
    expect(String(await textOf(mp, "#coverage-denominator"))).toContain("已注销排");
  });

  it("比率精度：0.4167 精确成立，且是 5/12 四舍五入到四位小数的结果", async () => {
    await resetStore(mp);
    const coverage = await openConsole();
    // (a) 精确等于构造基准
    expect(coverage.rate).toBe(0.4167);
    // (b) 必须是 5/12 = 0.416666… 的四舍五入结果，误差不超过半个末位
    expect(Math.abs(coverage.rate - 5 / 12)).toBeLessThanOrEqual(0.00005);
    expect(assertRatePrecision({ siteId: "S-01", ...coverage }).delta).toBeLessThanOrEqual(0.00005);
    // (c) 展示文案是「分子 / 分母 = 四位小数」口径，不是原始浮点或无限小数
    expect(String(await textOf(mp, "#coverage"))).toBe("5 / 12 = 0.4167");
  });

  it("审核通过后覆盖率上升为 6 / 12 = 0.5，会员端变为已认证", async () => {
    await resetStore(mp);
    await submitMatched();

    await mp.reLaunch("/pages/console/certifications/index?status=pending");
    await waitForData(mp, "statusFilter", "pending", { page: "pages/console/certifications/index" });
    await tap(mp, "#approve-mm-0001");
    await waitForData(mp, "coverageText", "6 / 12 = 0.5", { page: "pages/console/certifications/index" });
    expect(String(await dataOf(mp, "actionTip"))).toContain("已审核通过");
    const after = (await dataOf(mp, "coverage")) as CoverageData;
    expect(after.certified).toBe(6);
    expect(after.total).toBe(12);
    expect(after.resignedExcluded).toBe(3);
    expect(after.rate).toBe(0.5);

    await mp.reLaunch("/pages/mine/index?member_id=mm-0001");
    await waitForData(mp, "status", "certified", { page: "pages/mine/index" });
    expect(String(await textOf(mp, "#status-badge"))).toBe("已认证");
    expect(String(await dataOf(mp, "statusTip"))).toContain("认证已完成");
  });

  it("重复读取不漂移：页面 data 与展示文本同源", async () => {
    await resetStore(mp);
    const first = await openConsole();
    const firstText = String(await textOf(mp, "#coverage"));
    const second = await openConsole();
    const secondText = String(await textOf(mp, "#coverage"));
    expect(second).toEqual(first);
    expect(secondText).toBe(firstText);
    expect(secondText).toBe(first.certified + " / " + first.total + " = " + String(first.rate));
  });

  it("覆盖率复核区：先提交一条新申请，复核通过后展示增量 5 / 12 → 6 / 12", async () => {
    await resetStore(mp);
    const before = await openConsole();
    expect(await dataOf(mp, "reviewable")).toBe(false);
    await submitMatched();
    // 新申请进入待审队列后，复核区才可用；提示的是哪条记录也要可断言
    await mp.reLaunch("/pages/console/certifications/index?status=pending");
    await waitForData(mp, "reviewable", true, { page: "pages/console/certifications/index" });
    expect(await dataOf(mp, "reviewMemberId")).toBe("mm-0001");
    await tap(mp, "#approve-review");
    await waitForText(mp, "#coverage", "6 / 12 = 0.5");
    const after = (await dataOf(mp, "coverage")) as CoverageData;
    expect(after.certified).toBe(before.certified + 1);
    expect(after.total).toBe(before.total);
    expect(String(await textOf(mp, "#coverage-delta"))).toBe("5 / 12 = 0.4167 → 6 / 12 = 0.5");
  });
});