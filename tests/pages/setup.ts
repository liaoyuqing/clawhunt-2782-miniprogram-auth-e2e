/**
 * 页面逻辑快照自检的最小运行环境：只补齐小程序运行时提供的 Page / App / wx 全局，
 * 不模拟渲染层。页面模块在导入时会调用 Page(pageDefinition)，这里把它接到全局上。
 */
const g = globalThis as unknown as Record<string, unknown>;

g.Page = (def: unknown) => {
  g.__pageDefinition = def;
};
g.App = (def: unknown) => {
  g.__appDefinition = def;
};
g.getApp = () => g.__appDefinition;
g.wx = {
  getStorageSync: () => undefined,
  setStorageSync: () => undefined,
  getSystemInfoSync: () => ({ platform: "devtools" }),
  showToast: () => undefined,
  showModal: () => undefined,
  navigateTo: () => undefined,
  redirectTo: () => undefined,
  switchTab: () => undefined,
  request: () => undefined
};
