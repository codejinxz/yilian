package io.github.codejinxz.yilian.modules.admin.service;

import io.github.codejinxz.yilian.common.api.PageResponse;
import io.github.codejinxz.yilian.modules.admin.service.vo.AdminOpsSessionView;
import io.github.codejinxz.yilian.modules.admin.service.vo.OpsRateLimitsView;

/**
 * 运维页用例（API §8.21–§8.23）：refresh 会话分页视图、手动吊销与 Redis 限流投影。
 *
 * <p>会话数据是 Spring Session JDBC 的托管表（无业务实体映射）；吊销=删除会话行， 是 Spring Session 的原生失效语义，答题记录与审计的只增不改约定不受影响。
 */
public interface AdminOpsService {

    /**
     * 分页查询未过期会话，按最后访问时间倒序。
     *
     * @param page 页码，从 1 开始
     * @param size 每页大小（1–100）
     * @return 分页会话视图
     * @throws io.github.codejinxz.yilian.common.api.BusinessException 分页参数越界（40004）
     */
    PageResponse<AdminOpsSessionView> listSessions(int page, int size);

    /**
     * 手动吊销单个 refresh 会话：审计先行落库后删除会话行（同一事务，吊销失败随回滚）。
     *
     * @param actorId 操作管理员 id
     * @param actorName 操作管理员用户名
     * @param actorRole 操作管理员角色
     * @param sessionId 会话行主键（spring_session.PRIMARY_ID）
     * @param reason 吊销原因，可空，随审计落库
     * @throws io.github.codejinxz.yilian.common.api.BusinessException 会话不存在（40400）
     */
    void revokeSession(
            Long actorId, String actorName, String actorRole, String sessionId, String reason);

    /**
     * Redis 限流计数投影（键归类/计数/窗口）；Redis 不可用降级为空列表加提示，不阻塞主链路。
     *
     * @return 限流投影视图
     */
    OpsRateLimitsView rateLimits();
}
