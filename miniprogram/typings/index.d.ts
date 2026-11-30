/** 寰俊灏忕▼搴忚繍琛屾椂鐨勬渶灏忕幆澧冨０鏄庯細鍙负鏈湴绫诲瀷妫€鏌ユ湇鍔★紝涓嶅惈浠讳綍涓氬姟閫昏緫銆?*/

interface WxShowToastOption {
  title: string;
  icon?: "success" | "error" | "loading" | "none";
  duration?: number;
}

interface WxNavigateOption {
  url: string;
}

interface WxSetClipboardOption {
  data: string;
}

declare const wx: {
  showToast(options: WxShowToastOption): void;
  navigateTo(options: WxNavigateOption): void;
  redirectTo(options: WxNavigateOption): void;
  navigateBack(): void;
  setClipboardData(options: WxSetClipboardOption): void;
  getStorageSync(key: string): unknown;
  setStorageSync(key: string, value: unknown): void;
};

/** 椤甸潰瀹炰緥锛歞ata 涓?setData 鐨勬渶灏忓舰鐘讹紝澶熸湰鍦扮被鍨嬫鏌ョ敤銆?*/
interface MpPageInstance<TData> {
  data: TData;
  setData(patch: Partial<TData> | Record<string, unknown>, callback?: () => void): void;
  route?: string;
}

type MpPageOptions<TData> = {
  data: TData;
  [key: string]: unknown;
} & ThisType<MpPageInstance<TData> & Record<string, any>>;

declare function Page<TData>(options: MpPageOptions<TData>): void;

/**
 * 页面定义具名导出的类型：与 Page() 接收的对象同形（data + 方法 + 页面实例上的 setData 等），
 * 用于无 GUI 的页面逻辑快照自检在 Node 里拿到同一个对象。
 * 这里不写死 data 的键类型，避免把页面里 data.xxx 推断成 unknown。
 */
type MpPageDefinition = ThisType<MpPageInstance<any> & Record<string, any>> & Record<string, any> & { data: any };

declare function App(options: Record<string, unknown>): void;

declare function getApp<T = { globalData: Record<string, unknown> }>(): T;