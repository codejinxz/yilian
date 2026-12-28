import { useSettingsTheme } from '@shell/theme';
import { WaveBg } from '@shell/ui/compose';
import { getPaletteColorByNumber } from '@skyroc/color';
import { Outlet, createFileRoute, redirect, useLocation } from '@tanstack/react-router';
import { AnimatePresence, motion } from 'motion/react';
import { z } from 'zod';

import { paperPalette } from '@/theme';

import Header from './modules/Header';

const LoginSearchSchema = z.object({
  redirect: z.string().startsWith('/').optional()
});

export const Route = createFileRoute('/(auth)/login')({
  component: LoginLayout,
  validateSearch: LoginSearchSchema,
  beforeLoad: async ({ context, search }) => {
    if (context.isLoggedIn || (await context.restoreSession())) {
      throw redirect({ to: search.redirect || context.getHomeRoute() });
    }
  },
  staticData: {
    title: 'login',
    i18nKey: 'route.login'
  }
});

function LoginLayout() {
  const { darkMode, themeColor } = useSettingsTheme();

  const bgThemeColor = darkMode ? getPaletteColorByNumber(themeColor, 600) : themeColor;


  const location = useLocation();


  return (
    <div
      className="relative size-full flex-center overflow-hidden bg-layout"
      style={{ backgroundColor: darkMode ? undefined : paperPalette.paper }}
    >
      {/* 稿纸底上只留一层淡朱红波纹：单一朱红强调，不铺满整屏 */}
      <div className={darkMode ? 'absolute-lt z-1 size-full' : 'absolute-lt z-1 size-full opacity-35'}>
        <WaveBg themeColor={bgThemeColor} />
      </div>

      <ACard
        className="relative z-4 w-auto rd-12px"
        variant="borderless"
      >
        <div className="w-400px lt-sm:w-300px">
          <Header />

          <AnimatePresence
            initial={false}
            mode="wait"
          >
            <motion.main
              layout
              animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
              className="pt-24px"
              exit={{ opacity: 0, x: 28, filter: 'blur(6px)' }}
              initial={{ opacity: 0, x: -28, filter: 'blur(6px)' }}
              key={location.pathname}
              style={{
                willChange: 'transform, opacity, filter'
              }}
              transition={{
                x: { duration: 0.28, ease: [0.22, 1, 0.36, 1] },
                opacity: { duration: 0.18, ease: 'easeOut' },
                filter: { duration: 0.18, ease: 'easeOut' }
              }}
            >
              <Outlet />
            </motion.main>
          </AnimatePresence>
        </div>
      </ACard>
    </div>
  );
}
