/**
 * 认证状态机与判定逻辑：全部是纯函数，不依赖 wx、不发起网络请求。
 * 单元测试直接对这些函数断言，小程序页面与 mock server 共用同一份实现。
 */
import type {
  ApplyContextLike,
  ApplyDecision,
  ApplyInput,
  AuditLogEntry,
  CertStatus,
  CertView,
  Company,
  Contact,
  Coverage,
  Member
} from "./types";

/** 手机号归一：去掉空格、连字符与括号，只保留数字。 */
export function normalizePhone(raw: string): string {
  return String(raw ?? "").replace(/[^0-9]/g, "");
}

/** 手机号是否满足「1 开头 + 共 11 位数字」的虚构号码格式。 */
export function isValidPhone(raw: string): boolean {
  return /^1[0-9]{10}$/.test(normalizePhone(raw));
}

/** 覆盖率保留四位小数，避免浮点尾差导致驾驶舱数字对不上。 */
export function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

/**
 * 认证覆盖率 = 已认证联系人 ÷ 会员企业联系人总数。
 * 分母排除已注销联系人，否则考核数字整体偏低。
 */
export function computeCoverage(siteId: string, contacts: readonly Contact[]): Coverage {
  const scoped = contacts.filter((c) => c.siteId === siteId);
  const active = scoped.filter((c) => !c.resigned);
  const certified = active.filter((c) => c.certified).length;
  const total = active.length;
  return {
    siteId,
    certified,
    total,
    rate: total === 0 ? 0 : round4(certified / total),
    resignedExcluded: scoped.length - active.length
  };
}

/** 企业搜索：名称包含或拼音首字母前缀命中，大小写不敏感。 */
export function searchCompanies(companies: readonly Company[], keyword: string): Company[] {
  const kw = String(keyword ?? "").trim().toLowerCase();
  if (!kw) return companies.slice();
  return companies.filter((c) => {
    const name = c.name.toLowerCase();
    const initials = c.pinyinInitials.toLowerCase();
    return name.includes(kw) || initials.startsWith(kw);
  });
}

const APPLICABLE: readonly CertStatus[] = ["none", "rejected"];

/** 当前状态是否允许发起（或重新发起）认证申请。 */
export function isApplyAllowed(status: CertStatus): boolean {
  return APPLICABLE.includes(status);
}

/**
 * 提交认证申请的核心判定：先校验输入，再做手机号与企业联系人的匹配。
 * 匹配上 → pending（等员工审核）；匹配不上 → pending_manual（待人工核对）。
 */
export function decideApply(input: ApplyInput, ctx: ApplyContextLike): ApplyDecision {
  const fail = (errorCode: ApplyDecision["errorCode"]): ApplyDecision => ({
    ok: false,
    errorCode,
    status: null,
    matchedContactId: null,
    requiresManualReview: false,
    manualReviewCode: null,
    rejectReason: null
  });

  const member = ctx.members.find((m) => m.id === input.memberId);
  if (!member) return fail("MEMBER_NOT_FOUND");

  const phone = normalizePhone(input.phone);
  if (!isValidPhone(phone)) return fail("PHONE_INVALID");

  const company = ctx.companies.find((c) => c.id === input.companyId);
  if (!company) return fail("COMPANY_NOT_FOUND");

  if (!String(input.position ?? "").trim()) return fail("POSITION_REQUIRED");

  if (!isApplyAllowed(member.certStatus)) return fail("STATUS_NOT_APPLICABLE");

  const sameCompany = ctx.contacts.filter((c) => c.companyId === company.id && !c.resigned);

  const phoneHit = sameCompany.find((c) => normalizePhone(c.phone) === phone);
  if (!phoneHit) {
    return {
      ok: true,
      errorCode: null,
      status: "pending_manual",
      matchedContactId: null,
      requiresManualReview: true,
      manualReviewCode: "PHONE_MISMATCH",
      rejectReason: null
    };
  }

  if (phoneHit.memberId && phoneHit.memberId !== member.id) {
    return {
      ok: true,
      errorCode: null,
      status: "pending_manual",
      matchedContactId: phoneHit.id,
      requiresManualReview: true,
      manualReviewCode: "CONTACT_TAKEN",
      rejectReason: null
    };
  }

  return {
    ok: true,
    errorCode: null,
    status: "pending",
    matchedContactId: phoneHit.id,
    requiresManualReview: false,
    manualReviewCode: null,
    rejectReason: null
  };
}

/** 员工审核通过：pending / pending_manual → certified。 */
export function reduceApprove(status: CertStatus): CertStatus {
  if (status !== "pending" && status !== "pending_manual") {
    throw new Error("非法迁移：仅 pending 或 pending_manual 可审核通过，当前为 " + status);
  }
  return "certified";
}

/** 员工驳回：仅 pending / pending_manual 可驳回，且必须带原因。 */
export function reduceReject(status: CertStatus, reason: string): CertStatus {
  if (status !== "pending" && status !== "pending_manual") {
    throw new Error("非法迁移：仅 pending 或 pending_manual 可驳回，当前为 " + status);
  }
  if (!String(reason ?? "").trim()) {
    throw new Error("驳回原因不能为空：会员端需要展示驳回原因");
  }
  return "rejected";
}

/** 重新提交：rejected → pending。 */
export function reduceResubmit(status: CertStatus): CertStatus {
  if (status !== "rejected") {
    throw new Error("非法迁移：仅 rejected 可重新提交，当前为 " + status);
  }
  return "pending";
}

/** 「我的」页展示模型：把会员与中台联系人/企业合成一个视图。 */
export function buildCertView(
  member: Member,
  companies: readonly Company[],
  contacts: readonly Contact[]
): CertView {
  const company = member.companyId
    ? companies.find((c) => c.id === member.companyId) ?? null
    : null;
  const boundContact = contacts.find((c) => c.memberId === member.id) ?? null;
  const certifiedAt = boundContact?.certifiedAt ?? member.certifiedAt;
  return {
    memberId: member.id,
    status: member.certStatus,
    companyId: company ? company.id : null,
    companyName: company ? company.name : null,
    position: member.position,
    rejectReason: member.certStatus === "rejected" ? member.rejectReason : null,
    certifiedAt,
    canResubmit: member.certStatus === "rejected"
  };
}

/** 生成审计日志条目（id 由调用方注入，便于测试可重复）。 */
export function makeAuditEntry(
  id: string,
  memberId: string,
  action: AuditLogEntry["action"],
  fromStatus: CertStatus,
  toStatus: CertStatus,
  reason: string | null,
  operator: string,
  at: string
): AuditLogEntry {
  return { id, memberId, action, fromStatus, toStatus, reason, operator, at };
}
