/**
 * 用例前置数据入口：统一从 mock/seed 取，避免两套造数口径。
 * 另外提供 e2e 需要的场景与期望值。
 */
export {
  SITE_ID,
  COMPANY_A,
  COMPANY_B,
  MEMBER_A,
  MEMBER_B,
  MEMBER_C,
  PHONE_MATCHED,
  PHONE_MISMATCHED,
  REJECT_REASON,
  EXPECTED_COVERAGE,
  companies,
  makeMembers,
  makeContacts
} from "../../mock/seed";

import { PHONE_MATCHED, PHONE_MISMATCHED } from "../../mock/seed";

export { CertStore } from "../../mock/store";
export { handle } from "../../mock/router";

/** 三条小程序场景：入口参数 case 决定预填状态，但判定与渲染路径完全相同。 */
export type AuthCase = "matched" | "mismatch" | "rejected";

export const AUTH_CASES: readonly AuthCase[] = ["matched", "mismatch", "rejected"];

export function isAuthCase(value: unknown): value is AuthCase {
  return typeof value === "string" && (AUTH_CASES as readonly string[]).includes(value);
}

/** 每个场景对应的会员与手机号（手机号由授权桩返回）。 */
export const CASE_MEMBER: Record<AuthCase, { memberId: string; phone: string; label: string }> = {
  matched: { memberId: "mm-0001", phone: PHONE_MATCHED, label: "手机号与企业联系人匹配" },
  mismatch: { memberId: "mm-0002", phone: PHONE_MISMATCHED, label: "手机号与企业联系人不匹配" },
  rejected: { memberId: "mm-0003", phone: PHONE_MATCHED, label: "员工驳回后重新提交" }
};

/** 页面断言用的固定文案。 */
export const COPY = {
  authorizeTitle: "会员认证",
  authorizeAction: "手机号快捷授权",
  pendingTip: "审核中，预计 1 个工作日",
  manualTip: "已提交人工核对，预计 2 个工作日",
  certifiedBadge: "已认证",
  resubmitAction: "重新提交",
  resubmitPending: "已重新提交，等待员工审核",
  resubmitTip: "已重新提交，等待员工审核"
} as const;