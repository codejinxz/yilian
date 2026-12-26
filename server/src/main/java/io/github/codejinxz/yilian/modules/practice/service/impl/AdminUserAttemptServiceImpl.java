package io.github.codejinxz.yilian.modules.practice.service.impl;

import io.github.codejinxz.yilian.modules.practice.dao.AdminUserAttemptQueryDao;
import io.github.codejinxz.yilian.modules.practice.dao.AttemptDao;
import io.github.codejinxz.yilian.modules.practice.entity.Attempt;
import io.github.codejinxz.yilian.modules.practice.service.AdminUserAttemptService;
import io.github.codejinxz.yilian.modules.practice.service.vo.AdminUserAttemptSummaryView;
import io.github.codejinxz.yilian.modules.practice.service.vo.AdminUserAttemptSummaryView.Metrics;
import io.github.codejinxz.yilian.modules.system.service.UserAccountService;
import io.github.codejinxz.yilian.modules.system.service.dto.UserSettings;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 用户练习记录汇总实现：指标/热区日界用目标用户的 IANA 时区（与练习端 today 同源）。
 *
 * <p>用户存在性与时区经 system 模块 {@link UserAccountService} 取得——用户不存在时该调用 抛 40400「用户不存在」，与既有管理端用户端点同口径；
 * 已删用户的记录按只读语义仍可查看（答题记录只增不改）。streak 与热区共用 60 天窗口的一次区间读， 复用练习端 streakDays 的聚合方式。
 */
@Service
public class AdminUserAttemptServiceImpl implements AdminUserAttemptService {

    /** 抽屉「最近练习」固定展示条数，与前端演示契约一致。 */
    private static final int RECENT_LIMIT = 8;

    /** streak 回看窗口（60 天）：与练习端 streakDays 相同，防止长区间全量扫描。 */
    private static final int STREAK_WINDOW_DAYS = 60;

    /** 热区桶数：固定 30 天、升序排列。 */
    private static final int HEAT_DAYS = 30;

    private final AdminUserAttemptQueryDao adminUserAttemptQueryDao;

    private final AttemptDao attemptDao;

    private final UserAccountService userAccountService;

    /**
     * @param adminUserAttemptQueryDao 汇总查询 Dao（MyBatis）
     * @param attemptDao 提交读 Dao（streak/热区内存聚合）
     * @param userAccountService 账号服务（system 模块接口）：存在性校验与时区
     */
    public AdminUserAttemptServiceImpl(
            AdminUserAttemptQueryDao adminUserAttemptQueryDao,
            AttemptDao attemptDao,
            UserAccountService userAccountService) {
        this.adminUserAttemptQueryDao = adminUserAttemptQueryDao;
        this.attemptDao = attemptDao;
        this.userAccountService = userAccountService;
    }

    @Override
    @Transactional(readOnly = true)
    public AdminUserAttemptSummaryView summary(long userId) {
        UserSettings settings = userAccountService.getSettings(userId);
        ZoneId zone = ZoneId.of(settings.timezone());
        LocalDate today = LocalDate.now(zone);

        List<Attempt> recent =
                attemptDao.findByUserBetween(
                        userId,
                        today.minusDays(STREAK_WINDOW_DAYS - 1).atStartOfDay(zone).toInstant(),
                        today.plusDays(1).atStartOfDay(zone).toInstant());
        Map<LocalDate, Long> countsByDay =
                recent.stream()
                        .collect(
                                Collectors.groupingBy(
                                        attempt ->
                                                attempt.getCreatedAt().atZone(zone).toLocalDate(),
                                        Collectors.counting()));

        List<Integer> heat = heatBuckets(today, countsByDay);
        // 近 30 天活跃天数 = 热区非零桶数：热区即「最近 30 个本地日界」的逐日计数。
        int activeDays30 = (int) heat.stream().filter(count -> count > 0).count();
        int streakDays = streakDays(countsByDay, today);
        Metrics metrics =
                new Metrics(
                        adminUserAttemptQueryDao.countByUser(userId),
                        adminUserAttemptQueryDao.avgLatestScore(userId),
                        activeDays30,
                        streakDays);
        return new AdminUserAttemptSummaryView(
                metrics, heat, adminUserAttemptQueryDao.findRecentItems(userId, RECENT_LIMIT));
    }

    /**
     * 近 30 天热区桶：下标 0 为 29 天前的本地日界，末位为今天。
     *
     * @param today 用户本地今天
     * @param countsByDay 本地日界 → 作答数
     * @return 固定 30 桶的逐日作答数
     */
    private List<Integer> heatBuckets(LocalDate today, Map<LocalDate, Long> countsByDay) {
        List<Integer> heat = new ArrayList<>(HEAT_DAYS);
        for (int offset = HEAT_DAYS - 1; offset >= 0; offset--) {
            heat.add(countsByDay.getOrDefault(today.minusDays(offset), 0L).intValue());
        }
        return heat;
    }

    /**
     * 连续练习天数：以用户本地日界回数；今天未练则从昨天起算（与练习端 streakDays 同口径）。
     *
     * @param countsByDay 本地日界 → 作答数
     * @param today 用户本地今天
     * @return 连续天数
     */
    private int streakDays(Map<LocalDate, Long> countsByDay, LocalDate today) {
        int streak = 0;
        LocalDate cursor = countsByDay.containsKey(today) ? today : today.minusDays(1);
        while (countsByDay.containsKey(cursor)) {
            streak++;
            cursor = cursor.minusDays(1);
        }
        return streak;
    }
}
