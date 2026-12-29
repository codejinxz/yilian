package io.github.codejinxz.yilian.modules.admin.dao.mybatis;

import io.github.codejinxz.yilian.modules.admin.dao.AdminAuditEventDao;
import io.github.codejinxz.yilian.modules.admin.dao.AdminAuditEventRow;

import org.springframework.stereotype.Repository;

/** {@link AdminAuditEventDao} 的 MyBatis 适配器；append-only 单行写入，回读自增主键。 */
@Repository
public class MyBatisAdminAuditEventDao implements AdminAuditEventDao {

    private final AdminAuditEventMapper mapper;

    /**
     * 注入审计事件写入 Mapper。
     *
     * @param mapper MyBatis Mapper
     */
    public MyBatisAdminAuditEventDao(AdminAuditEventMapper mapper) {
        this.mapper = mapper;
    }

    /**
     * 追加一条审计事件行。
     *
     * @param row 写入行
     * @return 数据库生成的审计行 id
     * @throws IllegalStateException 数据库未回传自增主键时抛出（不该发生，防御性收敛）
     */
    @Override
    public long insert(AdminAuditEventRow row) {
        AdminAuditEventInsert insert =
                new AdminAuditEventInsert(
                        row.traceId(),
                        row.actorId(),
                        row.actorName(),
                        row.actorRole(),
                        row.clientIp(),
                        row.requestMethod(),
                        row.requestPath(),
                        row.action(),
                        row.targetType(),
                        row.targetId(),
                        row.reason());
        mapper.insert(insert);
        Long id = insert.getId();
        if (id == null) {
            throw new IllegalStateException("admin_audit_log 未返回自增主键");
        }
        return id;
    }
}
