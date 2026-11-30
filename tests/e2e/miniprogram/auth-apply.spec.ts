/**
 * AC1 · 小程序端认证申请：匹配、不匹配、以及 pending → certified 主流程。
 *
 * 驱动方式：miniprogram-automator 的 automator.connect({ wsEndpoint }) 连上已启动、
 * 已开启自动化端口的微信开发者工具实例（原因见 tests/e2e/helpers/automator-env.ts 顶部注释）。
 * 四条用例走同一套页面与校验逻辑，只通过入口参数预填场景，不绕过任何判定。
 *
 * 第 4 条「pending → certified」把主验收链自己走完：提交 → 「我的」页 pending →
 * 工作台点通过 → 重新进入「我的」页 certified，并断言认证企业全名与认证时间都已落值。
 */
import { describe, it, expect, beforeAll, beforeEach, afterAll } from "vitest";
import {
  connectMiniProgram,
  resetStore,
  tap,
  fill,
  dataOf,
  textOf,
  waitForData,
  waitForText,
  quit,
  type MiniProgram
} from "../helpers/automator-env";
import { PHONE_MATCHED, COMPANY_A } from "../../fixtures/auth-fixtures";
import { companies } from "../../fixtures/auth-fixtures";

const COMPANY_A_NAME = companies.find((c) => c.id === COMPANY_A)!.name;

let mp: MiniProgram;

beforeAll(async () => {
  mp = await connectMiniProgram();
});

afterAll(async () => {
  if (mp) await quit(mp);
});

/** 从授权页一路提交到出结果：所有操作都是真实事件，不绕过判定。 */
async function submitFromAuthorize(caseType: "matched" | "mismatch"): Promise<void> {
  await mp.reLaunch("/pages/auth/index?case=" + caseType);
  await waitForData(mp, "stage", "authorize", { page: "pages/auth/index" });
  await tap(mp, "#authorize");
  await waitForData(mp, "stage", "company", { page: "pages/auth/index" });
  await tap(mp, "#pick-co-0001");
  await waitForData(mp, "stage", "form", { page: "pages/auth/index" });
  await fill(mp, "#position", "招商主管");
  await tap(mp, "#submit-auth");
  await waitForData(mp, "stage", "pending", { page: "pages/auth/index" });
}

describe("AC1 小程序端认证申请状态（miniprogram-automator connect）", () => {
  // 用例之间共享同一个数据仓，每条开头都重置，避免上一条留下的 pending/certified 影响下一条
  beforeEach(async () => {
    await resetStore(mp);
  });

  it("matched：授权→选企业→填职务→提交后进入 pending", async () => {
    await resetStore(mp);
    await submitFromAuthorize("matched");
    expect(await dataOf(mp, "stage")).toBe("pending");
    expect(await dataOf(mp, "resultStatus")).toBe("pending");
    expect(String(await dataOf(mp, "resultTip"))).toContain("审核中");
    // 授权桩返回号码与构造联系人 ct-0001 同号；掩码由同一号码按 3+4+4 规则渲染
    expect(await dataOf(mp, "phone")).toBe(PHONE_MATCHED);
    expect(String(await textOf(mp, "#phone-masked"))).toBe("139****0000");
  });

  it("mismatch：提交后进入 pending_manual，标记人工核对", async () => {
    await submitFromAuthorize("mismatch");
    expect(await dataOf(mp, "stage")).toBe("pending");
    expect(await dataOf(mp, "resultStatus")).toBe("pending_manual");
    expect(String(await dataOf(mp, "resultTip"))).toContain("人工核对");
  });

  it("跨页读真实状态：两个会员的「我的」页状态与徽标一致", async () => {
    // 两个会员都要先提交，各自的申请才会落进数据仓（每条用例开头已重置过数据仓）
    await submitFromAuthorize("matched");
    await submitFromAuthorize("mismatch");
    // 同一份数据仓此时已分别写入 mm-0001（pending）与 mm-0002（pending_manual）
    await mp.reLaunch("/pages/mine/index?member_id=mm-0001");
    await waitForData(mp, "status", "pending", { page: "pages/mine/index" });
    expect(String(await textOf(mp, "#status-badge"))).toBe("审核中");

    await mp.reLaunch("/pages/mine/index?member_id=mm-0002");
    await waitForData(mp, "status", "pending_manual", { page: "pages/mine/index" });
    expect(String(await textOf(mp, "#status-badge"))).toBe("待人工核对");
  });

  it("pending → certified：重新进入「我的」页显示认证企业与认证时间", async () => {
    await resetStore(mp);
    await submitFromAuthorize("matched");

    // 第一阶段：审核中。申请已绑定企业（companyName 有值），但认证时间尚未写入，
    // 以 certifiedAt 是否落值区分「审核中」与「已认证」，而不是靠元素是否存在去猜。
    await mp.reLaunch("/pages/mine/index?member_id=mm-0001");
    await waitForData(mp, "status", "pending", { page: "pages/mine/index" });
    expect(String(await textOf(mp, "#status-badge"))).toBe("审核中");
    expect(String(await dataOf(mp, "certifiedAt"))).toBe("");
    expect(String(await textOf(mp, "#certified-at"))).toBe("未写入");

    // 第二阶段：员工在工作台点通过（走真实接口 /api/crm/certifications/:id/approve）。
    await mp.reLaunch("/pages/console/certifications/index?status=pending");
    await waitForData(mp, "statusFilter", "pending", { page: "pages/console/certifications/index" });
    await tap(mp, "#approve-mm-0001");
    // 回执文案形如「已审核通过：mm-0001」，按子串等待，再断言包含审批结果
    await waitForText(mp, "#action-tip", "已审核通过");
    expect(String(await dataOf(mp, "actionTip"))).toContain("已审核通过：mm-0001");

    // 第三阶段：重新进入「我的」页，认证企业与认证时间都必须落值。
    await mp.reLaunch("/pages/mine/index?member_id=mm-0001");
    await waitForData(mp, "status", "certified", { page: "pages/mine/index" });
    expect(String(await textOf(mp, "#status-badge"))).toBe("已认证");
    expect(String(await textOf(mp, "#company-name"))).toBe(COMPANY_A_NAME);
    const certifiedAt = String(await textOf(mp, "#certified-at"));
    expect(certifiedAt).not.toBe("未写入");
    expect(certifiedAt.length).toBeGreaterThanOrEqual(10);
  });
});