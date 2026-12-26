package io.github.codejinxz.yilian.modules.practice.service.impl;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import io.github.codejinxz.yilian.common.api.ApiCode;
import io.github.codejinxz.yilian.common.api.BusinessException;
import io.github.codejinxz.yilian.modules.practice.dao.AdminUserAttemptQueryDao;
import io.github.codejinxz.yilian.modules.practice.dao.AttemptDao;
import io.github.codejinxz.yilian.modules.practice.entity.Attempt;
import io.github.codejinxz.yilian.modules.practice.service.vo.AdminUserAttemptSummaryView;
import io.github.codejinxz.yilian.modules.practice.service.vo.AdminUserAttemptSummaryView.Item;
import io.github.codejinxz.yilian.modules.system.service.UserAccountService;
import io.github.codejinxz.yilian.modules.system.service.dto.UserSettings;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;

/** 用户练习记录汇总服务单测：用户不存在 40400、空数据形状、热区/活跃/streak 口径与窗口边界、最近作答透传。 */
class AdminUserAttemptServiceImplTest {

    private static final long USER_ID = 42L;

    private static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");

    private AttemptDao attemptDao;

    private AdminUserAttemptQueryDao adminUserAttemptQueryDao;

    private UserAccountService userAccountService;

    private AdminUserAttemptServiceImpl service;

    @BeforeEach
    void setUp() {
        attemptDao = mock(AttemptDao.class);
        adminUserAttemptQueryDao = mock(AdminUserAttemptQueryDao.class);
        userAccountService = mock(UserAccountService.class);
        when(userAccountService.getSettings(USER_ID))
                .thenReturn(
                        new UserSettings(
                                "Asia/Shanghai",
                                5,
                                "TEM8",
                                BigDecimal.valueOf(0.9),
                                "paper",
                                false));
        service =
                new AdminUserAttemptServiceImpl(
                        adminUserAttemptQueryDao, attemptDao, userAccountService);
    }

    /** 用户不存在：settings 调用抛 40400，不触达任何聚合查询。 */
    @Test
    void summaryRejectsMissingUserWith40400() {
        when(userAccountService.getSettings(USER_ID))
                .thenThrow(new BusinessException(ApiCode.NOT_FOUND, "用户不存在"));

        assertThatThrownBy(() -> service.summary(USER_ID))
                .isInstanceOfSatisfying(
                        BusinessException.class,
                        exception -> assertThat(exception.apiCode()).isEqualTo(ApiCode.NOT_FOUND));
        verifyNoInteractions(attemptDao, adminUserAttemptQueryDao);
    }

    /** 无作答：四项指标归零、avgScore 为 null、heat 固定 30 桶全 0、items 空数组。 */
    @Test
    void summaryReturnsEmptyShapeForUserWithoutAttempts() {
        when(attemptDao.findByUserBetween(anyLong(), any(), any())).thenReturn(List.of());
        when(adminUserAttemptQueryDao.countByUser(USER_ID)).thenReturn(0L);
        when(adminUserAttemptQueryDao.avgLatestScore(USER_ID)).thenReturn(null);
        when(adminUserAttemptQueryDao.findRecentItems(USER_ID, 8)).thenReturn(List.of());

        AdminUserAttemptSummaryView view = service.summary(USER_ID);

        assertThat(view.metrics().totalAttempts()).isZero();
        assertThat(view.metrics().avgScore()).isNull();
        assertThat(view.metrics().activeDays30()).isZero();
        assertThat(view.metrics().streakDays()).isZero();
        assertThat(view.heat()).hasSize(30).containsOnly(0);
        assertThat(view.items()).isEmpty();
    }

    /** 有作答：热区按本地日界计数（末位今天）、活跃天数=非零桶数、streak 从今天连续回数。 */
    @Test
    void summaryAggregatesHeatActiveDaysAndStreakByLocalDay() {
        LocalDate today = LocalDate.now(ZONE);
        Instant nowAt = today.atTime(10, 0).atZone(ZONE).toInstant();
        Instant todaySecond = today.atTime(20, 0).atZone(ZONE).toInstant();
        Instant yesterdayAt = today.minusDays(1).atTime(9, 0).atZone(ZONE).toInstant();
        Instant tenDaysAgoAt = today.minusDays(10).atTime(9, 0).atZone(ZONE).toInstant();
        when(attemptDao.findByUserBetween(anyLong(), any(), any()))
                .thenReturn(
                        List.of(
                                attemptAt(tenDaysAgoAt),
                                attemptAt(yesterdayAt),
                                attemptAt(nowAt),
                                attemptAt(todaySecond)));
        // 窗口外的历史作答只计入 totalAttempts，不进热区与 streak。
        when(adminUserAttemptQueryDao.countByUser(USER_ID)).thenReturn(5L);
        when(adminUserAttemptQueryDao.avgLatestScore(USER_ID)).thenReturn(70);
        Item row =
                new Item(
                        "3f0e5c1a-0000-0000-0000-000000000001",
                        "01JAAAAAAAAAAAAAAAAAAAAAAAAA",
                        "他昨晚没有出现在会议上。",
                        null,
                        "FREE",
                        "FIRST",
                        null,
                        nowAt);
        when(adminUserAttemptQueryDao.findRecentItems(USER_ID, 8)).thenReturn(List.of(row));

        AdminUserAttemptSummaryView view = service.summary(USER_ID);

        assertThat(view.metrics().totalAttempts()).isEqualTo(5);
        assertThat(view.metrics().avgScore()).isEqualTo(70);
        assertThat(view.metrics().activeDays30()).isEqualTo(3);
        assertThat(view.metrics().streakDays()).isEqualTo(2);
        assertThat(view.heat()).hasSize(30);
        assertThat(view.heat().get(29)).isEqualTo(2);
        assertThat(view.heat().get(28)).isEqualTo(1);
        assertThat(view.heat().get(19)).isEqualTo(1);
        assertThat(view.heat().stream().filter(count -> count > 0).count()).isEqualTo(3);
        assertThat(view.items()).containsExactly(row);
    }

    /** 今天未练：streak 从昨天起算（不惩罚当天中断），与练习端同口径。 */
    @Test
    void summaryCountsStreakFromYesterdayWhenTodayIsIdle() {
        LocalDate today = LocalDate.now(ZONE);
        when(attemptDao.findByUserBetween(anyLong(), any(), any()))
                .thenReturn(
                        List.of(
                                attemptAt(today.minusDays(1).atTime(9, 0).atZone(ZONE).toInstant()),
                                attemptAt(
                                        today.minusDays(2).atTime(9, 0).atZone(ZONE).toInstant())));
        when(adminUserAttemptQueryDao.countByUser(USER_ID)).thenReturn(2L);
        when(adminUserAttemptQueryDao.avgLatestScore(USER_ID)).thenReturn(null);
        when(adminUserAttemptQueryDao.findRecentItems(USER_ID, 8)).thenReturn(List.of());

        AdminUserAttemptSummaryView view = service.summary(USER_ID);

        assertThat(view.metrics().streakDays()).isEqualTo(2);
        assertThat(view.metrics().activeDays30()).isEqualTo(2);
        assertThat(view.heat().get(29)).isZero();
        assertThat(view.heat().get(28)).isEqualTo(1);
    }

    /** streak 窗口边界：与练习端 streakDays 同窗口（今天前 60 个本地日界）。 */
    @Test
    void summaryReadsSixtyDayWindowForStreakAndHeat() {
        when(attemptDao.findByUserBetween(anyLong(), any(), any())).thenReturn(List.of());
        when(adminUserAttemptQueryDao.countByUser(USER_ID)).thenReturn(0L);
        when(adminUserAttemptQueryDao.avgLatestScore(USER_ID)).thenReturn(null);
        when(adminUserAttemptQueryDao.findRecentItems(USER_ID, 8)).thenReturn(List.of());

        service.summary(USER_ID);

        LocalDate today = LocalDate.now(ZONE);
        ArgumentCaptor<Instant> startCaptor = ArgumentCaptor.forClass(Instant.class);
        ArgumentCaptor<Instant> endCaptor = ArgumentCaptor.forClass(Instant.class);
        verify(attemptDao).findByUserBetween(anyLong(), startCaptor.capture(), endCaptor.capture());
        assertThat(startCaptor.getValue())
                .isEqualTo(today.minusDays(59).atStartOfDay(ZONE).toInstant());
        assertThat(endCaptor.getValue())
                .isEqualTo(today.plusDays(1).atStartOfDay(ZONE).toInstant());
    }

    /** 构造指定提交时间的作答记录（内容字段对聚合无影响）。 */
    private static Attempt attemptAt(Instant createdAt) {
        return Attempt.create(
                "3f0e5c1a-0000-0000-0000-00000000000" + (createdAt.getEpochSecond() % 10),
                USER_ID,
                null,
                "01JAAAAAAAAAAAAAAAAAAAAAAAAA",
                1L,
                1,
                Attempt.AttemptMode.CLOZE,
                Attempt.AttemptKind.FIRST,
                null,
                "{}",
                "answer-hash",
                (short) 0,
                null,
                null,
                createdAt);
    }
}
