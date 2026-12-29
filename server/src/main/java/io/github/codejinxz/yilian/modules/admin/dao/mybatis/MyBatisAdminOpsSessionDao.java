package io.github.codejinxz.yilian.modules.admin.dao.mybatis;

import io.github.codejinxz.yilian.modules.admin.dao.AdminOpsSessionDao;
import io.github.codejinxz.yilian.modules.admin.dao.AdminOpsSessionRow;

import org.springframework.stereotype.Repository;

import java.util.List;

/** {@link AdminOpsSessionDao} 的 MyBatis 适配器；spring_session 为框架托管表，不建 JPA 映射。 */
@Repository
public class MyBatisAdminOpsSessionDao implements AdminOpsSessionDao {

    private final AdminOpsSessionMapper mapper;

    /**
     * 注入运维会话 Mapper。
     *
     * @param mapper MyBatis Mapper
     */
    public MyBatisAdminOpsSessionDao(AdminOpsSessionMapper mapper) {
        this.mapper = mapper;
    }

    @Override
    public List<AdminOpsSessionRow> page(long expiryAfterMillis, int limit, int offset) {
        return mapper.page(expiryAfterMillis, limit, offset);
    }

    @Override
    public long count(long expiryAfterMillis) {
        return mapper.count(expiryAfterMillis);
    }

    @Override
    public String principalName(String primaryId) {
        return mapper.principalName(primaryId);
    }

    @Override
    public int deleteByPrimaryId(String primaryId) {
        // V10 后 spring_session_ATTRIBUTES 无物理外键，属性行必须在同一事务内显式清理；
        // 调用方 AdminOpsServiceImpl.revokeSession 持有写事务，会话删除失败时属性删除一并回滚。
        mapper.deleteAttributesByPrimaryId(primaryId);
        return mapper.deleteSessionByPrimaryId(primaryId);
    }
}
