/**
 * 数据访问适配器（小程序侧）。
 *
 * 真机/正式环境这里应当换成 wx.request 调后端；本工程没有可连的后端（S3-MINI / S2-CRM
 * 均为「可先用接口桩或 mock」），所以内置适配器直接调用与 mock server 完全相同的路由函数，
 * 保证「小程序里跑的判定」和「用例断言的判定」是同一份代码。对接点见 README。
 */
import { CertStore } from "../shared/data/store";
import { handle } from "../shared/data/router";

/** 单例数据仓：App 启动时创建，页面之间共享。 */
export const certStore = new CertStore();

export interface ApiResult<T> {
  status: number;
  body: T;
}

function call<T>(method: string, path: string, query: Record<string, string> = {}, body: Record<string, unknown> = {}): ApiResult<T> {
  const res = handle({ method, path, query, body }, certStore);
  return { status: res.status, body: res.body as T };
}

/** 企业搜索。 */
export function searchCompanies(keyword: string) {
  return call<{ ok: boolean; total: number; rows: CompanyRow[] }>("GET", "/api/mini/companies", { keyword });
}

/** 提交认证申请。 */
export function applyAuth(payload: { memberId: string; companyId: string; position: string; phone: string }) {
  return call<{
    ok: boolean;
    memberId: string | null;
    status: string | null;
    requiresManualReview: boolean;
    manualReviewCode: string | null;
    matchedContactId: string | null;
    errorCode?: string;
  }>("POST", "/api/mini/auth/apply", {}, payload);
}

/** 读取「我的」页认证状态。 */
export function getMyCert(memberId: string) {
  return call<{ ok: boolean; cert: CertViewRow }>("GET", "/api/mini/me/cert", { member_id: memberId });
}

/** 驳回后重新提交。 */
export function resubmitCert(memberId: string, position?: string) {
  return call<{ ok: boolean; cert: CertViewRow; errorCode?: string }>(
    "POST",
    "/api/mini/me/cert/resubmit",
    {},
    { memberId, position: position ?? "" }
  );
}

/** 工作台待审列表。 */
export function listCertifications(status?: string) {
  return call<{ ok: boolean; total: number; rows: CertRow[] }>(
    "GET",
    "/api/crm/certifications",
    status ? { status } : {}
  );
}

/** 工作台审核通过。 */
export function approveCert(memberId: string) {
  return call<{ ok: boolean; certStatus: string | null; certifiedAt: string | null; errorCode?: string }>(
    "POST",
    "/api/crm/certifications/" + encodeURIComponent(memberId) + "/approve",
    {},
    { operator: "staff_demo" }
  );
}

/** 工作台驳回。 */
export function rejectCert(memberId: string, reason: string) {
  return call<{ ok: boolean; certStatus: string | null; rejectReason: string | null; errorCode?: string }>(
    "POST",
    "/api/crm/certifications/" + encodeURIComponent(memberId) + "/reject",
    {},
    { operator: "staff_demo", reason }
  );
}

/** 覆盖率。 */
export function getCoverage(siteId: string) {
  return call<{ ok: boolean; siteId: string; certified: number; total: number; rate: number; resignedExcluded: number }>(
    "GET",
    "/api/crm/coverage",
    { site_id: siteId }
  );
}

export interface CompanyRow {
  id: string;
  name: string;
  pinyinInitials: string;
}

export interface CertViewRow {
  memberId: string;
  status: string;
  companyId: string | null;
  companyName: string | null;
  position: string | null;
  rejectReason: string | null;
  certifiedAt: string | null;
  canResubmit: boolean;
}

export interface CertRow {
  memberId: string;
  memberName: string;
  phone: string;
  companyId: string | null;
  companyName: string | null;
  position: string | null;
  status: string;
  rejectReason: string | null;
  appliedAt: string | null;
}
