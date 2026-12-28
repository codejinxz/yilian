/** Theme scheme icons */
export const themeSchemeIcons: Record<'auto' | 'dark' | 'light', string> = {
  dark: 'material-symbols:nightlight-rounded',
  light: 'material-symbols:sunny',
  auto: 'material-symbols:hdr-auto'
};

/** Default theme settings */
export const defaultThemeSettings: Theme.ThemeSetting = {
  themeScheme: 'light',
  grayscale: false,
  colourWeakness: false,
  recommendColor: false,
  themeColor: '#b23a2e',
  themeRadius: 6,
  otherColor: {
    info: '#5b6b8c',
    success: '#4a6b4f',
    warning: '#b7791f',
    error: '#a93226'
  },
  isInfoFollowPrimary: false,
  themeTextSize: 14,
  layout: {
    mode: 'vertical',
    scrollMode: 'content'
  },
  page: {
    animate: true,
    animateMode: 'fade-slide'
  },
  header: {
    height: 56,
    breadcrumb: {
      visible: true,
      showIcon: true
    },
    multilingual: {
      visible: true
    },
    globalSearch: {
      visible: true
    }
  },
  tab: {
    visible: true,
    cache: true,
    height: 44,
    mode: 'chrome',
    closeTabByMiddleClick: false
  },
  fixedHeaderAndTab: true,
  sider: {
    inverted: false,
    width: 220,
    collapsedWidth: 64,
    mixWidth: 90,
    mixCollapsedWidth: 64,
    mixChildMenuWidth: 200,
    autoSelectFirstMenu: false
  },
  footer: {
    visible: true,
    fixed: false,
    height: 48,
    right: true
  },
  watermark: {
    visible: false,
    text: '译练管理端',
    enableCustomText: true,
    enableUserName: false,
    enableTime: false,
    timeFormat: 'YYYY-MM-DD HH:mm',
    settings: {
      font: {
        fontSize: 16
      },
      height: 64,
      offset: [12, 60],
      rotate: -15,
      width: 344,
      zIndex: 9999
    }
  },
  tokens: {
    light: {
      colors: {
        container: 'rgb(255, 253, 248)',
        layout: 'rgb(246, 242, 233)',
        inverted: 'rgb(28, 27, 24)',
        'base-text': 'rgb(28, 27, 24)'
      },
      boxShadow: {
        header: '0 1px 2px rgb(0, 21, 41, 0.08)',
        sider: '2px 0 8px 0 rgb(29, 35, 41, 0.05)',
        tab: '0 1px 2px rgb(0, 21, 41, 0.08)'
      }
    },
    dark: {
      colors: {
        container: 'rgb(28, 27, 20)',
        layout: 'rgb(22, 21, 15)',
        'base-text': 'rgb(232, 226, 213)'
      }
    }
  }
};
