import { useLang } from '@shell/i18n';
import { AntdProvider } from '@shell/theme';
import { ConfigProvider } from 'antd';
import type { PropsWithChildren } from 'react';

import { antdLocales } from '@/locales/antd';
import { MONO_FONT_STACK, SERIF_FONT_STACK } from '@/theme';
import { useUserInfoQuery } from '@/service/api';

const AppAntdProvider = (props: PropsWithChildren) => {
  const { children } = props;

  const { locale } = useLang();
  const { data: userInfo } = useUserInfoQuery();

  return (
    <AntdProvider
      locale={antdLocales[locale]}
      userName={userInfo?.userName}
    >
      {/* 嵌套的 ConfigProvider 继承外层主题，只补字体令牌：正文衬线、等宽内容等宽。 */}
      <ConfigProvider
        theme={{
          token: {
            fontFamily: SERIF_FONT_STACK,
            fontFamilyCode: MONO_FONT_STACK
          }
        }}
      >
        {children}
      </ConfigProvider>
    </AntdProvider>
  );
};

export default AppAntdProvider;
