package io.github.codejinxz.yilian.support;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;

/**
 * 集成测试数据库基建：统一「幂等建库」与凭据读取。
 *
 * <p>为什么存在：数据源统一由 {@code application-test.yml} 按环境变量提供，本类负责在 Spring 上下文启动前幂等建库， 避免单类运行或 CI 空实例上直接
 * {@code Unknown database} 失败，也避免各测试类重复硬编码数据源与口令。
 *
 * <p><strong>前置条件</strong>：可用的 MySQL 8 实例。凭据按「环境变量 &gt; 文档化 dev 默认值」 读取（与 application-test.yml
 * 同步）：未设置 {@code YILIAN_TEST_DB_*} 时回落到本机开发默认 {@code root / 123456}——该值是**文档化本机 dev 凭据，不是机密**，仅限
 * 本机开发，禁止复用到共享/生产环境；CI 必须用 {@code YILIAN_TEST_DB_PASSWORD} 覆盖注入。 MySQL 不可达时显式失败并给出可操作的提示——刻意不
 * skip，避免集成测试被静默跳过。
 */
public final class TestDatabases {

    /** 测试库主机；与 application-test.yml 的数据源 URL 同源。 */
    private static final String HOST = env("YILIAN_TEST_DB_HOST", "localhost");

    /** 测试库端口。 */
    private static final String PORT = env("YILIAN_TEST_DB_PORT", "3306");

    /** 测试库账号。 */
    private static final String USERNAME = env("YILIAN_TEST_DB_USERNAME", "root");

    /** 测试库口令；缺省回落到文档化的本机 dev 默认值（非机密，仅限本机开发，禁止复用到 共享/生产；CI 必须用环境变量覆盖注入随机口令）。 */
    private static final String PASSWORD = env("YILIAN_TEST_DB_PASSWORD", "123456");

    /** 测试库名。 */
    private static final String DATABASE = env("YILIAN_TEST_DB_NAME", "yilian_test");

    /** 明确禁止作为测试目标的系统库与业务默认库名；命中即拒绝连接与建库。 */
    private static final Set<String> FORBIDDEN_DATABASES =
            Set.of("mysql", "information_schema", "performance_schema", "sys", "yilian");

    /** 测试库名只允许字母、数字与下划线：拒绝空白、反引号、分号与连接串注入片段。 */
    private static final Pattern VALID_DATABASE_NAME = Pattern.compile("[A-Za-z0-9_]+");

    /** 与 application-test.yml 一致的连接参数（UTC 会话时区 + 显式超时，快速失败）。 */
    private static final String PARAMETERS =
            "useUnicode=true&characterEncoding=utf8&connectionTimeZone=UTC"
                    + "&forceConnectionTimeZoneToSession=true&allowPublicKeyRetrieval=true"
                    + "&useSSL=false&connectTimeout=5000&socketTimeout=10000";

    private static final AtomicBoolean ENSURED = new AtomicBoolean(false);

    private TestDatabases() {}

    /**
     * 幂等创建测试库；同 JVM 内多个测试类共享，只建一次。
     *
     * <p>连接失败时抛出带修复指引的异常，让「环境没准备好」在类加载阶段显式失败， 而不是被误读为业务缺陷。
     *
     * @throws IllegalStateException MySQL 不可达或建库失败
     */
    public static void ensureDatabase() {
        validateTestDatabaseName(DATABASE);
        if (!ENSURED.compareAndSet(false, true)) {
            return;
        }
        String serverUrl = "jdbc:mysql://" + HOST + ":" + PORT + "/?" + PARAMETERS;
        try (Connection connection = DriverManager.getConnection(serverUrl, USERNAME, PASSWORD);
                Statement statement = connection.createStatement()) {
            statement.execute(
                    "CREATE DATABASE IF NOT EXISTS `"
                            + DATABASE
                            + "` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci");
        } catch (SQLException exception) {
            throw new IllegalStateException(
                    "无法连接 MySQL（"
                            + HOST
                            + ":"
                            + PORT
                            + "，账号 "
                            + USERNAME
                            + "）或无法创建测试库 "
                            + DATABASE
                            + "；本机默认按文档化 dev 凭据 root/123456 连接，"
                            + "可用 YILIAN_TEST_DB_* 环境变量覆盖（详见 docs/BOOTSTRAP.md §5）；"
                            + "集成测试不会跳过",
                    exception);
        }
    }

    /**
     * 校验测试库名必须明显是测试库：包含 {@code _test} 且不是系统库或业务默认库。
     *
     * <p>这是防误连硬保护：环境变量写错时在连接数据库前显式失败，避免集成测试清库逻辑打到开发库或系统库。
     *
     * @param database 待校验的库名
     * @throws IllegalStateException 库名为空、命中禁用名单或不包含 {@code _test} 时抛出
     */
    static void validateTestDatabaseName(String database) {
        if (database == null || database.isBlank()) {
            throw new IllegalStateException("测试库名不能为空；请设置 YILIAN_TEST_DB_NAME 为包含 _test 的独立测试库");
        }
        if (!VALID_DATABASE_NAME.matcher(database).matches()) {
            throw new IllegalStateException(
                    "测试库名只能包含字母、数字与下划线：" + database + "；请设置合规的独立测试库（如 yilian_test）");
        }
        String normalized = database.toLowerCase(Locale.ROOT);
        if (FORBIDDEN_DATABASES.contains(normalized)) {
            throw new IllegalStateException(
                    "拒绝将测试库指向系统库或业务库：" + database + "；请使用独立测试库（库名包含 _test）");
        }
        if (!normalized.contains("_test")) {
            throw new IllegalStateException(
                    "测试库名必须包含 _test 以证明是独立测试库，当前为："
                            + database
                            + "；请设置 YILIAN_TEST_DB_NAME（如 yilian_test）");
        }
    }

    /**
     * 读取可覆盖的环境变量，未设置或空白时用默认值。
     *
     * @param name 环境变量名
     * @param fallback 默认值
     * @return 非空环境变量值或默认值
     */
    private static String env(String name, String fallback) {
        String value = System.getenv(name);
        return value == null || value.isBlank() ? fallback : value;
    }
}
