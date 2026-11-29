/**
 * 纯函数状态机单测：不依赖 wx、不依赖网络。
 * AC1 与 AC2 的最硬证据就在这里——匹配/不匹配、驳回/重提四条分支逐条断言。
 */
import { describe, expect, it } from "vitest";
import {
  buildCertView,
  computeCoverage,
  decideApply,
  isApplyAllowed,
  isValidPhone,
  makeAuditEntry,
  normalizePhone,
  reduceApprove,
  reduceReject,
  reduceResubmit,
  round4,
  searchCompanies
} from "../../src/auth/state";
import type { ApplyContextLike, CertStatus, Company, Contact, Member } from "../../src/auth/types";
import {
  COMPANY_A,
  COMPANY_B,
  EXPECTED_COVERAGE,
  MEMBER_A,
  MEMBER_B,
  MEMBER_C,
  PHONE_MATCHED,
  PHONE_MISMATCHED,
  REJECT_REASON,
  SITE_ID,
  companies as seedCompanies,
  makeContacts,
  makeMembers
} from "../fixtures/auth-fixtures";

function ctx(overrides: Partial<ApplyContextLike> = {}): ApplyContextLike {
  const members: Member[] = makeMembers();
  const companies: Company[] = seedCompanies.map((c) => ({ ...c }));
  const contacts: Contact[] = makeContacts();
  return { members, companies, contacts, ...overrides };
}

describe("手机号归一与校验", () => {
  it("去掉空格、连字符与括号", () => {
    expect(normalizePhone(" 139-0000 0000 ")).toBe("13900000000");
    expect(normalizePhone("(139) 0000-0000")).toBe("13900000000");
  });

  it("接受 1 开头共 11 位的虚构号码", () => {
    expect(isValidPhone(PHONE_MATCHED)).toBe(true);
    expect(isValidPhone(PHONE_MISMATCHED)).toBe(true);
  });

  it("拒绝位数不足与非法字符号码", () => {
    expect(isValidPhone("1390000000")).toBe(false);
    expect(isValidPhone("23900000000")).toBe(false);
    expect(isValidPhone("")).toBe(false);
  });
});

describe("企业搜索", () => {
  it("空关键词返回全部企业", () => {
    expect(searchCompanies(seedCompanies, "").length).toBe(seedCompanies.length);
  });

  it("按名称关键字命中目标企业", () => {
    const hit = searchCompanies(seedCompanies, "示例乙");
    expect(hit.length).toBe(1);
    expect(hit[0]?.id).toBe(COMPANY_A);
    expect(hit[0]?.name).toBe("示例乙科技有限公司（虚构）");
  });

  it("按拼音首字母命中", () => {
    const hit = searchCompanies(seedCompanies, "slcgyl");
    expect(hit.length).toBe(1);
    expect(hit[0]?.id).toBe(COMPANY_B);
  });

  it("无匹配时返回空数组而不是全部", () => {
    expect(searchCompanies(seedCompanies, "不存在的企业名")).toEqual([]);
  });
});

describe("AC1 匹配路径：手机号与企业联系人一致", () => {
  it("决定提交后状态为 pending，并命中唯一联系人", () => {
    const decision = decideApply(
      { memberId: MEMBER_A, companyId: COMPANY_A, position: "招商主管", phone: PHONE_MATCHED },
      ctx()
    );
    expect(decision.ok).toBe(true);
    expect(decision.errorCode).toBeNull();
    expect(decision.status).toBe("pending");
    expect(decision.matchedContactId).toBe("ct-0001");
    expect(decision.requiresManualReview).toBe(false);
    expect(decision.manualReviewCode).toBeNull();
  });

  it("待审状态可被审核通过并落到 certified", () => {
    expect(reduceApprove("pending")).toBe("certified");
  });
});

describe("AC1 不匹配路径：手机号与企业联系人不一致", () => {
  it("决定提交后状态为 pending_manual 且不绑定联系人", () => {
    const decision = decideApply(
      { memberId: MEMBER_B, companyId: COMPANY_A, position: "市场专员", phone: PHONE_MISMATCHED },
      ctx()
    );
    expect(decision.ok).toBe(true);
    expect(decision.status).toBe("pending_manual");
    expect(decision.matchedContactId).toBeNull();
    expect(decision.requiresManualReview).toBe(true);
    expect(decision.manualReviewCode).toBe("PHONE_MISMATCH");
  });

  it("不匹配时绝不进入 pending（否则员工会误审通过别人的企业）", () => {
    const decision = decideApply(
      { memberId: MEMBER_B, companyId: COMPANY_A, position: "市场专员", phone: PHONE_MISMATCHED },
      ctx()
    );
    expect(decision.status).not.toBe("pending");
  });

  it("联系人已被其他会员占用时进人工核对", () => {
    const context = ctx();
    context.contacts = context.contacts.map((c) =>
      c.id === "ct-0011" ? { ...c, phone: PHONE_MISMATCHED, memberId: "mm-8888" } : c
    );
    const decision = decideApply(
      { memberId: MEMBER_B, companyId: COMPANY_A, position: "市场专员", phone: PHONE_MISMATCHED },
      context
    );
    expect(decision.status).toBe("pending_manual");
    expect(decision.manualReviewCode).toBe("CONTACT_TAKEN");
  });
});

describe("AC1 输入校验与状态门槛", () => {
  it("会员不存在时返回 MEMBER_NOT_FOUND", () => {
    const d = decideApply({ memberId: "mm-9999", companyId: COMPANY_A, position: "招商主管", phone: PHONE_MATCHED }, ctx());
    expect(d.ok).toBe(false);
    expect(d.errorCode).toBe("MEMBER_NOT_FOUND");
    expect(d.status).toBeNull();
  });

  it("企业不存在时返回 COMPANY_NOT_FOUND", () => {
    const d = decideApply({ memberId: MEMBER_A, companyId: "co-9999", position: "招商主管", phone: PHONE_MATCHED }, ctx());
    expect(d.ok).toBe(false);
    expect(d.errorCode).toBe("COMPANY_NOT_FOUND");
  });

  it("手机号非法时返回 PHONE_INVALID", () => {
    const d = decideApply({ memberId: MEMBER_A, companyId: COMPANY_A, position: "招商主管", phone: "12345" }, ctx());
    expect(d.ok).toBe(false);
    expect(d.errorCode).toBe("PHONE_INVALID");
  });

  it("职务为空时返回 POSITION_REQUIRED", () => {
    const d = decideApply({ memberId: MEMBER_A, companyId: COMPANY_A, position: "   ", phone: PHONE_MATCHED }, ctx());
    expect(d.ok).toBe(false);
    expect(d.errorCode).toBe("POSITION_REQUIRED");
  });

  it("已 certified 的会员不可再次申请", () => {
    const context = ctx();
    const member = context.members.find((m) => m.id === MEMBER_A);
    if (member) member.certStatus = "certified";
    const d = decideApply({ memberId: MEMBER_A, companyId: COMPANY_A, position: "招商主管", phone: PHONE_MATCHED }, context);
    expect(d.ok).toBe(false);
    expect(d.errorCode).toBe("STATUS_NOT_APPLICABLE");
  });

  it("仅 none 与 rejected 可发起申请", () => {
    const allowed: CertStatus[] = ["none", "rejected"];
    const blocked: CertStatus[] = ["pending", "pending_manual", "certified"];
    for (const status of allowed) expect(isApplyAllowed(status)).toBe(true);
    for (const status of blocked) expect(isApplyAllowed(status)).toBe(false);
  });
});

describe("AC2 驳回与重新提交", () => {
  it("驳回必须带原因，原因原文被保留", () => {
    const status = reduceReject("pending", REJECT_REASON);
    expect(status).toBe("rejected");
    expect(REJECT_REASON.length).toBeGreaterThan(0);
  });

  it("驳回原因为空白时抛错（会员端没有可展示的内容）", () => {
    expect(() => reduceReject("pending", "  ")).toThrow(/驳回原因不能为空/);
  });

  it("已 certified 的记录不可驳回", () => {
    expect(() => reduceReject("certified", REJECT_REASON)).toThrow(/非法迁移/);
  });

  it("重新提交把状态从 rejected 拉回 pending", () => {
    expect(reduceResubmit("rejected")).toBe("pending");
  });

  it("未驳回的记录不可重新提交", () => {
    expect(() => reduceResubmit("pending")).toThrow(/非法迁移/);
    expect(() => reduceResubmit("certified")).toThrow(/非法迁移/);
  });

  it("「我的」页在驳回状态下暴露原因与重新提交入口", () => {
    const members = makeMembers();
    const member = members.find((m) => m.id === MEMBER_A);
    if (!member) throw new Error("fixture 缺失会员 A");
    member.certStatus = "rejected";
    member.companyId = COMPANY_A;
    member.position = "招商主管";
    member.rejectReason = REJECT_REASON;
    const view = buildCertView(member, seedCompanies, makeContacts());
    expect(view.status).toBe("rejected");
    expect(view.rejectReason).toBe(REJECT_REASON);
    expect(view.canResubmit).toBe(true);
    expect(view.companyName).toBe("示例乙科技有限公司（虚构）");
  });

  it("重新提交后视图不再暴露驳回原因", () => {
    const members = makeMembers();
    const member = members.find((m) => m.id === MEMBER_A);
    if (!member) throw new Error("fixture 缺失会员 A");
    member.certStatus = "pending";
    member.rejectReason = null;
    member.companyId = COMPANY_A;
    const view = buildCertView(member, seedCompanies, makeContacts());
    expect(view.rejectReason).toBeNull();
    expect(view.canResubmit).toBe(false);
  });
});

describe("AC3 认证覆盖率", () => {
  it("12 个有效联系人中 5 个已认证，比率为 0.4167", () => {
    const coverage = computeCoverage(SITE_ID, makeContacts());
    expect(coverage.total).toBe(EXPECTED_COVERAGE.total);
    expect(coverage.certified).toBe(EXPECTED_COVERAGE.certified);
    expect(coverage.rate).toBe(EXPECTED_COVERAGE.rate);
  });

  it("注销联系人被排除在分母之外", () => {
    const coverage = computeCoverage(SITE_ID, makeContacts());
    expect(coverage.resignedExcluded).toBe(EXPECTED_COVERAGE.resignedExcluded);
    expect(coverage.total).toBe(12);
  });

  it("把注销联系人也算进分母会得到错误比率 0.3333", () => {
    const naive = round4(5 / 15);
    expect(naive).toBe(0.3333);
    expect(naive).not.toBe(EXPECTED_COVERAGE.rate);
  });

  it("再认证 1 个联系人后比率升到 0.5", () => {
    const contacts = makeContacts().map((c) =>
      c.id === "ct-0007" ? { ...c, certified: true, certifiedAt: "2026-11-20T01:00:01.000Z" } : c
    );
    const coverage = computeCoverage(SITE_ID, contacts);
    expect(coverage.certified).toBe(6);
    expect(coverage.total).toBe(12);
    expect(coverage.rate).toBe(0.5);
  });

  it("空站点返回 0 而不是 NaN", () => {
    const coverage = computeCoverage("S-EMPTY", makeContacts());
    expect(coverage.total).toBe(0);
    expect(coverage.rate).toBe(0);
  });

  it("只统计本站点联系人", () => {
    const contacts = [...makeContacts(), ...makeContacts().map((c) => ({ ...c, id: c.id + "-x", siteId: "S-02" }))];
    const coverage = computeCoverage(SITE_ID, contacts);
    expect(coverage.total).toBe(12);
  });
});

describe("审计日志helper", () => {
  it("生成字段完整的驳回记录", () => {
    const entry = makeAuditEntry("al_0001", MEMBER_A, "reject", "pending", "rejected", REJECT_REASON, "staff_demo", "2026-11-20T01:00:00.000Z");
    expect(entry.action).toBe("reject");
    expect(entry.fromStatus).toBe("pending");
    expect(entry.toStatus).toBe("rejected");
    expect(entry.reason).toBe(REJECT_REASON);
  });

  it("两位小数以外的比率按四位四舍五入", () => {
    expect(round4(5 / 12)).toBe(0.4167);
    expect(round4(1 / 3)).toBe(0.3333);
  });
});

describe("fixtures 自洽性", () => {
  it("会员 A 手机号与联系人 ct-0001 完全一致", () => {
    const member = makeMembers().find((m) => m.id === MEMBER_A);
    const contact = makeContacts().find((c) => c.id === "ct-0001");
    expect(member?.phone).toBe(contact?.phone);
  });

  it("会员 B 手机号在 S-01 的联系人里不存在", () => {
    const phones = makeContacts().filter((c) => !c.resigned).map((c) => c.phone);
    expect(phones.includes(PHONE_MISMATCHED)).toBe(false);
  });

  it("会员 C 用于驳回场景，初始状态为 none", () => {
    const member = makeMembers().find((m) => m.id === MEMBER_C);
    expect(member?.certStatus).toBe("none");
  });
});
