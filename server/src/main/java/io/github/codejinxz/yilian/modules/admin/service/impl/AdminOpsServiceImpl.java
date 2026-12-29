package io.github.codejinxz.yilian.modules.admin.service.impl;

import io.github.codejinxz.yilian.common.api.ApiCode;
import io.github.codejinxz.yilian.common.api.BusinessException;
import io.github.codejinxz.yilian.common.api.PageResponse;
import io.github.codejinxz.yilian.common.ratelimit.RateLimitProjection;
import io.github.codejinxz.yilian.common.ratelimit.RateLimitService;
import io.github.codejinxz.yilian.common.ratelimit.RateLimitSnapshot;
import io.github.codejinxz.yilian.modules.admin.dao.AdminOpsSessionDao;
import io.github.codejinxz.yilian.modules.admin.dao.AdminOpsSessionRow;
import io.github.codejinxz.yilian.modules.admin.service.AdminAuditEventService;
import io.github.codejinxz.yilian.modules.admin.service.AdminOpsService;
import io.github.codejinxz.yilian.modules.admin.service.vo.AdminOpsSessionView;
import io.github.codejinxz.yilian.modules.admin.service.vo.OpsRateLimitView;
import io.github.codejinxz.yilian.modules.admin.service.vo.OpsRateLimitsView;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

/**
 * 运维页用例实现：会话视图为 spring_session 只读投影，吊销走「审计先行 → 删行」同事务， 限流投影是旁路读（Redis 故障降级不阻塞）。
 *
 * <p>吊销只删目标会话行，不递增该用户的会话纪元——纪元吊销是「按用户全量」语义， 单会话处置误伤其他在线会话等于越权范围；与在途刷新的并发交错收敛于该会话下一次请求 401。
 */
@Service
public class AdminOpsServiceImpl implements AdminOpsService {

    /** 限流投影条目上限（观测用途，不做分页）。 */
    private static final int RATE_LIMIT_PROJECTION_MAX = 100;

    /** 页码上限：拦住无意义的深翻页，并保证 offset 落在 int 表达范围内。 */
    private static final int MAX_PAGE = 10_000;

    private final AdminOpsSessionDao adminOpsSessionDao;

    private final AdminAuditEventService adminAuditEventService;

    private final RateLimitService rateLimitService;

    /**
     * @param adminOpsSessionDao 会话查询 Dao
     * @param adminAuditEventService 审计写入服务（admin 域）
     * @param rateLimitService Redis 限流器（键格式与降级语义的持有者）
     */
    public AdminOpsServiceImpl(
            AdminOpsSessionDao adminOpsSessionDao,
            AdminAuditEventService adminAuditEventService,
            RateLimitService rateLimitService) {
        this.adminOpsSessionDao = adminOpsSessionDao;
        this.adminAuditEventService = adminAuditEventService;
        this.rateLimitService = rateLimitService;
    }

    @Override
    public PageResponse<AdminOpsSessionView> listSessions(int page, int size) {
        if (page < 1 || page > MAX_PAGE || size < 1 || size > 100) {
            throw new BusinessException(ApiCode.INVALID_PAGINATION);
        }
        long now = System.currentTimeMillis();
        long offset = (long) (page - 1) * size;
        if (offset > Integer.MAX_VALUE) {
            throw new BusinessException(ApiCode.INVALID_PAGINATION);
        }
        List<AdminOpsSessionRow> rows = adminOpsSessionDao.page(now, size, (int) offset);
        long total = adminOpsSessionDao.count(now);
        return PageResponse.of(
                rows.stream().map(AdminOpsServiceImpl::toView).toList(), page, size, total);
    }

    @Override
    @Transactional(rollbackFor = Exception.class)
    public void revokeSession(
            Long actorId, String actorName, String actorRole, String sessionId, String reason) {
        if (sessionId == null || sessionId.isBlank()) {
            throw new BusinessException(ApiCode.NOT_FOUND, "会话不存在");
        }
        // 先定位再审计：会话不存在时不留审计行（未发生吊销；与查看原文 40403 不落审计同口径）。
        String principalName = adminOpsSessionDao.principalName(sessionId);
        if (principalName == null) {
            throw new BusinessException(ApiCode.NOT_FOUND, "会话不存在");
        }
        adminAuditEventService.recordRevokeSession(
                actorId, actorName, actorRole, sessionId, reason);
        if (adminOpsSessionDao.deleteByPrimaryId(sessionId) == 0) {
            // 定位与删除之间被并发吊销：抛错回滚，审计行随事务一起消失，不留「吊销未成却留痕」。
            throw new BusinessException(ApiCode.NOT_FOUND, "会话不存在");
        }
    }

    @Override
    public OpsRateLimitsView rateLimits() {
        RateLimitProjection projection = rateLimitService.projection(RATE_LIMIT_PROJECTION_MAX);
        if (projection.degraded()) {
            return OpsRateLimitsView.degradedProjection();
        }
        List<OpsRateLimitView> items =
                projection.items().stream().map(AdminOpsServiceImpl::toView).toList();
        return OpsRateLimitsView.ok(items);
    }

    /**
     * 查询行投影为视图；登录名以 users.username 归一，未映射（如已匿名化）回退 principal 原值。
     *
     * @param row 查询行
     * @return 会话视图
     */
    private static AdminOpsSessionView toView(AdminOpsSessionRow row) {
        String credential = row.sessionId() == null ? "" : row.sessionId();
        String digest = credential.length() <= 8 ? credential : credential.substring(0, 8) + "…";
        String username = row.username() == null ? row.principalName() : row.username();
        return new AdminOpsSessionView(
                row.primaryId(),
                digest,
                username,
                null,
                Instant.ofEpochMilli(row.creationTimeMillis()).toString(),
                Instant.ofEpochMilli(row.lastAccessTimeMillis()).toString());
    }

    /**
     * 限流键快照投影为视图。
     *
     * @param snapshot 键快照
     * @return 限流投影视图
     */
    private static OpsRateLimitView toView(RateLimitSnapshot snapshot) {
        return new OpsRateLimitView(
                snapshot.dimension(),
                snapshot.scene(),
                snapshot.target(),
                snapshot.count(),
                snapshot.windowSeconds());
    }
}
