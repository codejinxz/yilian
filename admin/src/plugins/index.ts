import { setupAdminRuntimePlugins } from '@shell/runtime';
import type { SetupDayjsOptions, SetupIconifyOfflineOptions, SetupNProgressOptions } from '@shell/runtime';

import { initNProgress } from '@/config';

import { createAdminAppVersionNotificationPluginOptions } from './app';

export * from './app';

const adminDayjsPluginOptions = {
  withLocaleData: true
} satisfies SetupDayjsOptions;

const adminIconifyOfflinePluginOptions = {
  apiUrl: import.meta.env.VITE_ICONIFY_URL
} satisfies SetupIconifyOfflineOptions;

const adminNProgressPluginOptions = {
  easing: 'ease',
  onReady: initNProgress,
  parent: '.root',
  speed: 500
} satisfies SetupNProgressOptions;

/**
 * 注册管理端运行时插件：dayjs、版本更新通知、离线图标与 NProgress。
 * @returns 插件清理函数；当前启动入口未保存该返回值，需要卸载清理时由宿主显式调用
 */
export function setupAdminPlugins() {
  return setupAdminRuntimePlugins({
    dayjs: adminDayjsPluginOptions,
    appVersionNotification: createAdminAppVersionNotificationPluginOptions(),
    iconifyOffline: adminIconifyOfflinePluginOptions,
    nprogress: adminNProgressPluginOptions
  });
}
