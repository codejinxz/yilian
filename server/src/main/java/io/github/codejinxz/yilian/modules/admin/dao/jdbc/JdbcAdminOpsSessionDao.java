package io.github.codejinxz.yilian.modules.admin.dao.jdbc;

import io.github.codejinxz.yilian.modules.admin.dao.AdminOpsSessionDao;
import io.github.codejinxz.yilian.modules.admin.dao.AdminOpsSessionRow;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.util.List;

/** {@link AdminOpsSessionDao} 的 JdbcTemplate 实现；spring_session 为框架托管表，不建 JPA/MyBatis 双映射。 */
@Repository
public class JdbcAdminOpsSessionDao implements AdminOpsSessionDao {

    private static final String PAGE_SQL =
            "SELECT s.PRIMARY_ID, s.SESSION_ID, s.PRINCIPAL_NAME, s.CREATION_TIME,"
                    + " s.LAST_ACCESS_TIME, u.username FROM spring_session s"
                    + " LEFT JOIN users u ON u.username = s.PRINCIPAL_NAME"
                    + " WHERE s.EXPIRY_TIME > ? ORDER BY s.LAST_ACCESS_TIME DESC LIMIT ? OFFSET ?";

    private static final String COUNT_SQL =
            "SELECT COUNT(*) FROM spring_session WHERE EXPIRY_TIME > ?";

    private static final RowMapper<AdminOpsSessionRow> ROW_MAPPER =
            (rs, rowNum) ->
                    new AdminOpsSessionRow(
                            rs.getString("PRIMARY_ID"),
                            rs.getString("SESSION_ID"),
                            rs.getString("PRINCIPAL_NAME"),
                            rs.getString("username"),
                            rs.getLong("CREATION_TIME"),
                            rs.getLong("LAST_ACCESS_TIME"));

    private final JdbcTemplate jdbcTemplate;

    /**
     * @param jdbcTemplate 共享数据源上的 JDBC 模板
     */
    public JdbcAdminOpsSessionDao(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    @Override
    public List<AdminOpsSessionRow> page(long expiryAfterMillis, int limit, int offset) {
        return jdbcTemplate.query(PAGE_SQL, ROW_MAPPER, expiryAfterMillis, limit, offset);
    }

    @Override
    public long count(long expiryAfterMillis) {
        Long total = jdbcTemplate.queryForObject(COUNT_SQL, Long.class, expiryAfterMillis);
        return total == null ? 0L : total;
    }

    @Override
    public String principalName(String primaryId) {
        // 会话不存在是预期分支（并发吊销/过期清理），不用 queryForObject——它对空结果抛异常而非回 null。
        List<String> names =
                jdbcTemplate.query(
                        "SELECT PRINCIPAL_NAME FROM spring_session WHERE PRIMARY_ID = ?",
                        (rs, rowNum) -> rs.getString(1),
                        primaryId);
        return names.isEmpty() ? null : names.get(0);
    }

    @Override
    public int deleteByPrimaryId(String primaryId) {
        return jdbcTemplate.update("DELETE FROM spring_session WHERE PRIMARY_ID = ?", primaryId);
    }
}
