// __DEV__ 是构建期注入的全局名；本文件只声明类型，没有模块导出
// oxlint-disable unicorn/require-module-specifiers, eslint/no-underscore-dangle
import type { MessageInstance } from 'antd/es/message/interface';

export {};

declare global {
  /** 当前运行时是否为开发环境。 */
  export const __DEV__: boolean;

  /** 项目构建时间。 */
  export const BUILD_TIME: string;

  interface Window {
    $message?: MessageInstance;
  }
}
