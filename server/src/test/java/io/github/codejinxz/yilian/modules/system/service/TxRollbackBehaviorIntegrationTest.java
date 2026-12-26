package io.github.codejinxz.yilian.modules.system.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.codejinxz.yilian.modules.system.dao.AppSettingDao;
import io.github.codejinxz.yilian.support.TestDatabases;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.time.Instant;

/**
 * 受检异常回滚行为测试：写事务必须显式 rollbackFor = Exception.class。
 *
 * <p>事务方法内抛 {@link IOException} 时，已写入的行必须全部回滚；对照组方法带属性但缺
 * rollbackFor，证明缺省回滚规则（只回滚非受检异常）会让受检异常静默提交——这是约定存在的 理由。探针 bean 只存在于本测试，写入使用 app_settings
 * 的专用键前缀，清理只删探针行。
 */
@SpringBootTest(
        properties = {
            "yilian.ratelimit.enabled=false",
            "yilian.security.captcha.enabled=false",
            "management.health.redis.enabled=false"
        })
@ActiveProfiles("test")
@Import(TxRollbackBehaviorIntegrationTest.TxProbe.class)
class TxRollbackBehaviorIntegrationTest {

    /** 测试专用 app_settings 键前缀：清理只删本类写入的探针行，不碰种子数据。 */
    private static final String KEY_PREFIX = "tx-probe-";

    @Autowired private TxProbe probe;

    @Autowired private AppSettingDao appSettingDao;

    @Autowired private JdbcTemplate jdbcTemplate;

    static {
        TestDatabases.ensureDatabase();
    }

    @AfterEach
    void cleanProbeRows() {
        jdbcTemplate.update("DELETE FROM app_settings WHERE `key` LIKE ?", KEY_PREFIX + "%");
    }

    /** 正向：rollbackFor = Exception.class 生效，事务内抛 IOException 后写行不落库。 */
    @Test
    void checkedExceptionWithRollbackForLeavesNoRow() throws IOException {
        String key = KEY_PREFIX + "rolled-back";
        assertThatThrownBy(() -> probe.writeThenCheckedThrow(key)).isInstanceOf(IOException.class);
        assertThat(appSettingDao.findByKey(key)).isEmpty();
    }

    /** 对照组：带属性但缺 rollbackFor，受检异常按缺省规则提交，写行仍在库中。 */
    @Test
    void checkedExceptionWithoutRollbackRuleCommits_control() throws IOException {
        String key = KEY_PREFIX + "committed";
        assertThatThrownBy(() -> probe.writeThenCheckedThrowDefaultRule(key))
                .isInstanceOf(IOException.class);
        assertThat(appSettingDao.findByKey(key)).isPresent();
    }

    /** 事务探针 bean：把回滚语义做成可断言的最小样本。 */
    @TestConfiguration
    static class TxProbe {

        @Autowired private AppSettingDao appSettingDao;

        /** 显式声明 rollbackFor：受检异常也回滚，约定的正向样本。 */
        @Transactional(rollbackFor = Exception.class)
        public void writeThenCheckedThrow(String key) throws IOException {
            appSettingDao.upsert(key, "\"probe\"", "受检异常回滚测试", null, Instant.now());
            throw new IOException("事务内模拟受检异常");
        }

        /** 对照组：显式传播属性但缺 rollbackFor，缺省规则只回滚非受检异常。 */
        @Transactional(propagation = Propagation.REQUIRED)
        public void writeThenCheckedThrowDefaultRule(String key) throws IOException {
            appSettingDao.upsert(key, "\"probe\"", "缺省回滚规则对照", null, Instant.now());
            throw new IOException("事务内模拟受检异常");
        }
    }
}
