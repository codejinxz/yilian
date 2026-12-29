package io.github.codejinxz.yilian.modules.admin.dao.mybatis;

/**
 * {@code admin_audit_log} 审计事件插入参数（含回填自增主键的可写槽位）。
 *
 * <p>MyBatis 的 {@code useGeneratedKeys} 需要把主键写回参数对象，因此不能用不可变 record； 该类型只作为 Mapper 参数，业务代码仍传递
 * {@code AdminAuditEventRow}。
 */
public class AdminAuditEventInsert {

    private final String traceId;
    private final Long actorId;
    private final String actorName;
    private final String actorRole;
    private final String clientIp;
    private final String requestMethod;
    private final String requestPath;
    private final String action;
    private final String targetType;
    private final String targetId;
    private final String reason;

    /** 数据库回填的自增主键。 */
    private Long id;

    /**
     * 构造待插入的审计行参数。
     *
     * @param traceId 请求追踪 id，可空
     * @param actorId 操作管理员 id，可空
     * @param actorName 操作管理员用户名
     * @param actorRole 操作管理员角色，可空
     * @param clientIp 客户端 IP，可空
     * @param requestMethod 请求方法，可空
     * @param requestPath 请求路径，可空
     * @param action 审计动作
     * @param targetType 对象类型，可空
     * @param targetId 对象标识，可空
     * @param reason 操作原因，可空
     */
    public AdminAuditEventInsert(
            String traceId,
            Long actorId,
            String actorName,
            String actorRole,
            String clientIp,
            String requestMethod,
            String requestPath,
            String action,
            String targetType,
            String targetId,
            String reason) {
        this.traceId = traceId;
        this.actorId = actorId;
        this.actorName = actorName;
        this.actorRole = actorRole;
        this.clientIp = clientIp;
        this.requestMethod = requestMethod;
        this.requestPath = requestPath;
        this.action = action;
        this.targetType = targetType;
        this.targetId = targetId;
        this.reason = reason;
    }

    /**
     * 请求追踪 id。
     *
     * @return traceId，可空
     */
    public String getTraceId() {
        return traceId;
    }

    /**
     * 操作管理员 id。
     *
     * @return actorId，可空
     */
    public Long getActorId() {
        return actorId;
    }

    /**
     * 操作管理员用户名。
     *
     * @return actorName
     */
    public String getActorName() {
        return actorName;
    }

    /**
     * 操作管理员角色。
     *
     * @return actorRole，可空
     */
    public String getActorRole() {
        return actorRole;
    }

    /**
     * 客户端 IP。
     *
     * @return clientIp，可空
     */
    public String getClientIp() {
        return clientIp;
    }

    /**
     * 请求方法。
     *
     * @return requestMethod，可空
     */
    public String getRequestMethod() {
        return requestMethod;
    }

    /**
     * 请求路径。
     *
     * @return requestPath，可空
     */
    public String getRequestPath() {
        return requestPath;
    }

    /**
     * 审计动作。
     *
     * @return action
     */
    public String getAction() {
        return action;
    }

    /**
     * 对象类型。
     *
     * @return targetType，可空
     */
    public String getTargetType() {
        return targetType;
    }

    /**
     * 对象标识。
     *
     * @return targetId，可空
     */
    public String getTargetId() {
        return targetId;
    }

    /**
     * 操作原因。
     *
     * @return reason，可空
     */
    public String getReason() {
        return reason;
    }

    /**
     * 数据库回填的自增主键。
     *
     * @return 主键；插入前为 null
     */
    public Long getId() {
        return id;
    }

    /**
     * 回填自增主键（由 MyBatis 调用）。
     *
     * @param id 数据库生成的主键
     */
    public void setId(Long id) {
        this.id = id;
    }
}
