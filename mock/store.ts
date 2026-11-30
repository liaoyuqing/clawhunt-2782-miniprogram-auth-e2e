/**
 * 内存版会员认证数据仓：纯逻辑，无 HTTP、无 wx。
 * mock server 与用例共用同一份实现，保证接口与断言口径一致。
 */
import { computeCoverage, decideApply, reduceApprove, reduceReject, reduceResubmit } from "../src/auth/state";
import type {
  ApplyInput,
  AuditLogEntry,
  CertStatus,
  Company,
  Contact,
  Coverage,
  ManualReviewRecord,
  Member
} from "../src/auth/types";
import { makeContacts, makeMembers, companies as seedCompanies, SITE_ID } from "./seed";

export interface StoreSnapshot {
  members: Member[];
  companies: Company[];
  contacts: Contact[];
  auditLogs: AuditLogEntry[];
  manualReviews: ManualReviewRecord[];
}

/** 幂等时钟：固定基准 + 每次调用前进 1 秒，让 certified_at 可断言且可重复。 */
export function makeClock(startIso = "2026-11-20T01:00:00.000Z"): () => string {
  let t = Date.parse(startIso);
  return () => {
    const cur = new Date(t).toISOString();
    t += 1000;
    return cur;
  };
}

export class CertStore {
  private members: Member[] = [];
  private companies: Company[] = [];
  private contacts: Contact[] = [];
  private auditLogs: AuditLogEntry[] = [];
  private manualReviews: ManualReviewRecord[] = [];
  private seq = 0;
  private now: () => string;
  private readonly clockFactory: () => () => string;

  constructor(now?: () => string) {
    // 时钟工厂在构造时固定下来；reset() 用它重建时钟，让每个用例都从同一时刻开始，
    // certified_at 之类的断言既精确又可重复（此前 reset 里判空，导致时钟跨用例一路前进）。
    this.clockFactory = now ? () => now : () => makeClock();
    this.now = this.clockFactory();
    this.reset();
  }

  /** 回到前置数据状态（测试之间互不污染）。 */
  reset(): void {
    this.members = makeMembers();
    this.companies = seedCompanies.map((c) => ({ ...c }));
    this.contacts = makeContacts();
    this.auditLogs = [];
    this.manualReviews = [];
    this.seq = 0;
    this.now = this.clockFactory();
  }

  snapshot(): StoreSnapshot {
    return {
      members: this.members.map((m) => ({ ...m })),
      companies: this.companies.map((c) => ({ ...c })),
      contacts: this.contacts.map((c) => ({ ...c })),
      auditLogs: this.auditLogs.map((a) => ({ ...a })),
      manualReviews: this.manualReviews.map((r) => ({ ...r }))
    };
  }

  siteId(): string {
    return SITE_ID;
  }

  private nextId(prefix: string): string {
    this.seq += 1;
    return prefix + "_" + String(this.seq).padStart(4, "0");
  }

  getMember(id: string): Member | undefined {
    return this.members.find((m) => m.id === id);
  }

  getCompany(id: string): Company | undefined {
    return this.companies.find((c) => c.id === id);
  }

  listMembers(): Member[] {
    return this.members.map((m) => ({ ...m }));
  }

  listCompanies(keyword = ""): Company[] {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return this.companies.map((c) => ({ ...c }));
    return this.companies
      .filter((c) => c.name.toLowerCase().includes(kw) || c.pinyinInitials.toLowerCase().startsWith(kw))
      .map((c) => ({ ...c }));
  }

  listContacts(): Contact[] {
    return this.contacts.map((c) => ({ ...c }));
  }

  listManualReviews(): ManualReviewRecord[] {
    return this.manualReviews.map((r) => ({ ...r }));
  }

  listAuditLogs(memberId?: string): AuditLogEntry[] {
    const all = this.auditLogs.map((a) => ({ ...a }));
    return memberId ? all.filter((a) => a.memberId === memberId) : all;
  }

  coverage(siteId: string): Coverage {
    return computeCoverage(siteId, this.contacts);
  }

  /** 提交认证申请：走 decideApply 同一套判定，落状态与中台记录。 */
  apply(input: ApplyInput): {
    ok: boolean;
    errorCode: string | null;
    member: Member | null;
    decision: ReturnType<typeof decideApply>;
  } {
    const decision = decideApply(input, {
      members: this.members,
      companies: this.companies,
      contacts: this.contacts
    });
    const member = this.members.find((m) => m.id === input.memberId) ?? null;
    if (!decision.ok || !member || !decision.status) {
      return { ok: false, errorCode: decision.errorCode, member, decision };
    }

    const from = member.certStatus;
    const at = this.now();
    member.certStatus = decision.status;
    member.companyId = input.companyId;
    member.position = input.position.trim();
    member.rejectReason = null;
    member.appliedAt = at;

    if (decision.status === "pending" && decision.matchedContactId) {
      const contact = this.contacts.find((c) => c.id === decision.matchedContactId);
      if (contact) contact.memberId = member.id;
    }

    if (decision.requiresManualReview) {
      this.manualReviews.push({
        id: this.nextId("mr"),
        memberId: member.id,
        companyId: input.companyId,
        phone: input.phone,
        code: decision.manualReviewCode ?? "PHONE_MISMATCH",
        at,
        resolved: false
      });
      this.auditLogs.push({
        id: this.nextId("al"),
        memberId: member.id,
        action: "manual_review",
        fromStatus: from,
        toStatus: decision.status,
        reason: decision.manualReviewCode,
        operator: "system",
        at
      });
    }

    this.auditLogs.push({
      id: this.nextId("al"),
      memberId: member.id,
      action: "apply",
      fromStatus: from,
      toStatus: decision.status,
      reason: null,
      operator: "member",
      at
    });

    return { ok: true, errorCode: null, member: { ...member }, decision };
  }

  /** 工作台审核通过：绑定联系人、写 certified_at、覆盖率随之上升。 */
  approve(memberId: string, operator = "staff_demo"): { ok: boolean; error: string | null; member: Member | null } {
    const member = this.members.find((m) => m.id === memberId);
    if (!member) return { ok: false, error: "MEMBER_NOT_FOUND", member: null };
    let to: CertStatus;
    try {
      to = reduceApprove(member.certStatus);
    } catch (err) {
      return { ok: false, error: (err as Error).message, member: null };
    }
    const from = member.certStatus;
    const at = this.now();
    member.certStatus = to;
    member.certifiedAt = at;
    member.rejectReason = null;

    const contact =
      this.contacts.find((c) => c.memberId === member.id) ??
      this.contacts.find((c) => c.companyId === member.companyId && c.phone === member.phone) ??
      null;
    if (contact) {
      contact.memberId = member.id;
      contact.certified = true;
      contact.certifiedAt = at;
    }

    for (const record of this.manualReviews) {
      if (record.memberId === member.id) record.resolved = true;
    }

    this.auditLogs.push({
      id: this.nextId("al"),
      memberId: member.id,
      action: "approve",
      fromStatus: from,
      toStatus: to,
      reason: null,
      operator,
      at
    });

    return { ok: true, error: null, member: { ...member } };
  }

  /** 工作台驳回：必须带原因，原因会回传到小程序「我的」页。 */
  reject(memberId: string, reason: string, operator = "staff_demo"): { ok: boolean; error: string | null; member: Member | null } {
    const member = this.members.find((m) => m.id === memberId);
    if (!member) return { ok: false, error: "MEMBER_NOT_FOUND", member: null };
    let to: CertStatus;
    try {
      to = reduceReject(member.certStatus, reason);
    } catch (err) {
      return { ok: false, error: (err as Error).message, member: null };
    }
    const from = member.certStatus;
    const at = this.now();
    member.certStatus = to;
    member.rejectReason = reason.trim();

    for (const contact of this.contacts) {
      if (contact.memberId === member.id) contact.memberId = null;
    }

    this.auditLogs.push({
      id: this.nextId("al"),
      memberId: member.id,
      action: "reject",
      fromStatus: from,
      toStatus: to,
      reason: reason.trim(),
      operator,
      at
    });

    return { ok: true, error: null, member: { ...member } };
  }

  /** 小程序重新提交：rejected → pending，驳回原因清空但审计日志保留。 */
  resubmit(memberId: string, position?: string): { ok: boolean; error: string | null; member: Member | null } {
    const member = this.members.find((m) => m.id === memberId);
    if (!member) return { ok: false, error: "MEMBER_NOT_FOUND", member: null };
    let to: CertStatus;
    try {
      to = reduceResubmit(member.certStatus);
    } catch (err) {
      return { ok: false, error: (err as Error).message, member: null };
    }
    const from = member.certStatus;
    const at = this.now();
    if (position && position.trim()) member.position = position.trim();
    member.certStatus = to;
    member.rejectReason = null;
    member.appliedAt = at;

    const contact = this.contacts.find((c) => c.companyId === member.companyId && c.phone === member.phone) ?? null;
    if (contact) contact.memberId = member.id;

    this.auditLogs.push({
      id: this.nextId("al"),
      memberId: member.id,
      action: "resubmit",
      fromStatus: from,
      toStatus: to,
      reason: null,
      operator: "member",
      at
    });

    return { ok: true, error: null, member: { ...member } };
  }
}