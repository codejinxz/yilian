import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSessionStore } from "@/features/auth/session";
import { flushQueuedAttempts, useOfflineQueueCount } from "@/features/practice/offline-queue";
import { useSettingsStore } from "@/features/settings/store";
import { useCommandShortcut } from "@/hooks/use-command-shortcut";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { GUEST_UPGRADE_SYNCED_EVENT, type GuestUpgradeSyncedDetail } from "@/lib/api/guest-upgrade";
import { applyUpdate, registerServiceWorker, subscribePwaUpdate } from "@/lib/pwa";
import { meQueryOptions, queryKeys, settingsQueryOptions, todayQueryOptions } from "@/lib/query";

/** 顶部导航：与原型一致只留「今日 / 复习 / 统计」；练习入口在今日启动台的主按钮上。 */
const NAV_ITEMS = [
  { to: "/today", label: "今日" },
  { to: "/review", label: "复习" },
  { to: "/stats", label: "统计" },
] as const;

/** 移动端底部页签：单字衬线 + 小标签，与原型 tabbar 相同的三项。 */
const TAB_ITEMS = [
  { to: "/today", glyph: "今", label: "今日" },
  { to: "/review", glyph: "复", label: "复习" },
  { to: "/settings", glyph: "我", label: "我的" },
] as const;

/** 命令面板基础条目：面向所有访客的导航页。 */
const COMMAND_ITEMS = [
  { to: "/today", label: "今日", hint: "开始今天的练习" },
  { to: "/review", label: "复习", hint: "查看到期复习卡" },
  { to: "/stats", label: "统计", hint: "查看学习统计" },
  { to: "/settings", label: "我的", hint: "偏好与设置" },
] as const;

/** 命令面板管理条目：只对管理员渲染；真正鉴权在服务端，面板隐藏只是入口体验。 */
const ADMIN_COMMAND_ITEM = { to: "/admin", label: "管理", hint: "题库与用户后台" } as const;

/** 面板条目 id 的后缀：路径去斜杠，用作 DOM id 与 data-testid 的一部分。 */
function commandItemSuffix(to: string): string {
  return to.replaceAll("/", "");
}

/**
 * 手动判定导航激活态（原型 .on：墨色 + 朱红下边框）。
 * TanStack 的 activeProps 只做前缀匹配，覆盖不了原型规则：首页 / 与 /today 同为「今日」，
 * 练习页 /practice 也归入「今日」，管理入口按 /admin 前缀，其余页签按路径精确相等。
 * @param to 导航目标路径
 * @param pathname 当前路由路径
 * @returns 是否应显示激活态
 */
function isNavActive(to: string, pathname: string): boolean {
  switch (to) {
    case "/today":
      return pathname === "/" || pathname === "/today" || pathname === "/practice";
    case "/admin":
      return pathname.startsWith("/admin");
    case "/review":
    case "/stats":
    case "/settings":
      return pathname === to;
    default:
      return false;
  }
}

/**
 * 应用壳：顶部品牌与导航、连续天数、主题与头像入口、移动端三页签与系统条。
 * 壳层几何（.topbar/.page/.view/.foot/.sysbar/.tabbar）逐值，样式集中在 styles.css；
 * 壳层对游客开放：设置只在登录后拉取；今日数据始终启用——游客由本地适配层应答（登录态
 * 切换后由服务端应答），mock 模式游客拿到的 401 被本组件静默吸收（只读 data，不渲染错误）。
 * 退出登录入口已移入设置页（顶栏只留头像 → 设置），会话控制不再出现在全局框架上。
 * 命令面板：快捷键由注册表（设置页可改）驱动，监听在壳层全局注册。
 */
export function AppShell() {
  const queryClient = useQueryClient();
  const online = useOnlineStatus();
  const pendingAttempts = useOfflineQueueCount();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const me = useQuery(meQueryOptions);
  // 会话状态是用户资料的开关：登出/401 清会话（setAnonymous）后顶栏立即回到游客态。
  // 缓存清除对已挂载的 me 观察者可能滞留旧值，不能只依赖 me.data 的重建时序。
  const sessionStatus = useSessionStore((state) => state.status);
  const user = sessionStatus === "anonymous" ? undefined : me.data;
  const isAdmin = user?.role === "ADMIN";
  // 服务端设置只在登录后拉取；游客查询只会拿到 401，白白清空会话缓存。
  // 今日数据始终启用（见组件注释），与今日页共享同一份缓存，不多发请求。
  const settings = useQuery({ ...settingsQueryOptions, enabled: Boolean(user) });
  const today = useQuery(todayQueryOptions);
  const theme = useSettingsStore((state) => state.theme);
  const setTheme = useSettingsStore((state) => state.setTheme);
  const syncTheme = useSettingsStore((state) => state.syncTheme);
  const [queueMessage, setQueueMessage] = useState<string | null>(null);
  // 有新版本待用户确认生效时为 true；状态由 pwa.ts 的 SW 事件驱动。
  const [updateReady, setUpdateReady] = useState(false);
  // 登录后自动迁移本机记录的结果提示；guest-upgrade 模块派发事件，壳层统一展示
  // （迁移发生在登录页跳转瞬间，页面内 toast 挂不住，反馈由壳层统一给出）。
  const [upgradeMessage, setUpgradeMessage] = useState<string | null>(null);
  const upgradeTimerRef = useRef<number | null>(null);
  const navigate = useNavigate();
  // 面板快捷键来自注册表（设置页可自定义）；录制态由 store 全局标记，录制时监听让位。
  const {
    label: shortcutLabel,
    matches: matchesShortcut,
    recording: shortcutRecording,
  } = useCommandShortcut();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const paletteInputRef = useRef<HTMLInputElement | null>(null);
  const paletteRestoreFocusRef = useRef<HTMLElement | null>(null);

  useKeyboardInset();

  // 面板条目按输入过滤（标签或说明含关键字即可）；管理条目仅管理员可见。
  const paletteItems = useMemo(() => {
    const items = isAdmin ? [...COMMAND_ITEMS, ADMIN_COMMAND_ITEM] : COMMAND_ITEMS;
    const keyword = query.trim().toLowerCase();
    if (!keyword) {
      return items;
    }
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(keyword) || item.hint.toLowerCase().includes(keyword),
    );
  }, [isAdmin, query]);
  // 过滤结果收缩时选中项可能越界：渲染取安全下标，键盘导航以它为界。
  const selectedIndex = Math.min(activeIndex, Math.max(paletteItems.length - 1, 0));

  /** 打开面板：输入与选中项归零，保证每次唤起都是干净列表。 */
  const openPalette = useCallback(() => {
    setQuery("");
    setActiveIndex(0);
    setPaletteOpen(true);
  }, []);

  /** 关闭面板。 */
  const closePalette = useCallback(() => {
    setPaletteOpen(false);
  }, []);

  /** 选中条目：关面板并跳转目标路由。 */
  const selectItem = useCallback(
    (to: string) => {
      closePalette();
      void navigate({ to });
    },
    [closePalette, navigate],
  );

  // 全局快捷键：命中注册表组合键时开关面板；Esc 在面板打开时关闭；
  // 设置页录制快捷键期间不响应，避免录制动作被面板吞掉。
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      // 设置页录制新快捷键时让位：stopPropagation 拦不住同一 window 节点上的兄弟监听，靠 store 标记互斥。
      if (shortcutRecording) {
        return;
      }
      if (event.key === "Escape" && paletteOpen) {
        event.preventDefault();
        setPaletteOpen(false);
        return;
      }
      if (matchesShortcut(event)) {
        event.preventDefault();
        if (paletteOpen) {
          setPaletteOpen(false);
        } else {
          openPalette();
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // matchesShortcut 随绑定组合键变化而重建，绑定修改后面板监听即时生效。
  }, [matchesShortcut, paletteOpen, openPalette, shortcutRecording]);

  // 焦点管理：打开时聚焦输入框；关闭（或壳层卸载）时还原到打开前的焦点元素。
  useEffect(() => {
    if (!paletteOpen) {
      return;
    }
    paletteRestoreFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // 面板节点在本 effect 之后才提交进 DOM，等一帧再聚焦。
    const focusTimer = window.setTimeout(() => paletteInputRef.current?.focus(), 0);
    return () => {
      window.clearTimeout(focusTimer);
      paletteRestoreFocusRef.current?.focus();
      paletteRestoreFocusRef.current = null;
    };
  }, [paletteOpen]);

  // 面板输入框内处理导航键：阻止冒泡，避免 Esc/方向键/Enter 落到页面其他监听。
  function onPaletteInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex(Math.min(selectedIndex + 1, paletteItems.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      event.stopPropagation();
      setActiveIndex(Math.max(selectedIndex - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      event.stopPropagation();
      const item = paletteItems[selectedIndex];
      if (item) {
        selectItem(item.to);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closePalette();
    }
  }

  // SW 注册与更新订阅：先订阅再注册，避免注册期间已出现的待生效版本被错过。
  // 仅生产构建会真正注册（见 pwa.ts），dev 与测试环境两者都是空操作。
  useEffect(() => {
    const unsubscribe = subscribePwaUpdate(setUpdateReady);
    void registerServiceWorker();
    return unsubscribe;
  }, []);

  // 服务端设置是主题的权威来源；本地 Zustand 只负责首屏避免闪烁。
  useEffect(() => {
    if (settings.data) {
      syncTheme(settings.data.theme);
    }
  }, [settings.data, syncTheme]);

  // 联网后自动补交离线答卷；失败会保留在本地并给出提示，不静默丢弃。
  useEffect(() => {
    if (!online || pendingAttempts === 0) {
      return;
    }
    let cancelled = false;
    void flushQueuedAttempts().then((result) => {
      if (cancelled) {
        return;
      }
      if (result.synced > 0) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.today });
        setQueueMessage(`已同步 ${result.synced} 份离线答卷。`);
      }
      if (result.message) {
        setQueueMessage(result.message);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [online, pendingAttempts, queryClient]);

  // 登录后自动迁移本机记录的结果提示：只对有实际迁入/欠账的结果播报，
  // 全零（无事发生）保持安静；6 秒自动消失，与页内 toast 的克制程度一致。
  useEffect(() => {
    function onGuestUpgradeSynced(event: Event) {
      const detail = (event as CustomEvent<GuestUpgradeSyncedDetail>).detail;
      if (!detail || (detail.imported <= 0 && detail.unsynced <= 0)) {
        return;
      }
      setUpgradeMessage(
        detail.imported > 0 && detail.unsynced > 0
          ? `已同步 ${detail.imported} 条本地练习记录到账号；${detail.unsynced} 条未能同步，可在设置页重试。`
          : detail.imported > 0
            ? `已同步 ${detail.imported} 条本地练习记录到账号。`
            : `${detail.unsynced} 条本地练习记录未能同步到账号，可在设置页重试。`,
      );
      if (upgradeTimerRef.current !== null) {
        window.clearTimeout(upgradeTimerRef.current);
      }
      upgradeTimerRef.current = window.setTimeout(() => setUpgradeMessage(null), 6000);
    }
    window.addEventListener(GUEST_UPGRADE_SYNCED_EVENT, onGuestUpgradeSynced);
    return () => {
      window.removeEventListener(GUEST_UPGRADE_SYNCED_EVENT, onGuestUpgradeSynced);
      if (upgradeTimerRef.current !== null) {
        window.clearTimeout(upgradeTimerRef.current);
      }
    };
  }, []);

  const nextTheme = theme === "paper" ? "night" : "paper";
  // 游客在真实模式下读本地引擎的今日快照，能看到自己的连续天数；无数据时不显示，
  // 避免拿 0 天制造打卡压力（不做惩罚性打卡）。
  const streakDays = today.data?.streakDays ?? null;
  const avatarText = user ? ([...user.username][0] ?? "我") : "游";
  const avatarTitle = user
    ? `${user.username}${isAdmin ? " · 管理员" : " · 学习者"}`
    : "游客 · 打开设置";

  return (
    <>
      <header className="topbar">
        <Link to="/today" className="brand">
          译练 <span className="sub">YILIAN</span>
        </Link>

        <nav aria-label="主导航" className="nav">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={isNavActive(item.to, pathname) ? "on" : undefined}
              aria-current={isNavActive(item.to, pathname) ? "page" : undefined}
            >
              {item.label}
            </Link>
          ))}
          {/* 管理入口只对管理员渲染；真正的权限校验在服务端。 */}
          {isAdmin ? (
            <Link
              to="/admin"
              className={isNavActive("/admin", pathname) ? "on" : undefined}
              aria-current={isNavActive("/admin", pathname) ? "page" : undefined}
            >
              管理
            </Link>
          ) : null}
        </nav>

        <div className="meta">
          {/* 今日数据缺失时不显示连续天数，避免拿 0 天制造打卡压力（不做惩罚性打卡）。 */}
          {streakDays !== null ? <span className="streak">连续 {streakDays} 天</span> : null}
          <button
            type="button"
            onClick={() => setTheme(nextTheme)}
            className="icon"
            title={nextTheme === "night" ? "切换到夜读" : "切换到稿纸"}
            aria-label={nextTheme === "night" ? "切换到夜读" : "切换到稿纸"}
          >
            {theme === "paper" ? "☾" : "☀"}
          </button>
          {/* 登录态头像加 .on（朱红描边），updateAvatar 的 classList.toggle('on')。 */}
          <Link
            to="/settings"
            className={user ? "avatar on" : "avatar"}
            title={avatarTitle}
            aria-label="打开设置"
          >
            {avatarText}
          </Link>
        </div>
      </header>

      {/* 系统条（.sysbar）：离线、待生效版本、离线答卷同步结果。离线与同步提示互斥（同步只在联网后发生）。 */}
      {!online ? (
        <div role="status" className="sysbar">
          当前处于离线状态。题库与批改可能无法更新，填写内容会先保存在本机
          {pendingAttempts > 0 ? `（待同步 ${pendingAttempts} 份）` : ""}。
        </div>
      ) : null}
      {updateReady ? (
        <div role="status" className="sysbar">
          有新版本可用
          {/* 更新必须用户确认后才生效（红线：禁止静默 skipWaiting）；点击后向 SW 发消息并重载。 */}
          <button type="button" onClick={applyUpdate}>
            刷新
          </button>
        </div>
      ) : null}
      {queueMessage ? (
        <div role="status" className="sysbar">
          {queueMessage}
        </div>
      ) : null}
      {upgradeMessage ? (
        <div role="status" className="sysbar">
          {upgradeMessage}
        </div>
      ) : null}

      {/* .page 提供左右与底部留白（含安全区与键盘高度），.view 提供居中 1000px 与顶部留白；
          各页面在 .view 内自管内部布局（练习页用 stage 网格，今日/定级用窄栏）。 */}
      <main className="page">
        <div className="view">
          <Outlet />
        </div>
        <footer className="foot">
          <button
            type="button"
            className="foot-shortcut"
            data-testid="shortcut-footer"
            onClick={openPalette}
            title={`打开命令面板（${shortcutLabel}）；可在设置页自定义快捷键`}
            aria-label={`打开命令面板，快捷键 ${shortcutLabel}`}
          >
            {shortcutLabel} 命令面板
          </button>
          <span aria-hidden="true">·</span>
          <span>译练</span>
          <span aria-hidden="true">·</span>
          <span>本地优先</span>
          <span aria-hidden="true">·</span>
          <span>一屏一句</span>
        </footer>
      </main>

      {paletteOpen ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: 遮罩点击关闭是标准面板交互；键盘路径由 Esc 与关闭按钮承担，遮罩不进焦点链。
        <div
          className="palette-backdrop"
          data-testid="palette-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            // 点空白处关闭；按下落点不在面板内才视为点空白，拖拽选择文本不误关。
            if (event.target === event.currentTarget) {
              closePalette();
            }
          }}
        >
          <div
            className="palette"
            data-testid="palette"
            role="dialog"
            aria-modal="true"
            aria-label="命令面板"
          >
            <div className="palette-head">
              <p className="palette-kicker">命令面板</p>
              <button
                type="button"
                className="palette-close"
                data-testid="palette-close"
                onClick={closePalette}
                aria-label="关闭命令面板"
              >
                ×
              </button>
            </div>
            <input
              ref={paletteInputRef}
              className="palette-input"
              data-testid="palette-input"
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls="palette-listbox"
              aria-autocomplete="list"
              aria-activedescendant={
                paletteItems[selectedIndex]
                  ? `palette-option-${commandItemSuffix(paletteItems[selectedIndex].to)}`
                  : undefined
              }
              placeholder="搜索命令…"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={onPaletteInputKeyDown}
            />
            {paletteItems.length > 0 ? (
              <div
                id="palette-listbox"
                role="listbox"
                aria-label="命令列表"
                className="palette-list"
              >
                {paletteItems.map((item, index) => (
                  // biome-ignore lint/a11y/useFocusableInteractive: combobox 的 aria-activedescendant 模式下焦点保持在输入框，选项按规范无需可聚焦。
                  <div
                    key={item.to}
                    id={`palette-option-${commandItemSuffix(item.to)}`}
                    role="option"
                    aria-selected={index === selectedIndex}
                    className="palette-option"
                  >
                    <button
                      type="button"
                      className="palette-item"
                      data-testid={`palette-item-${commandItemSuffix(item.to)}`}
                      onClick={() => selectItem(item.to)}
                    >
                      <span>{item.label}</span>
                      <small>{item.hint}</small>
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="palette-empty" data-testid="palette-empty">
                没有匹配的命令
              </p>
            )}
          </div>
        </div>
      ) : null}

      <nav aria-label="移动端导航" className="tabbar">
        {TAB_ITEMS.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className={isNavActive(item.to, pathname) ? "on" : undefined}
            aria-current={isNavActive(item.to, pathname) ? "page" : undefined}
          >
            <b>{item.glyph}</b>
            {item.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
