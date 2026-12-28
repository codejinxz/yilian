import { queryOptions, useQuery } from '@tanstack/react-query';

import { fetchGetUserInfo } from './api';
import { AUTH_QUERY_KEYS } from './keys';

/** 当前用户只在登录态变化时重新获取：staleTime 与 gcTime 设为无穷，由登出时的 queryClient.clear() 负责失效。 */
export function queryUserInfoOptions() {
  return queryOptions({
    gcTime: Infinity,
    queryFn: fetchGetUserInfo,
    queryKey: AUTH_QUERY_KEYS.USER_INFO,
    retry: false,
    staleTime: Infinity
  });
}

export function useUserInfoQuery() {
  return useQuery(queryUserInfoOptions());
}
