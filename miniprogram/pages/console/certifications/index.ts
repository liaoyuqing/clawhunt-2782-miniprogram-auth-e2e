/**
 * pages/console/certifications/index —— 员工工作台：认证审核。
 *
 * 入口参数（README 公开说明）：status = pending | pending_manual | certified | rejected
 * 审核动作走同一套接口（/api/crm/certifications/:id/approve|reject），不做前端伪通过。
 */
import { approveCert, getCoverage, listCertifications, rejectCert } from "../../../utils/api";
import { REJECT_REASON, SITE_ID } from "../../../shared/data/seed";

Page({
  data: {
    statusFilter: "pending",
    rows: [] as Array<Record<string, string>>,
    filteredRows: [] as Array<Record<string, string>>,
    coverage: { certified: 0, total: 0, rate: 0, resignedExcluded: 0 },
    coverageText: "",
    rejectReason: REJECT_REASON,
    actionTip: "",
    statusText: {
      pending: "审核中",
      pending_manual: "待人工核对",
      certified: "已认证",
      rejected: "已驳回"
    } as Record<string, string>
  },

  onLoad(query: Record<string, string | undefined>) {
    const statusFilter = query.status || "pending";
    this.setData({ statusFilter });
    this.refresh();
  },

  refresh() {
    const res = listCertifications(this.data.statusFilter);
    const rows = (res.body.rows ?? []).map((r) => ({ ...r, appliedAtText: r.appliedAt ?? "" })) as unknown as Array<Record<string, string>>;
    const cov = getCoverage(SITE_ID);
    this.setData({
      rows,
      coverage: {
        certified: cov.body.certified,
        total: cov.body.total,
        rate: cov.body.rate,
        resignedExcluded: cov.body.resignedExcluded ?? 0
      },
      coverageText: cov.body.certified + " / " + cov.body.total + " = " + String(cov.body.rate)
    });
  },

  onApprove(e: { currentTarget: { dataset: { memberid: string } } }) {
    const memberId = e.currentTarget.dataset.memberid;
    const res = approveCert(memberId);
    this.setData({ actionTip: res.body.ok ? "已审核通过：" + memberId : "审核失败：" + (res.body.errorCode ?? "") });
    this.refresh();
  },

  onReject(e: { currentTarget: { dataset: { memberid: string } } }) {
    const memberId = e.currentTarget.dataset.memberid;
    const res = rejectCert(memberId, this.data.rejectReason);
    this.setData({ actionTip: res.body.ok ? "已驳回：" + memberId : "驳回失败：" + (res.body.errorCode ?? "") });
    this.refresh();
  },

  onReasonInput(e: { detail: { value: string } }) {
    this.setData({ rejectReason: e.detail.value });
  }
});
