/**
 * 接口层整合用例：通过真实 HTTP 访问本地 mock server（Node 内置 http，随机端口）。
 * 覆盖 AC1（匹配/不匹配两条路径）、AC2（驳回原因回显 + 重新提交回 pending）、AC3（覆盖率口径）。
 * 服务地址只来自 startMockServer() 返回的 baseUrl，不在代码里写死任何地址。
 * 每个用例先调用 /api/dev/reset 回到前置数据，互不污染。
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { startMockServer, type RunningServer } from "../../mock/serve";
import {
  COMPANY_A,
  EXPECTED_COVERAGE,
  MEMBER_A,
  MEMBER_B,
  MEMBER_C,
  PHONE_MATCHED,
  PHONE_MISMATCHED,
  REJECT_REASON,
  SITE_ID
} from "../../mock/seed";

interface Json {
  ok: boolean;
  [key: string]: unknown;
}

async function call(
  baseUrl: string,
  method: string,
  path: string,
  body?: Record<string, unknown>
): Promise<{ status: number; body: Json }> {
  const res = await fetch(baseUrl + path, {
    method,
    headers: { "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: res.status, body: (await res.json()) as Json };
}

let running: RunningServer;

beforeAll(async () => {
  running = await startMockServer(0);
});

afterAll(async () => {
  await running.close();
});

/** 回到前置数据状态，保证每个用例从同一份虚构数据出发。 */
async function reset(): Promise<void> {
  const res = await call(running.baseUrl, "POST", "/api/dev/reset");
  expect(res.status).toBe(200);
}

/** 提交一份认证申请，返回接口响应。 */
async function apply(memberId: string, phone: string, position = "招商主管") {
  return call(running.baseUrl, "POST", "/api/mini/auth/apply", {
    memberId,
    companyId: COMPANY_A,
    position,
    phone
  });
}

describe("mock server 健康检查与前置数据", () => {
  it("GET /api/health 返回服务标识", async () => {
    const res = await call(running.baseUrl, "GET", "/api/health");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.service).toBe("crm-mini-auth-mock");
  });

  it("企业搜索接口可按名称关键字命中虚构企业", async () => {
    const res = await call(running.baseUrl, "GET", "/api/mini/companies?keyword=示例乙");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    const rows = res.body.rows as Array<Record<string, string>>;
    expect(rows.length).toBe(1);
    expect(rows[0]!.id).toBe(COMPANY_A);
  });

  it("未知路由返回 404 且带 NO_ROUTE 错误码", async () => {
    const res = await call(running.baseUrl, "GET", "/api/not-exists");
    expect(res.status).toBe(404);
    expect(res.body.ok).toBe(false);
    expect(res.body.errorCode).toBe("NO_ROUTE");
  });
});

describe("AC1 匹配与不匹配两条路径的状态断言", () => {
  it("匹配路径：手机号命中企业联系人 → status=pending，不做人工核对", async () => {
    await reset();
    const res = await apply(MEMBER_A, PHONE_MATCHED);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.status).toBe("pending");
    expect(res.body.requiresManualReview).toBe(false);
    expect(res.body.matchedContactId).toBe("ct-0001");
  });

  it("匹配路径：员工审核通过后状态由 pending 变 certified，并绑定联系人与认证时间", async () => {
    await reset();
    const applyRes = await apply(MEMBER_A, PHONE_MATCHED);
    expect(applyRes.body.status).toBe("pending");

    const approve = await call(running.baseUrl, "POST", "/api/crm/certifications/" + MEMBER_A + "/approve", {
      operator: "staff_demo"
    });
    expect(approve.status).toBe(200);
    expect(approve.body.certStatus).toBe("certified");

    const cert = await call(running.baseUrl, "GET", "/api/mini/me/cert?member_id=" + MEMBER_A);
    const view = cert.body.cert as Record<string, unknown>;
    expect(view.status).toBe("certified");
    expect(view.companyName).toBe("示例乙科技有限公司（虚构）");
    expect(view.certifiedAt).not.toBe(null);
    expect(view.canResubmit).toBe(false);

    const contacts = await call(running.baseUrl, "GET", "/api/crm/contacts?company_id=" + COMPANY_A);
    const rows = contacts.body.rows as Array<Record<string, unknown>>;
    const bound = rows.find((c) => c.id === "ct-0001");
    expect(bound?.memberId).toBe(MEMBER_A);
    expect(bound?.certified).toBe(true);
    expect(bound?.certifiedAt).not.toBe(null);
  });

  it("不匹配路径：手机号无对应联系人 → status=pending_manual，标记人工核对", async () => {
    await reset();
    const res = await apply(MEMBER_B, PHONE_MISMATCHED, "渠道专员");
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.status).toBe("pending_manual");
    expect(res.body.requiresManualReview).toBe(true);
    expect(res.body.manualReviewCode).toBe("PHONE_MISMATCH");
    expect(res.body.matchedContactId).toBe(null);

    const contacts = await call(running.baseUrl, "GET", "/api/crm/contacts?company_id=" + COMPANY_A);
    const rows = contacts.body.rows as Array<Record<string, unknown>>;
    const unbound = rows.find((c) => c.id === "ct-0001");
    expect(unbound?.memberId).toBe(null);
    expect(unbound?.certified).toBe(false);
  });

  it("校验失败：手机号格式非法时返回 400 且不落状态", async () => {
    await reset();
    const res = await apply(MEMBER_A, "1390000");
    expect(res.status).toBe(400);
    expect(res.body.ok).toBe(false);
    expect(res.body.errorCode).toBe("PHONE_INVALID");
  });

  it("不匹配申请会进入待人工核对队列", async () => {
    await reset();
    await apply(MEMBER_B, PHONE_MISMATCHED, "渠道专员");
    const res = await call(running.baseUrl, "GET", "/api/crm/manual-reviews");
    expect(res.status).toBe(200);
    const rows = res.body.rows as Array<Record<string, string>>;
    expect(rows.length).toBe(1);
    expect(rows[0]!.memberId).toBe(MEMBER_B);
    expect(rows[0]!.code).toBe("PHONE_MISMATCH");
    expect(rows[0]!.resolved).toBe(false);
  });
});

describe("AC2 驳回原因回显与重新提交回到 pending", () => {
  it("员工驳回后，会员端能读到原样驳回原因", async () => {
    await reset();
    const applyRes = await apply(MEMBER_C, PHONE_MATCHED);
    expect(applyRes.body.status).toBe("pending");

    const reject = await call(
      running.baseUrl,
      "POST",
      "/api/crm/certifications/" + MEMBER_C + "/reject",
      { reason: REJECT_REASON, operator: "staff_demo" }
    );
    expect(reject.status).toBe(200);
    expect(reject.body.ok).toBe(true);
    expect(reject.body.certStatus).toBe("rejected");

    const cert = await call(running.baseUrl, "GET", "/api/mini/me/cert?member_id=" + MEMBER_C);
    const view = cert.body.cert as Record<string, unknown>;
    expect(view.status).toBe("rejected");
    expect(view.rejectReason).toBe(REJECT_REASON);
    expect(view.canResubmit).toBe(true);
    expect(view.companyName).toBe("示例乙科技有限公司（虚构）");
  });

  it("重新提交后状态回到 pending，驳回原因被清空但审计日志保留", async () => {
    await reset();
    await apply(MEMBER_C, PHONE_MATCHED);
    await call(running.baseUrl, "POST", "/api/crm/certifications/" + MEMBER_C + "/reject", {
      reason: REJECT_REASON,
      operator: "staff_demo"
    });

    const before = await call(running.baseUrl, "GET", "/api/crm/audit-logs?member_id=" + MEMBER_C);
    const beforeRows = before.body.rows as Array<Record<string, string>>;
    expect(beforeRows.some((r) => r.action === "reject")).toBe(true);

    const resubmit = await call(running.baseUrl, "POST", "/api/mini/me/cert/resubmit", {
      memberId: MEMBER_C,
      position: "招商主管"
    });
    expect(resubmit.status).toBe(200);
    const view = resubmit.body.cert as Record<string, unknown>;
    expect(view.status).toBe("pending");
    expect(view.rejectReason).toBe(null);
    expect(view.canResubmit).toBe(false);

    const after = await call(running.baseUrl, "GET", "/api/crm/audit-logs?member_id=" + MEMBER_C);
    const afterRows = after.body.rows as Array<Record<string, string>>;
    expect(afterRows.some((r) => r.action === "reject")).toBe(true);
    expect(afterRows.some((r) => r.action === "resubmit")).toBe(true);
  });

  it("驳回原因为空时返回 400，会员端不会拿到空原因", async () => {
    await reset();
    const applyRes = await apply(MEMBER_A, PHONE_MATCHED);
    expect(applyRes.body.status).toBe("pending");
    const reject = await call(running.baseUrl, "POST", "/api/crm/certifications/" + MEMBER_A + "/reject", {
      reason: "   ",
      operator: "staff_demo"
    });
    expect(reject.status).toBe(400);
    expect(reject.body.ok).toBe(false);
  });

  it("未驳回的申请不允许重新提交", async () => {
    await reset();
    await apply(MEMBER_A, PHONE_MATCHED);
    const res = await call(running.baseUrl, "POST", "/api/mini/me/cert/resubmit", {
      memberId: MEMBER_A
    });
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe("STATUS_NOT_APPLICABLE");
  });
});

describe("AC3 认证覆盖率与构造数据一致", () => {
  it("GET /api/crm/coverage 返回 12 联系人 / 5 已认证 / rate=0.4167", async () => {
    await reset();
    const res = await call(running.baseUrl, "GET", "/api/crm/coverage?site_id=" + SITE_ID);
    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.certified).toBe(EXPECTED_COVERAGE.certified);
    expect(res.body.total).toBe(EXPECTED_COVERAGE.total);
    expect(res.body.rate).toBe(EXPECTED_COVERAGE.rate);
    expect(res.body.resignedExcluded).toBe(EXPECTED_COVERAGE.resignedExcluded);
  });

  it("缺少 site_id 时返回 400", async () => {
    const res = await call(running.baseUrl, "GET", "/api/crm/coverage");
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe("SITE_ID_REQUIRED");
  });

  it("审核通过后覆盖率上升：5/12 → 6/12 = 0.5", async () => {
    await reset();
    await apply(MEMBER_A, PHONE_MATCHED);
    const before = await call(running.baseUrl, "GET", "/api/crm/coverage?site_id=" + SITE_ID);
    expect(before.body.certified).toBe(5);
    expect(before.body.rate).toBe(0.4167);

    const approve = await call(running.baseUrl, "POST", "/api/crm/certifications/" + MEMBER_A + "/approve", {
      operator: "staff_demo"
    });
    expect(approve.status).toBe(200);
    expect(approve.body.certStatus).toBe("certified");

    const after = await call(running.baseUrl, "GET", "/api/crm/coverage?site_id=" + SITE_ID);
    expect(after.body.certified).toBe(6);
    expect(after.body.total).toBe(12);
    expect(after.body.rate).toBe(0.5);
    expect(after.body.resignedExcluded).toBe(3);
  });

  it("工作台待审队列按状态过滤，已认证不留在 pending 队列", async () => {
    await reset();
    await apply(MEMBER_A, PHONE_MATCHED);
    const res = await call(running.baseUrl, "GET", "/api/crm/certifications?status=pending");
    expect(res.status).toBe(200);
    const rows = res.body.rows as Array<Record<string, string>>;
    expect(rows.length).toBe(1);
    expect(rows.every((r) => r.status === "pending")).toBe(true);
  });
});

describe("状态机边界与重置入口", () => {
  it("重复提交（非 rejected/none 状态）被拒绝，返回 400", async () => {
    await reset();
    await apply(MEMBER_A, PHONE_MATCHED);
    const res = await apply(MEMBER_A, PHONE_MATCHED);
    expect(res.status).toBe(400);
    expect(res.body.errorCode).toBe("STATUS_NOT_APPLICABLE");
  });

  it("POST /api/dev/reset 把数据仓恢复到前置状态", async () => {
    await reset();
    await apply(MEMBER_A, PHONE_MATCHED);
    await reset();
    const cov = await call(running.baseUrl, "GET", "/api/crm/coverage?site_id=" + SITE_ID);
    expect(cov.body.certified).toBe(5);
    expect(cov.body.rate).toBe(0.4167);
  });
});
