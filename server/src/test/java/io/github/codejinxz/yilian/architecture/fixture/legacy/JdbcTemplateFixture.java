package io.github.codejinxz.yilian.architecture.fixture.legacy;

import org.springframework.jdbc.core.JdbcTemplate;

/** 分层规则自检夹具：故意依赖 JdbcTemplate，作为 Spring JDBC 模板禁用规则判红的样本。 */
public final class JdbcTemplateFixture {

    private final JdbcTemplate jdbcTemplate;

    /**
     * 构造时注入 JdbcTemplate，形成被规则禁止的依赖边。
     *
     * @param jdbcTemplate Spring JDBC 模板
     */
    public JdbcTemplateFixture(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    /**
     * 返回模板引用，避免字段被优化掉。
     *
     * @return JdbcTemplate
     */
    public JdbcTemplate template() {
        return jdbcTemplate;
    }
}
