import { certStore } from "./utils/api";

App({
  globalData: {
    /** 测试桥：e2e 用例通过它读取同一份内存数据仓的快照 */
    store: certStore
  }
});
