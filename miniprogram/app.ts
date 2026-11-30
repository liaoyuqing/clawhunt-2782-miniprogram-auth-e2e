/**
 * 小程序入口。globalData 挂两样东西，都只在测试环境使用：
 *   store      —— 内存数据仓，e2e 用例通过它读同一份快照；
 *   __project__ —— 本工程身份标记，供自动化连接做实例身份校验；
 *   __auth__   —— 状态机桥，自动化用例通过它在同一进程里读真实判定结果。
 * 标记值取自 shared/MANIFEST.json（由 scripts/sync-shared.mjs 生成）：
 * 不在 app.ts 里直接 import JSON，避免依赖编译器的 resolveJsonModule 设置。
 */
import { certStore } from "./utils/api";
import { PROJECT_ID } from "./shared/project-id";
import { authBridge } from "./shared/auth/bridge";

App({
  globalData: {
    /** 测试桥：e2e 用例通过它读取同一份内存数据仓的快照 */
    store: certStore,
    /** 本工程运行时标记：值来自 MANIFEST.json，别的工程不会相同 */
    __project__: PROJECT_ID,
    /** 状态机桥：与页面同一份纯函数实现，供自动化用例读真实判定结果 */
    __auth__: authBridge
  }
});