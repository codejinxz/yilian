package io.github.codejinxz.yilian.common.dao.mybatis;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** {@code admin_audit_log} 操作日志写入 Mapper：SQL 在 {@code mapper/OperationLogMapper.xml}。 */
@Mapper
public interface OperationLogMapper {

    /**
     * 追加一条操作审计记录。
     *
     * @param traceId 请求追踪 id
     * @param module 归一后的模块名
     * @param actorId 操作者 id，系统任务为空
     * @param actorName 操作者用户名快照
     * @param actorRole 操作者角色快照
     * @param clientIp 客户端 IP，可空
     * @param action 动作名
     * @param targetType 对象类型，可空
     * @param targetId 对象标识，可空
     * @param reason 操作原因，可空
     * @param outcome 结果（SUCCESS/FAILURE）
     * @param durationMs 耗时毫秒
     * @param requestMethod 请求方法，可空
     * @param requestPath 请求路径，可空
     * @return 影响行数
     */
    int insert(
            @Param("traceId") String traceId,
            @Param("module") String module,
            @Param("actorId") Long actorId,
            @Param("actorName") String actorName,
            @Param("actorRole") String actorRole,
            @Param("clientIp") String clientIp,
            @Param("action") String action,
            @Param("targetType") String targetType,
            @Param("targetId") String targetId,
            @Param("reason") String reason,
            @Param("outcome") String outcome,
            @Param("durationMs") Integer durationMs,
            @Param("requestMethod") String requestMethod,
            @Param("requestPath") String requestPath);
}
