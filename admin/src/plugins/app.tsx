import type { SetupAppVersionNotificationOptions } from '@shell/runtime';

import { destroyNotification, globalConfig, showNotification } from '@/config';

import { $t } from '../locales';

const UPDATE_NOTIFICATION_KEY = 'update-notification';

/** 用户确认更新后整页重载，让浏览器重新请求 HTML 与带新哈希的资源。 */
const reloadCurrentRoute = () => {
  window.location.reload();
};

/**
 * 版本更新通知插件的配置：生产构建启用检测，用户确认后整页重载以获取新资源。
 * @returns 版本更新通知插件选项
 */
export function createAdminAppVersionNotificationPluginOptions(): SetupAppVersionNotificationOptions {
  return {
    baseUrl: import.meta.env.VITE_BASE_URL || '/',
    currentBuildTime: BUILD_TIME,
    enabled: globalConfig.automaticallyDetectUpdate && import.meta.env.PROD,
    onError(error) {
      // oxlint-disable-next-line no-console
      console.error('Failed to get HTML build time:', error);
    },
    onUpdateAvailable({ markPromptClosed }) {
      const handleCancel = () => {
        destroyNotification(UPDATE_NOTIFICATION_KEY);
        markPromptClosed();
      };

      showNotification({
        actions: (
          <div className="w-325px flex justify-end gap-3">
            <AButton
              key="cancel"
              onClick={handleCancel}
            >
              {$t('system.updateCancel')}
            </AButton>
            <AButton
              key="ok"
              type="primary"
              onClick={reloadCurrentRoute}
            >
              {$t('system.updateConfirm')}
            </AButton>
          </div>
        ),
        description: $t('system.updateContent'),
        key: UPDATE_NOTIFICATION_KEY,
        onClose: markPromptClosed,
        title: $t('system.updateTitle')
      });
    }
  };
}
