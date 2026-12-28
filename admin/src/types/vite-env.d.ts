/**
 * Vite 环境变量与 import.meta 的类型声明。
 * 管理端只使用静态路由（路由由本地文件生成），不读取后端下发的动态路由或动态首页。
 */
declare namespace Env {
  /** 路由历史模式。 */
  type RouterHistoryMode = 'hash' | 'history' | 'memory';

  interface AppImportMetaEnv {
    /** 应用描述。 */
    readonly VITE_APP_DESC: string;
    /** 应用标题。 */
    readonly VITE_APP_TITLE: string;
    /** 认证路由模式；管理端固定使用 static。 */
    readonly VITE_AUTH_ROUTE_MODE: 'dynamic' | 'static';
    /** 预留配置，当前未读取：版本更新检测在全局配置里固定开启。 */
    readonly VITE_AUTOMATICALLY_DETECT_UPDATE?: Common.YesOrNo;
    /** 应用部署的基础路径。 */
    readonly VITE_BASE_URL: string;

    /** 是否启用开发态 HTTP 代理；仅在开发环境有效。 */
    readonly VITE_HTTP_PROXY?: Common.YesOrNo;
    /** 本地图标前缀，需以 icon- 开头。 */
    readonly VITE_ICON_LOCAL_PREFIX: 'icon-local';
    /** Iconify 图标前缀。 */
    readonly VITE_ICON_PREFIX: 'icon';
    /** Iconify API 提供方地址；内网部署时可指向本地 Iconify 服务。 */
    readonly VITE_ICONIFY_URL?: string;
    /** 未单独设置菜单图标时使用的默认 Iconify 图标名。 */
    readonly VITE_MENU_ICON: string;
    /** 是否在终端打印代理地址日志。 */
    readonly VITE_PROXY_LOG?: Common.YesOrNo;
    /** 静态路由模式下的首页路径。 */
    readonly VITE_ROUTE_HOME: Router.RoutePath;
    /** 路由历史模式；预留配置，当前未读取。 */
    readonly VITE_ROUTER_HISTORY_MODE?: RouterHistoryMode;
    /** 后端服务基础路径；管理端使用同源 /api。 */
    readonly VITE_SERVICE_BASE_URL: string;
    /** 需要刷新 token 的业务码列表；预留配置，当前未读取（请求层固定 40100）。 */
    readonly VITE_SERVICE_EXPIRED_TOKEN_CODES: string;
    /** 需要登出的业务码列表；预留配置，当前未读取（请求层未启用业务码登出）。 */
    readonly VITE_SERVICE_LOGOUT_CODES: string;
    /** 需要弹窗确认后登出的业务码列表；预留配置，当前未读取。 */
    readonly VITE_SERVICE_MODAL_LOGOUT_CODES: string;
    /** 成功响应的业务码；预留配置，当前未读取（请求层固定 0）。 */
    readonly VITE_SERVICE_SUCCESS_CODE: string;
    /** 是否生成 sourcemap；预留配置，当前未读取。 */
    readonly VITE_SOURCE_MAP?: Common.YesOrNo;
    /** 静态路由模式下的超级管理员角色名。 */
    readonly VITE_STATIC_SUPER_ROLE: string;
    /** 浏览器存储键前缀，用于区分不同环境的本地数据。 */
    readonly VITE_STORAGE_PREFIX?: string;
  }

  type ImportMeta = AppImportMetaEnv;
}

interface ImportMetaEnv extends Env.AppImportMetaEnv {}

declare module 'virtual:svg-icons-register';
