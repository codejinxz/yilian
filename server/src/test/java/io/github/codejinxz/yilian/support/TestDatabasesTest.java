package io.github.codejinxz.yilian.support;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** {@link TestDatabases} 测试库名硬保护的拒绝与放行用例。 */
class TestDatabasesTest {

    /** 含 _test 的独立测试库名（含环境变量常见写法）放行。 */
    @Test
    @DisplayName("[AC-3] 含 _test 的测试库名放行")
    void acceptsClearlyTestDatabases() {
        assertThatCode(() -> TestDatabases.validateTestDatabaseName("yilian_test"))
                .doesNotThrowAnyException();
        assertThatCode(() -> TestDatabases.validateTestDatabaseName("yilian_test_020"))
                .doesNotThrowAnyException();
        assertThatCode(() -> TestDatabases.validateTestDatabaseName("ci_TEST_suite"))
                .doesNotThrowAnyException();
    }

    /** 业务默认库、系统库、缺少 _test 的库名与空值一律拒绝。 */
    @Test
    @DisplayName("[AC-3] 非测试库名在连接前拒绝")
    void rejectsNonTestDatabases() {
        for (String forbidden :
                new String[] {
                    "yilian",
                    "mysql",
                    "information_schema",
                    "performance_schema",
                    "sys",
                    "test",
                    "yilian_dev",
                    "",
                    " ",
                    "yilian_test?allowLoadLocalInfile=true",
                    "yilian_test;DROP DATABASE yilian",
                    "`yilian_test`",
                    "yilian_test x",
                    "yilian_test\n"
                }) {
            assertThatThrownBy(() -> TestDatabases.validateTestDatabaseName(forbidden))
                    .as("库名 %s 应被拒绝", forbidden)
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageContaining("测试库");
        }
        assertThatThrownBy(() -> TestDatabases.validateTestDatabaseName(null))
                .isInstanceOf(IllegalStateException.class);
    }
}
