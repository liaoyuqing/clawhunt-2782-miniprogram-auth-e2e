/**
 * AC1 · 小程序端认证申请：匹配与不匹配两条路径的状态断言。
 *
 * 驱动方式：miniprogram-automator 的 automator.connect({ wsEndpoint }) 连上已启动、
 * 已开启自动化端口的微信开发者工具实例（原因见 tests/e2e/helpers/automator-env.ts 顶部注释）。
 * 两条路径走同一套页面与校验逻辑，只通过入口参数 case 预填场景，不绕过任何判定。
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  connectMiniProgram,
  resetStore,
  tap,
  fill,
  dataOf,
  textOf,
  waitForData,
  quit,
  type MiniProgram
} from "../helpers/automator-env";
import { PHONE_MATCHED } from "../../fixtures/auth-fixtures";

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
  await waitForData(mp, "stage", "authorize");
  await tap(mp, "#authorize");
  await waitForData(mp, "stage", "company");
  await tap(mp, "#pick-co-0001");
  await waitForData(mp, "stage", "form");
  await fill(mp, "#position", "招商主管");
  await tap(mp, "#submit-auth");
  await waitForData(mp, "stage", "pending");
}

describe("AC1 小程序端认证申请状态（miniprogram-automator connect）", () => {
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
    // 同一份数据仓此时已分别写入 mm-0001（pending）与 mm-0002（pending_manual）
    await mp.reLaunch("/pages/mine/index?member_id=mm-0001");
    await waitForData(mp, "status", "pending");
    expect(String(await textOf(mp, "#status-badge"))).toBe("审核中");

    await mp.reLaunch("/pages/mine/index?member_id=mm-0002");
    await waitForData(mp, "status", "pending_manual");
    expect(String(await textOf(mp, "#status-badge"))).toBe("待人工核对");
  });
});
