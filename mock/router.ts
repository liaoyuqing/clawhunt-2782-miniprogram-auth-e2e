/**
 * 接口路由（纯函数）：一次 (method, path, query, body) → { status, body }。
 * 两种传输共用它：Node http 服务器（用例与 curl 用）、小程序内置适配器（模拟器用）。
 * 接口契约见 README「接口契约」一节。
 */
import { buildCertView, computeCoverage } from "../src/auth/state";
import type { CertStore } from "./store";
import type { CertStatus } from "../src/auth/types";

export interface ApiRequest {
  method: string;
  path: string;
  query?: Record<string, string>;
  body?: Record<string, unknown>;
}

export interface ApiResponse {
  status: number;
  body: Record<string, unknown>;
}

function bad(errorCode: string, message: string): ApiResponse {
  return { status: 400, body: { ok: false, errorCode, message } };
}

function notFound(what: string): ApiResponse {
  return { status: 404, body: { ok: false, errorCode: "NOT_FOUND", message: what } };
}

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** 工作台列表：按状态过滤待审队列。 */
function listCertifications(store: CertStore, status?: string): ApiResponse {
  const rows = store
    .snapshot()
    .members.filter((m) => (status ? m.certStatus === status : m.certStatus !== "none"))
    .map((m) => {
      const company = m.companyId ? store.getCompany(m.companyId) : null;
      return {
        memberId: m.id,
        memberName: m.displayName,
        phone: m.phone,
        companyId: m.companyId,
        companyName: company ? company.name : null,
        position: m.position,
        status: m.certStatus,
        rejectReason: m.rejectReason,
        appliedAt: m.appliedAt
      };
    });
  return { status: 200, body: { ok: true, total: rows.length, rows } };
}

export function handle(req: ApiRequest, store: CertStore): ApiResponse {
  const method = req.method.toUpperCase();
  const path = req.path.replace(/\/+$/, "") || "/";
  const query = req.query ?? {};
  const body = req.body ?? {};

  if (method === "GET" && path === "/api/health") {
    return { status: 200, body: { ok: true, service: "crm-mini-auth-mock" } };
  }

  // 企业搜索（小程序「选择企业」步骤）
  if (method === "GET" && path === "/api/mini/companies") {
    const rows = store.listCompanies(str(query.keyword));
    return { status: 200, body: { ok: true, total: rows.length, rows } };
  }

  // 提交认证申请
  if (method === "POST" && path === "/api/mini/auth/apply") {
    const result = store.apply({
      memberId: str(body.memberId),
      companyId: str(body.companyId),
      position: str(body.position),
      phone: str(body.phone)
    });
    if (!result.ok) {
      return bad(result.errorCode ?? "APPLY_REJECTED", "认证申请未通过输入校验");
    }
    return {
      status: 200,
      body: {
        ok: true,
        memberId: result.member?.id ?? null,
        status: result.member?.certStatus ?? null,
        requiresManualReview: result.decision.requiresManualReview,
        manualReviewCode: result.decision.manualReviewCode,
        matchedContactId: result.decision.matchedContactId
      }
    };
  }

  // 「我的」页认证状态
  if (method === "GET" && path === "/api/mini/me/cert") {
    const memberId = str(query.member_id) || str(query.memberId);
    const member = store.getMember(memberId);
    if (!member) return notFound("member");
    const snap = store.snapshot();
    const view = buildCertView(member, snap.companies, snap.contacts);
    return { status: 200, body: { ok: true, cert: view } };
  }

  // 驳回后重新提交
  if (method === "POST" && path === "/api/mini/me/cert/resubmit") {
    const result = store.resubmit(str(body.memberId), str(body.position));
    if (!result.ok || !result.member) {
      const errorMessage = String(result.error ?? "");
      const code = errorMessage.includes("非法迁移") ? "STATUS_NOT_APPLICABLE" : "RESUBMIT_REJECTED";
      return bad(code, errorMessage || "当前状态不允许重新提交");
    }
    const snap = store.snapshot();
    const view = buildCertView(result.member, snap.companies, snap.contacts);
    return { status: 200, body: { ok: true, cert: view } };
  }

  // 认证覆盖率：已认证联系人 ÷ 会员企业联系人总数（排除注销）
  if (method === "GET" && path === "/api/crm/coverage") {
    const siteId = str(query.site_id) || str(query.siteId);
    if (!siteId) return bad("SITE_ID_REQUIRED", "缺少 site_id");
    const coverage = computeCoverage(siteId, store.listContacts());
    return { status: 200, body: { ok: true, ...coverage } };
  }

  // 工作台待审列表
  if (method === "GET" && path === "/api/crm/certifications") {
    const status = str(query.status) || undefined;
    return listCertifications(store, status);
  }

  const approveMatch = path.match(/^\/api\/crm\/certifications\/([^/]+)\/approve$/);
  if (method === "POST" && approveMatch) {
    const memberId = decodeURIComponent(approveMatch[1] ?? "");
    const result = store.approve(memberId, str(body.operator) || "staff_demo");
    if (!result.ok) return bad(result.error ?? "APPROVE_REJECTED", "当前状态不允许审核通过");
    return { status: 200, body: { ok: true, certStatus: result.member?.certStatus ?? null, certifiedAt: result.member?.certifiedAt ?? null } };
  }

  const rejectMatch = path.match(/^\/api\/crm\/certifications\/([^/]+)\/reject$/);
  if (method === "POST" && rejectMatch) {
    const memberId = decodeURIComponent(rejectMatch[1] ?? "");
    const reason = str(body.reason);
    const result = store.reject(memberId, reason, str(body.operator) || "staff_demo");
    if (!result.ok) return bad(result.error ?? "REJECT_REJECTED", "驳回需要填写原因，且仅待审状态可驳回");
    return { status: 200, body: { ok: true, certStatus: result.member?.certStatus ?? null, rejectReason: result.member?.rejectReason ?? null } };
  }

  // 企业联系人（用于校验匹配后 member_id 与 certified_at 是否落值）
  if (method === "GET" && path === "/api/crm/contacts") {
    const companyId = str(query.company_id);
    const rows = store
      .listContacts()
      .filter((c) => (companyId ? c.companyId === companyId : true))
      .map((c) => ({ ...c }));
    return { status: 200, body: { ok: true, total: rows.length, rows } };
  }

  // 待人工核对队列（手机号不匹配的会员）
  if (method === "GET" && path === "/api/crm/manual-reviews") {
    const rows = store.listManualReviews();
    return { status: 200, body: { ok: true, total: rows.length, rows } };
  }

  // 审计日志（驳回记录保留的证据）
  if (method === "GET" && path === "/api/crm/audit-logs") {
    const rows = store.listAuditLogs(str(query.member_id) || undefined);
    return { status: 200, body: { ok: true, total: rows.length, rows } };
  }

  // 用例与本地演示用的重置入口
  if (method === "POST" && path === "/api/dev/reset") {
    store.reset();
    return { status: 200, body: { ok: true, reset: true } };
  }

  return {
    status: 404,
    body: {
      ok: false,
      errorCode: "NO_ROUTE",
      message: "未匹配的接口：" + method + " " + path,
      knownStatuses: ["none", "pending", "pending_manual", "certified", "rejected"] satisfies CertStatus[]
    }
  };
}
