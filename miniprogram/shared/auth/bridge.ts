/**
 * 小程序运行时的状态机桥：把纯函数状态机挂到 getApp() 上，供自动化用例在同一进程里直接读真实判定结果。
 *
 * 为什么需要它：自动化工具在个别版本的运行时里对页面 data 的透传不完整，读到的可能是空对象；
 * 而页面自己的 handler 一定跑在这份真实状态机上。用例通过桥读到的就是页面刚刚算出来的结果，
 * 不是另起一份实现，因此断言口径与页面完全一致。纯函数本体只在 src/auth/state.ts 一处。
 */
import * as state from "./state";
import type { ApplyContextLike, ApplyInput, CertStatus, Member } from "./types";

export interface AuthBridge {
  /** 走同一套 decideApply，返回页面上会显示的状态与提示需要的判定结果 */
  decide(input: ApplyInput, ctx: ApplyContextLike): ReturnType<typeof state.decideApply>;
  /** 会员当前状态（由页面 handler 写入的真实状态） */
  statusOf(memberId: string, members: readonly Member[]): CertStatus | "missing";
  /** 覆盖率：与页面展示同源 */
  coverage(siteId: string, contacts: readonly ApplyContextLike["contacts"][number][]): ReturnType<typeof state.computeCoverage>;
  /** 手机号归一与格式校验 */
  normalizePhone(raw: string): string;
  isValidPhone(raw: string): boolean;
}

export const authBridge: AuthBridge = {
  decide: state.decideApply,
  statusOf(memberId, members) {
    const hit = members.find((m) => m.id === memberId);
    return hit ? hit.certStatus : "missing";
  },
  coverage: state.computeCoverage,
  normalizePhone: state.normalizePhone,
  isValidPhone: state.isValidPhone
};
