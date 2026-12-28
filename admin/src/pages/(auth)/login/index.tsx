import { createFileRoute } from '@tanstack/react-router';

import { showErrorMessage } from '@/config';
import LoginPanel from '@/features/auth/components/login-panel';
import { useLogin } from '@/features/auth/use-login';

const Login = () => {
  const { loading, login, verifyTotp } = useLogin();

  return <LoginPanel login={login} notify={showErrorMessage} submitting={loading} verifyTotp={verifyTotp} />;
};

export const Route = createFileRoute('/(auth)/login/')({
  component: Login,
  staticData: {
    title: 'login',
    i18nKey: 'route.login'
  }
});
