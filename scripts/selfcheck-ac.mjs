/**
 * scripts/selfcheck-ac.mjs —— 不装依赖、不开开发者工具、不联网的确定性自检：
 * 直接 import 仓库里被页面与 mock server 共用的同一份判定代码（src/auth/state.ts），
 * 逐条跑 AC1~AC4 的判据，并把四张截图的 PNG 头部尺寸读出来核对。
 *
 * 用法：node scripts/selfcheck-ac.mjs      （Node >= 22 原生剥离 TypeScript 类型）
 * 退出码：全部判据 PASS 为 0，任一 FAIL 为 1。输出即证据，可直接落 logs/。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildCertView, computeCoverage, decideApply, isValidPhone, normalizePhone,
  reduceApprove, reduceReject, reduceResubmit, round4, searchCompanies
} from '../src/auth/state.ts';
import {
  COMPANY_A, EXPECTED_COVERAGE, PHONE_MATCHED, PHONE_MISMATCHED, REJECT_REASON, SITE_ID,
  companies, makeContacts, makeMembers
} from '../mock/seed.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rows = [];
let failed = 0;
function check(ac, item, expected, actual) {
  const pass = JSON.stringify(expected) === JSON.stringify(actual);
  if (!pass) failed += 1;
  rows.push([ac, item, String(expected), String(actual), pass ? 'PASS' : 'FAIL']);
}
const ctx = () => ({ members: makeMembers(), companies, contacts: makeContacts() });

// ---- AC1：匹配 / 不匹配两条路径 + 输入校验 ----
check('AC1', '手机号归一去掉分隔符', '13900000000', normalizePhone(' 139-0000-0000 '));
check('AC1', '手机号格式合法', true, isValidPhone('13900000000'));
check('AC1', '手机号位数不足判非法', false, isValidPhone('1390000000'));
const hit = decideApply({ memberId: 'mm-0001', phone: PHONE_MATCHED, companyId: COMPANY_A, position: '行政主管' }, ctx());
check('AC1', '匹配路径 status', 'pending', hit.status);
check('AC1', '匹配路径 命中联系人', 'ct-0001', hit.matchedContactId);
check('AC1', '匹配路径 不转人工', false, hit.requiresManualReview);
const miss = decideApply({ memberId: 'mm-0002', phone: PHONE_MISMATCHED, companyId: COMPANY_A, position: '行政主管' }, ctx());
check('AC1', '不匹配路径 status', 'pending_manual', miss.status);
check('AC1', '不匹配路径 人工码', 'PHONE_MISMATCH', miss.manualReviewCode);
const boundCtx = ctx();
boundCtx.contacts = boundCtx.contacts.map((c) => c.id === 'ct-0001' ? { ...c, memberId: 'mm-9001' } : c);
const taken = decideApply({ memberId: 'mm-0001', phone: PHONE_MATCHED, companyId: COMPANY_A, position: '行政主管' }, boundCtx);
check('AC1', '手机号已被他人绑定 status', 'pending_manual', taken.status);
check('AC1', '手机号已被他人绑定 人工码', 'CONTACT_TAKEN', taken.manualReviewCode);
check('AC1', '职务为空拒绝', 'POSITION_REQUIRED', decideApply({ memberId: 'mm-0001', phone: PHONE_MATCHED, companyId: COMPANY_A, position: '  ' }, ctx()).errorCode);
check('AC1', '企业不存在拒绝', 'COMPANY_NOT_FOUND', decideApply({ memberId: 'mm-0001', phone: PHONE_MATCHED, companyId: 'co-none', position: 'x' }, ctx()).errorCode);
check('AC1', '手机号非法拒绝', 'PHONE_INVALID', decideApply({ memberId: 'mm-0001', phone: '139', companyId: COMPANY_A, position: 'x' }, ctx()).errorCode);
check('AC1', '企业搜索按名称命中', 1, searchCompanies(companies, '示例乙').length);
check('AC1', '企业搜索按拼音首字母命中', 1, searchCompanies(companies, 'sly').length);
check('AC1', 'pending 可审核通过', 'certified', reduceApprove('pending'));
check('AC1', 'pending_manual 可审核通过', 'certified', reduceApprove('pending_manual'));

// ---- AC2：驳回原因原样回显、可重新提交 ----
check('AC2', '驳回迁移', 'rejected', reduceReject('pending', REJECT_REASON));
let emptyReasonThrew = false;
try { reduceReject('pending', '   '); } catch { emptyReasonThrew = true; }
check('AC2', '驳回原因为空被拒', true, emptyReasonThrew);
check('AC2', '重新提交回到 pending', 'pending', reduceResubmit('rejected'));
let badResubmitThrew = false;
try { reduceResubmit('certified'); } catch { badResubmitThrew = true; }
check('AC2', '非驳回状态不可重新提交', true, badResubmitThrew);
const rejectedMember = { ...makeMembers()[0], certStatus: 'rejected', rejectReason: REJECT_REASON, companyId: COMPANY_A };
const rejectedView = buildCertView(rejectedMember, companies, makeContacts());
check('AC2', '我的页驳回原因原样回显', REJECT_REASON, rejectedView.rejectReason);
check('AC2', '我的页可重新提交', true, rejectedView.canResubmit);
const pendingView = buildCertView({ ...makeMembers()[0], certStatus: 'pending' }, companies, makeContacts());
check('AC2', 'pending 不展示驳回原因', null, pendingView.rejectReason);

// ---- AC3：覆盖率口径与精度 ----
const cov0 = computeCoverage(SITE_ID, makeContacts());
check('AC3', '覆盖分子 certified', EXPECTED_COVERAGE.certified, cov0.certified);
check('AC3', '覆盖分母 total（排除已注销）', EXPECTED_COVERAGE.total, cov0.total);
check('AC3', '覆盖率 rate', EXPECTED_COVERAGE.rate, cov0.rate);
check('AC3', '已注销排除数', EXPECTED_COVERAGE.resignedExcluded, cov0.resignedExcluded);
check('AC3', '分母口径 total+已注销=全部联系人', 15, cov0.total + cov0.resignedExcluded);
check('AC3', '反证 total 不等于全部联系人', true, cov0.total !== 15);
check('AC3', '反证 rate 不等于 5/15', true, Math.abs(cov0.rate - round4(5 / 15)) > 0.00005);
check('AC3', '精度 与 5/12 之差不超过 0.00005', true, Math.abs(cov0.rate - 5 / 12) <= 0.00005);
check('AC3', '四舍五入到四位', 0.4167, round4(5 / 12));
const approvedContacts = makeContacts().map((c) => c.id === 'ct-0001' ? { ...c, certified: true } : c);
const cov1 = computeCoverage(SITE_ID, approvedContacts);
check('AC3', '审核通过后 certified', 6, cov1.certified);
check('AC3', '审核通过后 rate', 0.5, cov1.rate);
check('AC3', '重复计算不漂移', JSON.stringify(cov1), JSON.stringify(computeCoverage(SITE_ID, approvedContacts)));
check('AC3', '空站点不除零', 0, computeCoverage('S-none', makeContacts()).rate);

// ---- AC4：四张截图的文件存在性与真实像素尺寸（读 PNG 头，不猜） ----
const SHOTS = [
  ['01-authorize.png', 488, 1052], ['02-choose-company.png', 488, 1052],
  ['03-pending.png', 488, 1052], ['04-certified.png', 488, 1052]
];
for (const [name, w, h] of SHOTS) {
  const p = path.join(ROOT, 'docs', 'screenshots', 'auth', name);
  if (!fs.existsSync(p)) { check('AC4', name + ' 文件存在', true, false); continue; }
  const buf = fs.readFileSync(p);
  const isPng = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  check('AC4', name + ' 是合法 PNG', true, isPng);
  check('AC4', name + ' 像素尺寸', w + 'x' + h, width + 'x' + height);
}

// ---- 输出 ----
const pad = (s, n) => { const v = String(s); return v.length >= n ? v : v + ' '.repeat(n - v.length); };
console.log('AC编号 | 判定项 | 期望值 | 实测值 | 结论');
console.log('--- | --- | --- | --- | ---');
for (const r of rows) console.log('| ' + r.join(' | ') + ' |');
console.log('');
console.log('判据合计 ' + rows.length + ' 条，FAIL ' + failed + ' 条');
console.log(failed === 0 ? 'SELFCHECK RESULT: PASS' : 'SELFCHECK RESULT: FAIL');
process.exit(failed === 0 ? 0 : 1);