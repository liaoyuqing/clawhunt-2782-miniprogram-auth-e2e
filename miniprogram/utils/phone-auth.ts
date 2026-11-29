/**
 * 手机号授权桩（小程序侧）。
 *
 * 真实链路：wx.getPhoneNumber 拿到加密数据 → 后端解密 → 返回明文号码。
 * 测试环境没有 appid 密钥，也没有真实用户，因此这里直接返回固定的虚构号码。
 * 页面仍然调用同一套「授权结果 → 提交」路径，只是把取号那一步换成桩。
 * 对接点：替换本文件里 getPhoneNumber() 的实现即可，页面无需改动。
 */
import { PHONE_MATCHED, PHONE_MISMATCHED } from "../shared/data/seed";

export interface PhoneAuthResult {
  ok: boolean;
  phone: string;
  /** 桩标记，页面会把它显示在「授权方式」一栏，避免看起来像真实授权 */
  mode: "stub";
}

/** 按场景取固定虚构号码。 */
export function getPhoneNumber(matched: boolean): PhoneAuthResult {
  return {
    ok: true,
    phone: matched ? PHONE_MATCHED : PHONE_MISMATCHED,
    mode: "stub"
  };
}
