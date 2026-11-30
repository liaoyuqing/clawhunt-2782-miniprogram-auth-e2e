/**
 * 实例身份校验的 TypeScript 入口：实现只有一份（instance-identity.cjs），
 * 前置脚本与用例共用同一份逻辑，避免两处判定漂移。
 */
import { createRequire } from "node:module";

export interface ProjectMarker {
  key: string;
  value: string;
}

export interface Identity {
  currentPath: string;
  globalKeys: string[];
  pages: string[];
  ok: boolean;
  reason: string;
}

interface IdentityApi {
  projectPages(projectRoot: string): string[];
  projectMarker(projectRoot: string): ProjectMarker;
  inspectInstance(mp: IdentityProbe, projectRoot: string): Promise<Identity>;
  identityError(id: Identity, port: number): string;
}

/** 身份校验只需要实例提供这两个只读能力，automator 的 MiniProgram 等实现都满足。 */
export interface IdentityProbe {
  currentPage(): Promise<{ path: string } | undefined | null>;
  evaluate(fn: () => unknown, arg?: unknown): Promise<unknown>;
}

const requireCjs = createRequire(import.meta.url);
const api = requireCjs("./instance-identity.cjs") as IdentityApi;

export const projectPages = api.projectPages;
export const projectMarker = api.projectMarker;
export const inspectInstance = api.inspectInstance;
export const identityError = api.identityError;