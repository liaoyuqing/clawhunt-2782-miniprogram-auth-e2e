/**
 * pages/mine/index —— 会员「我的」页：展示认证状态、驳回原因与重新提交入口。
 *
 * 入口参数（README 公开说明）：
 *   member_id = 会员 id（默认 mm-0001）
 *   case      = matched | mismatch | rejected（仅用于切换展示口径，不影响判定）
 *   stage     = pending | certified | rejected  自动推进到该状态，供截图取证
 */
import { applyAuth, approveCert, getCoverage, getMyCert, rejectCert, resubmitCert } from "../../utils/api";
import { PHONE_MATCHED, PHONE_MISMATCHED } from "../../shared/data/seed";

interface CaseConfig {
  memberId: string;
  matched: boolean;
  label: string;
}

const CASES: Record<string, CaseConfig> = {
  matched: { memberId: "mm-0001", matched: true, label: "手机号与企业联系人匹配" },
  mismatch: { memberId: "mm-0002", matched: false, label: "手机号与企业联系人不匹配" },
  rejected: { memberId: "mm-0003", matched: true, label: "员工驳回后重新提交" }
};

const STATUS_TEXT: Record<string, string> = {
  none: "未认证",
  pending: "审核中",
  pending_manual: "待人工核对",
  certified: "已认证",
  rejected: "已驳回"
};

const STATUS_TIP: Record<string, string> = {
  none: "尚未提交企业认证，去「会员认证」发起申请。",
  pending: "审核中，预计 1 个工作日",
  pending_manual: "手机号与企业联系人未匹配，已转人工核对，预计 2 个工作日",
  certified: "认证已完成，可参与资源对接与商机流转",
  rejected: "审核未通过，请按下方原因修改后重新提交"
};

/** 页面定义：导出给无 GUI 的页面逻辑快照自检复用；运行时注册仍靠下面的 Page() 调用。 */
export const pageDefinition: MpPageDefinition = {
  data: {
    memberId: "mm-0001",
    caseType: "matched",
    caseLabel: "",
    status: "none",
    statusText: "未认证",
    statusTip: "",
    badgeClass: "badge-pending",
    companyName: "",
    position: "",
    certifiedAt: "",
    rejectReason: "",
    canResubmit: false,
    resubmitting: false,
    resubmitTip: ""
  },

  onLoad(query: Record<string, string | undefined>) {
    const caseType = query.case && CASES[query.case] ? query.case : "matched";
    const config = CASES[caseType] ?? CASES.matched;
    const memberId = query.member_id || config.memberId;
    this.setData({ memberId, caseType, caseLabel: config.label });
    if (query.stage) this.advanceTo(query.stage, config.matched);
    this.refresh();
  },

  /**
   * 按 stage 推进到指定状态：调用的全是真实接口与状态机迁移
   * （apply → approve / reject），不直接改写 data，也不绕过判定。
   */
  advanceTo(stage: string, matched: boolean) {
    const memberId = this.data.memberId;
    if (stage === "pending" || stage === "pending_manual" || stage === "certified" || stage === "rejected") {
      applyAuth({
        memberId,
        companyId: "co-0001",
        position: "招商主管",
        phone: matched ? PHONE_MATCHED : PHONE_MISMATCHED
      });
    }
    if (stage === "certified") {
      approveCert(memberId);
    }
    if (stage === "rejected") {
      rejectCert(memberId, "职务与在职信息不符");
    }
  },

  onShow() {
    this.refresh();
  },

  refresh() {
    const res = getMyCert(this.data.memberId);
    const cert = res.body.cert;
    if (!cert) return;
    this.setData({
      status: cert.status,
      statusText: STATUS_TEXT[cert.status] ?? cert.status,
      statusTip: STATUS_TIP[cert.status] ?? "",
      badgeClass:
        cert.status === "certified"
          ? "badge-certified"
          : cert.status === "rejected"
            ? "badge-rejected"
            : cert.status === "pending_manual"
              ? "badge-manual"
              : "badge-pending",
      companyName: cert.companyName ?? "",
      position: cert.position ?? "",
      certifiedAt: cert.certifiedAt ?? "",
      rejectReason: cert.rejectReason ?? "",
      canResubmit: cert.canResubmit
    });
  },

  /** 驳回后重新提交：状态由状态机拉回 pending，原因清空。 */
  onResubmit() {
    if (this.data.resubmitting) return;
    this.setData({ resubmitting: true, resubmitTip: "" });
    // 原样提交会员填写过的职务；没有就留空，交给服务端沿用申请时记录的值（不替会员编造职务）
    const res = resubmitCert(this.data.memberId, this.data.position);
    if (!res.body.ok) {
      this.setData({ resubmitting: false, resubmitTip: "重新提交失败，请稍后再试" });
      return;
    }
    this.setData({ resubmitting: false, resubmitTip: "已重新提交，等待员工审核" });
    this.refresh();
    wx.showToast({ title: "已重新提交", icon: "success" });
  },

  goAuth() {
    wx.redirectTo({ url: "/pages/auth/index?case=" + this.data.caseType });
  }
};

Page(pageDefinition);