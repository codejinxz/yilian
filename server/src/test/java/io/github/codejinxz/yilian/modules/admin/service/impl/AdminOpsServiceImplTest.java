package io.github.codejinxz.yilian.modules.admin.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import io.github.codejinxz.yilian.common.api.ApiCode;
import io.github.codejinxz.yilian.common.api.BusinessException;
import io.github.codejinxz.yilian.common.ratelimit.RateLimitService;
import io.github.codejinxz.yilian.modules.admin.dao.AdminOpsSessionDao;
import io.github.codejinxz.yilian.modules.admin.service.AdminAuditEventService;

import org.junit.jupiter.api.Test;

import java.util.List;

/** 运维服务分页校验：page 上限 10000、offset 用 long 计算，越界回 40004。 */
class AdminOpsServiceImplTest {

    private final AdminOpsSessionDao sessionDao = mock(AdminOpsSessionDao.class);

    private final AdminAuditEventService auditEventService = mock(AdminAuditEventService.class);

    private final RateLimitService rateLimitService = mock(RateLimitService.class);

    private final AdminOpsServiceImpl service =
            new AdminOpsServiceImpl(sessionDao, auditEventService, rateLimitService);

    /** 页码超过 10000 直接拒绝，不触达 Dao。 */
    @Test
    void listSessionsRejectsPageBeyondLimit() {
        assertThatThrownBy(() -> service.listSessions(10_001, 20))
                .isInstanceOfSatisfying(
                        BusinessException.class,
                        exception ->
                                assertThat(exception.apiCode())
                                        .isEqualTo(ApiCode.INVALID_PAGINATION));
        verifyNoInteractions(sessionDao);
    }

    /** 页码极大时按 long 计算 offset 并拒绝，避免 int 溢出变成负偏移。 */
    @Test
    void listSessionsRejectsOverflowingPage() {
        assertThatThrownBy(() -> service.listSessions(Integer.MAX_VALUE, 100))
                .isInstanceOfSatisfying(
                        BusinessException.class,
                        exception ->
                                assertThat(exception.apiCode())
                                        .isEqualTo(ApiCode.INVALID_PAGINATION));
        verifyNoInteractions(sessionDao);
    }

    /** 上限边界 page=10000、size=100 放行，offset 以 int 传给 Dao。 */
    @Test
    void listSessionsAcceptsUpperBoundary() {
        when(sessionDao.page(anyLong(), anyInt(), anyInt())).thenReturn(List.of());
        when(sessionDao.count(anyLong())).thenReturn(0L);

        var response = service.listSessions(10_000, 100);

        assertThat(response.page()).isEqualTo(10_000);
        assertThat(response.size()).isEqualTo(100);
        verify(sessionDao).page(anyLong(), eq(100), eq(999_900));
    }
}
