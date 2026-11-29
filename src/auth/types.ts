/** 会员认证领域模型（纯类型，不依赖 wx 与网络）。所有字段均为虚构测试数据。 */

export const CERT_STATUSES = [
  "none",
  "pending",
  "pending_manual",
  "certified",
  "rejected"
] as const;

export type CertStatus = (typeof CERT_STATUSES)[number];

/** 状态取值是否合法。 */
export function isCertStatus(value: unknown): value is CertStatus {
  return typeof value === "string" && (CERT_STATUSES as readonly string[]).includes(value);
}

export interface Member {
  id: string;
  siteId: string;
  /** 虚构昵称，仅用于页面展示 */
  displayName: string;
  phone: string;
  certStatus: CertStatus;
  companyId: string | null;
  position: string | null;
  rejectReason: string | null;
  certifiedAt: string | null;
  appliedAt: string | null;
}

export interface Company {
  id: string;
  siteId: string;
  name: string;
  /** 企业名称拼音首字母，用于搜索命中 */
  pinyinInitials: string;
}

export interface Contact {
  id: string;
  siteId: string;
  companyId: string;
  phone: string;
  /** 中台联系人姓名（虚构） */
  displayName: string;
  /** 是否已通过认证 */
  certified: boolean;
  certifiedAt: string | null;
  /** 已绑定会员 id，未绑定为 null */
  memberId: string | null;
  /** 已注销：不计入覆盖率分母 */
  resigned: boolean;
}

export interface AuditLogEntry {
  id: string;
  memberId: string;
  action: "apply" | "approve" | "reject" | "resubmit" | "manual_review";
  fromStatus: CertStatus;
  toStatus: CertStatus;
  reason: string | null;
  operator: string;
  at: string;
}

export interface ManualReviewRecord {
  id: string;
  memberId: string;
  companyId: string;
  phone: string;
  code: "PHONE_MISMATCH" | "CONTACT_TAKEN";
  at: string;
  resolved: boolean;
}

export interface ApplyInput {
  memberId: string;
  companyId: string;
  position: string;
  /** 手机号授权桩返回值（测试环境固定虚构号码） */
  phone: string;
}

export type ApplyErrorCode =
  | "MEMBER_NOT_FOUND"
  | "COMPANY_NOT_FOUND"
  | "PHONE_INVALID"
  | "POSITION_REQUIRED"
  | "STATUS_NOT_APPLICABLE";

export interface ApplyDecision {
  ok: boolean;
  errorCode: ApplyErrorCode | null;
  /** 提交后应落到的状态；失败时为 null */
  status: CertStatus | null;
  matchedContactId: string | null;
  requiresManualReview: boolean;
  manualReviewCode: "PHONE_MISMATCH" | "CONTACT_TAKEN" | null;
  rejectReason: string | null;
}

export interface ApplyContextLike {
  members: Member[];
  companies: Company[];
  contacts: Contact[];
}

export interface Coverage {
  siteId: string;
  certified: number;
  total: number;
  rate: number;
  /** 被排除在分母之外的注销联系人数，用于解释口径 */
  resignedExcluded: number;
}

export interface CertView {
  memberId: string;
  status: CertStatus;
  companyId: string | null;
  companyName: string | null;
  position: string | null;
  rejectReason: string | null;
  certifiedAt: string | null;
  canResubmit: boolean;
}
