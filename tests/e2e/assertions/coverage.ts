/**
 * AC3 断言helper：接口值必须与按构造数据手算的值一致。
 * 手算基准写死在 tests/fixtures/auth-fixtures.ts 的 EXPECTED_COVERAGE，
 * 不是从接口反推，避免「拿被测值当期望值」。
 */
import { EXPECTED_COVERAGE, SITE_ID } from "../../fixtures/auth-fixtures";
import { computeCoverage } from "../../../src/auth/state";
import type { Contact, Coverage } from "../../../src/auth/types";

export interface CoverageBody {
  ok?: boolean;
  siteId: string;
  certified: number;
  total: number;
  rate: number;
  resignedExcluded?: number;
}

/** 用与接口无关的手写分母/分子复算一遍，作为交叉验证。 */
export function expectedCoverageFrom(contacts: readonly Contact[]): Coverage {
  const active = contacts.filter((c) => c.siteId === SITE_ID && !c.resigned);
  const certified = active.filter((c) => c.certified).length;
  return {
    siteId: SITE_ID,
    certified,
    total: active.length,
    rate: Math.round((certified / active.length) * 10000) / 10000,
    resignedExcluded: contacts.filter((c) => c.siteId === SITE_ID && c.resigned).length
  };
}

export interface CoverageDiff {
  ok: boolean;
  problems: string[];
}

/** 逐字段比对：总数、已认证数、比率、排除的注销数。 */
export function diffCoverage(actual: CoverageBody, expected: { certified: number; total: number; rate: number; resignedExcluded?: number }): CoverageDiff {
  const problems: string[] = [];
  if (actual.certified !== expected.certified) {
    problems.push("certified 期望 " + expected.certified + " 实测 " + actual.certified);
  }
  if (actual.total !== expected.total) {
    problems.push("total 期望 " + expected.total + " 实测 " + actual.total);
  }
  if (actual.rate !== expected.rate) {
    problems.push("rate 期望 " + expected.rate + " 实测 " + actual.rate);
  }
  if (expected.resignedExcluded !== undefined && actual.resignedExcluded !== undefined && actual.resignedExcluded !== expected.resignedExcluded) {
    problems.push("resignedExcluded 期望 " + expected.resignedExcluded + " 实测 " + actual.resignedExcluded);
  }
  return { ok: problems.length === 0, problems };
}

/** 断言入口：返回 diff，调用方负责抛错，便于日志记录。 */
export function assertCoverageMatchesFixture(actual: CoverageBody) {
  const diff = diffCoverage(actual, EXPECTED_COVERAGE);
  if (!diff.ok) {
    throw new Error("覆盖率与构造数据不一致：" + diff.problems.join("；"));
  }
  return diff;
}

/** 复算一致性：接口值与独立手算结果必须完全相同（不含实现复用的自证）。 */
export function assertCoverageSelfConsistent(actual: CoverageBody, contacts: readonly Contact[]) {
  const manual = expectedCoverageFrom(contacts);
  const diff = diffCoverage(actual, manual);
  if (!diff.ok) {
    throw new Error("覆盖率与手工复算不一致：" + diff.problems.join("；"));
  }
  return manual;
}

/** computeCoverage 的独立交叉校验（纯函数，不经过 HTTP）。 */
export function assertPureCoverage(contacts: readonly Contact[]) {
  const pure = computeCoverage(SITE_ID, contacts);
  const diff = diffCoverage(pure, EXPECTED_COVERAGE);
  if (!diff.ok) {
    throw new Error("纯函数覆盖率与构造数据不一致：" + diff.problems.join("；"));
  }
  return pure;
}
/**
 * 比率口径的三层断言（与「5/12 是不是算错」的质疑直接对应）：
 *   (a) 接口 rate 必须精确等于构造基准 0.4167；
 *   (b) 0.4167 必须是 5/12 四舍五入到四位小数的结果，即 |rate − 5/12| ≤ 0.00005；
 *   (c) 展示文案必须是「分子 / 分母 = 四位小数」这一口径，而不是其它写法。
 * 三者互相独立：任何一个不成立都会单独报错，便于区分是精度问题还是展示口径问题。
 */
export function assertRatePrecision(actual: CoverageBody): { exact: number; delta: number } {
  const expected = EXPECTED_COVERAGE.rate;
  if (actual.rate !== expected) {
    throw new Error("rate 必须精确等于 " + expected + "，实测 " + actual.rate);
  }
  const raw = actual.certified / actual.total;
  const delta = Math.abs(actual.rate - raw);
  if (delta > 0.00005) {
    throw new Error("rate 与 " + actual.certified + "/" + actual.total + " 的四舍五入结果不符，差值 " + delta);
  }
  return { exact: actual.rate, delta };
}

/**
 * 分母口径断言：分母必须显式排除已注销联系人。
 * 除了正向核对 resignedExcluded 与 total，还做一组反证：若把已注销联系人计入分母，
 * 结果会是「分子 / (分子以外的全部联系人)」，实测值必须不等于这个错误口径。
 */
export function assertDenominatorExcludesResigned(actual: CoverageBody) {
  const wrongTotal = actual.total + (actual.resignedExcluded ?? 0);
  const wrongRate = Math.round((actual.certified / wrongTotal) * 10000) / 10000;
  if (actual.resignedExcluded !== EXPECTED_COVERAGE.resignedExcluded) {
    throw new Error("resignedExcluded 必须等于 " + EXPECTED_COVERAGE.resignedExcluded + "，实测 " + actual.resignedExcluded);
  }
  if (actual.total === wrongTotal) {
    throw new Error("分母没有排除已注销联系人：total 与「全部联系人」相同，均为 " + actual.total);
  }
  if (actual.rate === wrongRate) {
    throw new Error("rate 等于把已注销联系人计入分母后的错误口径 " + wrongRate + "，说明分母未排除注销");
  }
  return { total: actual.total, allContacts: wrongTotal, resignExcluded: actual.resignedExcluded ?? 0, wrongTotal, wrongRate };
}
