// __DEV__ 是构建期注入的全局名；本文件只声明类型，没有模块导出
// oxlint-disable unicorn/require-module-specifiers, eslint/no-underscore-dangle
import type { MessageInstance } from 'antd/es/message/interface';

export {};

declare global {
  /** Whether current runtime is development mode */
  export const __DEV__: boolean;

  /** Build time of the project */
  export const BUILD_TIME: string;

  interface Window {
    $message?: MessageInstance;
  }
}
