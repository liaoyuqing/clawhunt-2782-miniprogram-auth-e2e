/**
 * pages/auth/index —— 会员认证申请。
 *
 * 入口参数（README 公开说明）：
 *   case  = matched | mismatch | rejected   选择哪条前置场景（默认 matched）
 *   stage = authorize | company | form | pending | rejected
 *           页面自动把前面的用户动作按同一批 handler 重放一遍，仅用于让截图停在指定阶段；
 *           校验与状态判定完全走 decideApply，不因为带了 stage 就跳过判定。
 *
 * 数据来源：utils/api.ts（同一份 mock 路由器）。手机号来自 utils/phone-auth.ts 的桩。
 */
import { applyAuth, getMyCert, rejectCert, searchCompanies } from "../../utils/api";
import { getPhoneNumber } from "../../utils/phone-auth";
import { PHONE_MATCHED, PHONE_MISMATCHED, REJECT_REASON } from "../../shared/data/seed";

type Stage = "authorize" | "company" | "form" | "pending" | "rejected";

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

const DEFAULT_COMPANY_KEYWORD = "示例乙";

/** 页面定义：导出给无 GUI 的页面逻辑快照自检复用；运行时注册仍靠下面的 Page() 调用。 */
export const authPageDefinition: MpPageDefinition = {
  data: {
    caseType: "matched",
    caseLabel: CASES.matched.label,
    memberId: "mm-0001",
    stage: "authorize" as Stage,
    phoneMasked: "",
    phone: "",
    authMode: "",
    keyword: DEFAULT_COMPANY_KEYWORD,
    companies: [] as Array<{ id: string; name: string }>,
    selectedCompanyId: "",
    selectedCompanyName: "",
    position: "",
    submitting: false,
    resultStatus: "",
    resultTip: "",
    errorMsg: "",
    rejectReasonInView: "",
    coverageText: "",
    steps: [
      { key: "authorize", label: "授权手机号" },
      { key: "company", label: "选择企业" },
      { key: "form", label: "填写职务" },
      { key: "done", label: "提交审核" }
    ]
  },

  onLoad(query: Record<string, string | undefined>) {
    const caseType = query.case && CASES[query.case] ? query.case : "matched";
    const config = CASES[caseType] ?? CASES.matched;
    const stage = (query.stage ?? "authorize") as Stage;
    this.setData({
      caseType,
      caseLabel: config.label,
      memberId: config.memberId
    });

    // rejected 场景需要先有「提交→驳回」这两步真实迁移，才能展示驳回原因
    if (caseType === "rejected") {
      this.bootstrapRejected(config);
    }

    this.replayTo(stage);
  },

  /** rejected 场景前置：真实走一遍提交与驳回，状态由状态机算出。 */
  bootstrapRejected(config: CaseConfig) {
    applyAuth({
      memberId: config.memberId,
      companyId: "co-0001",
      position: "招商专员",
      phone: PHONE_MATCHED
    });
    rejectCert(config.memberId, REJECT_REASON);
    const res = getMyCert(config.memberId);
    this.setData({
      rejectReasonInView: res.body.cert?.rejectReason ?? "",
      selectedCompanyName: res.body.cert?.companyName ?? "示例乙科技有限公司（虚构）"
    });
  },

  /** 按 stage 重放前面的用户动作（同一批 handler，不绕过校验）。 */
  replayTo(stage: Stage) {
    if (stage === "authorize") return;
    this.onAuthorize();
    if (stage === "company") return;
    this.onSelectCompany({ currentTarget: { dataset: { id: "co-0001", name: "示例乙科技有限公司（虚构）" } } } as never);
    if (stage === "form") return;
    this.onPositionInput({ detail: { value: "招商主管" } } as never);
    if (stage === "rejected") return;
    this.onSubmit();
  },

  /** 第一步：手机号授权（桩返回固定虚构号码）。 */
  onAuthorize() {
    const config = CASES[this.data.caseType] ?? CASES.matched;
    const auth = getPhoneNumber(config.matched);
    const phone = auth.phone;
    this.setData({
      phone,
      authMode: "测试桩（固定虚构号码）",
      phoneMasked: phone.slice(0, 3) + "****" + phone.slice(7),
      stage: "company",
      errorMsg: ""
    });
    this.onSearch();
  },

  /** 第二步：搜索企业。 */
  onSearch() {
    const res = searchCompanies(this.data.keyword);
    this.setData({ companies: res.body.rows ?? [] });
  },

  onKeywordInput(e: { detail: { value: string } }) {
    this.setData({ keyword: e.detail.value });
    this.onSearch();
  },

  onSelectCompany(e: { currentTarget: { dataset: { id: string; name: string } } }) {
    const { id, name } = e.currentTarget.dataset;
    this.setData({
      selectedCompanyId: id,
      selectedCompanyName: name,
      stage: "form"
    });
  },

  onPositionInput(e: { detail: { value: string } }) {
    this.setData({ position: e.detail.value });
  },

  /** 第三步：提交。状态由 decideApply 算出，页面只负责展示。 */
  onSubmit() {
    if (this.data.submitting) return;
    this.setData({ submitting: true, errorMsg: "" });
    const res = applyAuth({
      memberId: this.data.memberId,
      companyId: this.data.selectedCompanyId,
      position: this.data.position,
      phone: this.data.phone
    });
    if (!res.body.ok) {
      this.setData({
        submitting: false,
        errorMsg: this.errorText(res.body.errorCode ?? ""),
        stage: "form"
      });
      return;
    }
    const status = res.body.status ?? "";
    this.setData({
      submitting: false,
      stage: "pending",
      resultStatus: status,
      resultTip:
        status === "pending_manual"
          ? "已提交人工核对，预计 2 个工作日，请留意「我的」页状态"
          : "审核中，预计 1 个工作日"
    });
    wx.showToast({ title: "已提交", icon: "success" });
  },

  errorText(code: string): string {
    const map: Record<string, string> = {
      PHONE_INVALID: "手机号格式不正确，请重新授权",
      POSITION_REQUIRED: "请填写你在该企业的职务",
      COMPANY_NOT_FOUND: "请选择要认证的企业",
      STATUS_NOT_APPLICABLE: "当前状态不可重复提交",
      MEMBER_NOT_FOUND: "会员信息不存在，请重新登录"
    };
    return map[code] ?? "提交失败，请稍后重试";
  },

  goMine() {
    wx.redirectTo({ url: "/pages/mine/index?member_id=" + this.data.memberId });
  },

  goConsole() {
    wx.navigateTo({ url: "/pages/console/certifications/index" });
  }
};


export const pageDefinition = authPageDefinition;

Page(authPageDefinition);