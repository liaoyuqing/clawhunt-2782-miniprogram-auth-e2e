/**
 * 前置数据（虚构）：会员 A 手机号与企业联系人匹配，会员 B 手机号不匹配。
 * 站点 S-01 构造 12 个有效联系人，其中 5 个已认证 → 覆盖率 5/12 = 0.4167。
 */
import type { Company, Contact, Member } from "../src/auth/types";

export const SITE_ID = "S-01";
export const COMPANY_A = "co-0001";
export const COMPANY_B = "co-0002";
export const MEMBER_A = "mm-0001";
export const MEMBER_B = "mm-0002";
export const MEMBER_C = "mm-0003";

export const PHONE_MATCHED = "13900000000";
export const PHONE_MISMATCHED = "13900000001";

/** 员工驳回时填写的原因原文，会员端「我的」页必须原样展示。 */
export const REJECT_REASON = "职务与在职信息不符";

export const companies: Company[] = [
  { id: COMPANY_A, siteId: SITE_ID, name: "示例乙科技有限公司（虚构）", pinyinInitials: "slykj" },
  { id: COMPANY_B, siteId: SITE_ID, name: "示例丙供应链有限公司（虚构）", pinyinInitials: "slcgyl" },
  { id: "co-0003", siteId: SITE_ID, name: "示例丁智能装备有限公司（虚构）", pinyinInitials: "sldznzb" }
];

/** 会员 A 手机号与 COMPANY_A 的联系人 ct-0001 一致；会员 B 手机号无对应联系人。 */
export function makeMembers(): Member[] {
  return [
    {
      id: MEMBER_A,
      siteId: SITE_ID,
      displayName: "会员甲（虚构）",
      phone: PHONE_MATCHED,
      certStatus: "none",
      companyId: null,
      position: null,
      rejectReason: null,
      certifiedAt: null,
      appliedAt: null
    },
    {
      id: MEMBER_B,
      siteId: SITE_ID,
      displayName: "会员乙（虚构）",
      phone: PHONE_MISMATCHED,
      certStatus: "none",
      companyId: null,
      position: null,
      rejectReason: null,
      certifiedAt: null,
      appliedAt: null
    },
    {
      id: MEMBER_C,
      siteId: SITE_ID,
      displayName: "会员丙（虚构）",
      phone: PHONE_MATCHED,
      certStatus: "none",
      companyId: null,
      position: null,
      rejectReason: null,
      certifiedAt: null,
      appliedAt: null
    }
  ];
}

const CERTIFIED_AT = "2026-10-01T02:00:00.000Z";

/**
 * S-01：ct-0001..ct-0012 为有效联系人（12 个），其中 ct-0002..ct-0006 已认证（5 个）；
 * ct-0013..ct-0015 已注销，只用于验证分母口径（不计入 total）。
 */
export function makeContacts(): Contact[] {
  return [
    { id: "ct-0001", siteId: SITE_ID, companyId: COMPANY_A, phone: PHONE_MATCHED, displayName: "联系人甲（虚构）", certified: false, certifiedAt: null, memberId: null, resigned: false },
    { id: "ct-0002", siteId: SITE_ID, companyId: COMPANY_A, phone: "13900000039", displayName: "联系人乙（虚构）", certified: true, certifiedAt: CERTIFIED_AT, memberId: "mm-9002", resigned: false },
    { id: "ct-0003", siteId: SITE_ID, companyId: COMPANY_A, phone: "13900000038", displayName: "联系人丙（虚构）", certified: true, certifiedAt: CERTIFIED_AT, memberId: "mm-9003", resigned: false },
    { id: "ct-0004", siteId: SITE_ID, companyId: COMPANY_B, phone: "13900000037", displayName: "联系人丁（虚构）", certified: true, certifiedAt: CERTIFIED_AT, memberId: "mm-9004", resigned: false },
    { id: "ct-0005", siteId: SITE_ID, companyId: COMPANY_B, phone: "13900000036", displayName: "联系人戊（虚构）", certified: true, certifiedAt: CERTIFIED_AT, memberId: "mm-9005", resigned: false },
    { id: "ct-0006", siteId: SITE_ID, companyId: COMPANY_B, phone: "13900000035", displayName: "联系人己（虚构）", certified: true, certifiedAt: CERTIFIED_AT, memberId: "mm-9006", resigned: false },
    { id: "ct-0007", siteId: SITE_ID, companyId: "co-0003", phone: "13900000034", displayName: "联系人庚（虚构）", certified: false, certifiedAt: null, memberId: null, resigned: false },
    { id: "ct-0008", siteId: SITE_ID, companyId: "co-0003", phone: "13900000033", displayName: "联系人辛（虚构）", certified: false, certifiedAt: null, memberId: null, resigned: false },
    { id: "ct-0009", siteId: SITE_ID, companyId: "co-0003", phone: "13900000032", displayName: "联系人壬（虚构）", certified: false, certifiedAt: null, memberId: null, resigned: false },
    { id: "ct-0010", siteId: SITE_ID, companyId: "co-0003", phone: "13900000031", displayName: "联系人癸（虚构）", certified: false, certifiedAt: null, memberId: null, resigned: false },
    { id: "ct-0011", siteId: SITE_ID, companyId: COMPANY_A, phone: "13900000030", displayName: "联系人子（虚构）", certified: false, certifiedAt: null, memberId: null, resigned: false },
    { id: "ct-0012", siteId: SITE_ID, companyId: COMPANY_A, phone: "13900000029", displayName: "联系人丑（虚构）", certified: false, certifiedAt: null, memberId: null, resigned: false },
    { id: "ct-0013", siteId: SITE_ID, companyId: COMPANY_A, phone: "13900000028", displayName: "已注销甲（虚构）", certified: false, certifiedAt: null, memberId: null, resigned: true },
    { id: "ct-0014", siteId: SITE_ID, companyId: COMPANY_B, phone: "13900000027", displayName: "已注销乙（虚构）", certified: false, certifiedAt: null, memberId: null, resigned: true },
    { id: "ct-0015", siteId: SITE_ID, companyId: "co-0003", phone: "13900000026", displayName: "已注销丙（虚构）", certified: false, certifiedAt: null, memberId: null, resigned: true }
  ];
}

/** 手算基准，用例直接比对这组常数。 */
export const EXPECTED_COVERAGE = {
  certified: 5,
  total: 12,
  rate: 0.4167,
  resignedExcluded: 3
} as const;
