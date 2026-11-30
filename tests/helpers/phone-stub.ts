/**
 * 手机号授权桩：替代 wx.getPhoneNumber 的加密回调。
 * 测试环境不使用任何真实号码，只返回固定的虚构号码。
 */
import { PHONE_MATCHED, PHONE_MISMATCHED } from "../fixtures/auth-fixtures";

export interface PhoneAuthResult {
  /** 与 wx.getPhoneNumber 成功回调等价的明文号码（测试桩解密结果） */
  phoneNumber: string;
  /** 换票凭据，桩里用固定假值，仅用于断言调用发生过 */
  code: string;
  /** 是否走到了用户拒绝分支 */
  denied: boolean;
}

export interface PhoneStubOptions {
  /** 指定返回值；不传时按 case 取固定号码 */
  phone?: string;
  /** 模拟用户拒绝授权 */
  deny?: boolean;
}

const STUB_CODE = "stub-code-not-a-real-credential";

/** 固定号码来源：匹配用例 13900000000，不匹配用例 13900000001（均为构造数据）。 */
export function phoneForCase(matched: boolean): string {
  return matched ? PHONE_MATCHED : PHONE_MISMATCHED;
}

/**
 * 生成授权结果。真实小程序里这一步由微信返回加密数据、后端解密；
 * 本工程在没有 appid 密钥的前提下用桩顶替，README 已写明该对接点。
 */
export function makePhoneStub(options: PhoneStubOptions = {}): PhoneAuthResult {
  const phoneNumber = options.phone ?? PHONE_MATCHED;
  return {
    phoneNumber,
    code: STUB_CODE,
    denied: options.deny === true
  };
}

/** 供用例校验桩返回值只可能是两个虚构号码之一。 */
export function isStubPhone(phone: string): boolean {
  return phone === PHONE_MATCHED || phone === PHONE_MISMATCHED;
}

/** 记录调用次数的桩工厂，便于断言「授权按钮确实被点过一次」。 */
export function createCountingStub(options: PhoneStubOptions = {}): {
  call: () => PhoneAuthResult;
  calls: () => number;
} {
  let count = 0;
  return {
    call: () => {
      count += 1;
      return makePhoneStub(options);
    },
    calls: () => count
  };
}