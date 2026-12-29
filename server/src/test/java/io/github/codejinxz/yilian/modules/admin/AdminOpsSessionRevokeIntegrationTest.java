package io.github.codejinxz.yilian.modules.admin;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.codejinxz.yilian.support.InsecureCookieHandler;
import io.github.codejinxz.yilian.support.TestDatabases;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 手动吊销会话端到端集成测试：真实 MySQL + 真实 Spring Session JDBC + 真实 HTTP 的吊销闭环—— 建会话（登录）→ 管理员列表可见 → 审计先行落行 → 删行
 * → 原会话 refresh 401 → 重复吊销 40400。
 *
 * <p>前置条件与其他集成测试一致：可用 MySQL 与 {@code YILIAN_TEST_DB_*} 环境变量；不满足时显式失败，不 skip。
 */
@ActiveProfiles("test")
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "yilian.ratelimit.enabled=false",
            "yilian.security.captcha.enabled=false",
            "management.health.redis.enabled=false"
        })
class AdminOpsSessionRevokeIntegrationTest {

    private static final String VICTIM_USERNAME = "ops-victim";

    private static final String VICTIM_PASSWORD = "victim-password-054";

    private static final String ADMIN_USERNAME = "admin";

    private static final String TEST_ADMIN_PASSWORD = "test-admin-password";

    private static final Pattern CSRF_TOKEN = Pattern.compile("\"token\":\"([^\"]+)\"");

    private static final Pattern ACCESS_TOKEN = Pattern.compile("\"accessToken\":\"([^\"]+)\"");

    @Autowired private Environment environment;

    @Autowired private JdbcTemplate jdbcTemplate;

    @Autowired private PasswordEncoder passwordEncoder;

    private String baseUrl;

    static {
        TestDatabases.ensureDatabase();
    }

    /** 记录随机端口、清理上一用例的审计/会话/用户并准备 bootstrap 管理员与受害者账号。 */
    @BeforeEach
    void setUp() {
        baseUrl = "http://localhost:" + environment.getProperty("local.server.port");
        clean();
        jdbcTemplate.update("DELETE FROM spring_session_ATTRIBUTES");
        jdbcTemplate.update("DELETE FROM spring_session");
        jdbcTemplate.update("DELETE FROM users WHERE username = ?", VICTIM_USERNAME);
        int adminUpdated =
                jdbcTemplate.update(
                        "UPDATE users SET password_hash = ?, password_changed = TRUE, enabled = TRUE"
                                + " WHERE username = ?",
                        passwordEncoder.encode(TEST_ADMIN_PASSWORD),
                        ADMIN_USERNAME);
        assertThat(adminUpdated).as("bootstrap 管理员不存在，无法运行吊销集成测试").isEqualTo(1);
        int victimInserted =
                jdbcTemplate.update(
                        "INSERT INTO users (username, email, password_hash, role, enabled,"
                                + " password_changed) VALUES (?, ?, ?, 'USER', TRUE, TRUE)",
                        VICTIM_USERNAME,
                        "ops-victim@example.com",
                        passwordEncoder.encode(VICTIM_PASSWORD));
        assertThat(victimInserted).isEqualTo(1);
    }

    /** 用例后清理会话与受害者账号、本动作审计行，保证重复运行互不污染。 */
    @AfterEach
    void cleanAfter() {
        clean();
    }

    private void clean() {
        jdbcTemplate.update("DELETE FROM admin_audit_log WHERE action = 'OPS_REVOKE_SESSION'");
    }

    /**
     * [AC-2] 吊销闭环：受害者登录建会话 → 管理员列表可见（凭据只出摘要）→ 带原因吊销 → 审计落行 → 受害者原会话 refresh 401 → 重复吊销 40400
     * 且不重复落审计。
     */
    @Test
    @DisplayName("[AC-2] 建会话→吊销→原会话 401→审计落行")
    void ac2_revokeSessionEndToEnd() throws Exception {
        // 1. 受害者登录：真实 HTTP 建 refresh 会话（spring_session 行）。
        HttpClient victim = newClient();
        HttpResponse<String> victimLogin =
                send(
                        victim,
                        "POST",
                        "/api/auth/login",
                        "{\"username\":\""
                                + VICTIM_USERNAME
                                + "\",\"password\":\""
                                + VICTIM_PASSWORD
                                + "\"}",
                        Map.of("X-XSRF-TOKEN", csrfToken(victim)));
        assertThat(victimLogin.statusCode())
                .as("victim login body=%s", victimLogin.body())
                .isEqualTo(200);

        Map<String, Object> session =
                jdbcTemplate.queryForMap(
                        "SELECT PRIMARY_ID, SESSION_ID, PRINCIPAL_NAME FROM spring_session"
                                + " WHERE PRINCIPAL_NAME = ? LIMIT 1",
                        VICTIM_USERNAME);
        String primaryId = (String) session.get("PRIMARY_ID");
        String sessionId = (String) session.get("SESSION_ID");
        assertThat(primaryId).isNotBlank();
        assertThat(sessionId).isNotEqualTo(primaryId);
        // 显式补一条属性行作为锚点：V10 后无物理外键，吊销必须由应用显式清理属性表。
        jdbcTemplate.update(
                "INSERT INTO spring_session_ATTRIBUTES (SESSION_PRIMARY_ID, ATTRIBUTE_NAME,"
                        + " ATTRIBUTE_BYTES) VALUES (?, 'ops-revoke-probe', CONCAT('blob-', ?))",
                primaryId,
                primaryId);
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM spring_session_ATTRIBUTES"
                                        + " WHERE SESSION_PRIMARY_ID = ?",
                                Long.class,
                                primaryId))
                .isPositive();

        // 2. 管理员登录后拉会话列表：分页信封含目标会话，凭据 SESSION_ID 只出 8 位摘要。
        HttpClient admin = newClient();
        HttpResponse<String> adminLogin =
                send(
                        admin,
                        "POST",
                        "/api/auth/login",
                        "{\"username\":\""
                                + ADMIN_USERNAME
                                + "\",\"password\":\""
                                + TEST_ADMIN_PASSWORD
                                + "\"}",
                        Map.of("X-XSRF-TOKEN", csrfToken(admin)));
        assertThat(adminLogin.statusCode())
                .as("admin login body=%s", adminLogin.body())
                .isEqualTo(200);
        String adminToken = accessToken(adminLogin.body());
        HttpResponse<String> listResponse =
                send(
                        admin,
                        "GET",
                        "/api/admin/ops/sessions?page=1&size=20",
                        null,
                        Map.of("Authorization", "Bearer " + adminToken));
        assertThat(listResponse.statusCode())
                .as("list body=%s", listResponse.body())
                .isEqualTo(200);
        assertThat(listResponse.body()).contains("\"code\":0");
        assertThat(listResponse.body()).contains(primaryId);
        assertThat(listResponse.body()).contains(sessionId.substring(0, 8));
        assertThat(listResponse.body()).doesNotContain(sessionId);
        assertThat(listResponse.body()).contains(VICTIM_USERNAME);

        // 3. 吊销：审计先行落行，随后删会话行。
        HttpResponse<String> revoke =
                send(
                        admin,
                        "DELETE",
                        "/api/admin/ops/sessions/" + primaryId,
                        "{\"reason\":\"设备丢失\"}",
                        Map.of(
                                "X-XSRF-TOKEN",
                                csrfToken(admin),
                                "Authorization",
                                "Bearer " + accessToken(adminLogin.body())));
        assertThat(revoke.statusCode()).as("revoke body=%s", revoke.body()).isEqualTo(200);
        assertThat(revoke.body()).contains("\"revoked\":true");

        Long auditCount =
                jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM admin_audit_log WHERE action = 'OPS_REVOKE_SESSION'"
                                + " AND target_type = 'SESSION' AND target_id = ? AND reason = ?",
                        Long.class,
                        primaryId,
                        "设备丢失");
        assertThat(auditCount).as("吊销审计必须落行").isEqualTo(1L);
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM spring_session WHERE PRIMARY_ID = ?",
                                Long.class,
                                primaryId))
                .isZero();
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM spring_session_ATTRIBUTES"
                                        + " WHERE SESSION_PRIMARY_ID = ?",
                                Long.class,
                                primaryId))
                .as("吊销必须同事务清空会话属性行（V10 后无外键级联）")
                .isZero();

        // 4. 原会话 refresh：会话行已删，Cookie 失效回 401。
        HttpResponse<String> refresh =
                send(
                        victim,
                        "POST",
                        "/api/auth/refresh",
                        null,
                        Map.of("X-XSRF-TOKEN", csrfToken(victim)));
        assertThat(refresh.statusCode()).isEqualTo(401);
        assertThat(refresh.body()).contains("\"code\":40100");

        // 5. 重复吊销：40400，且不再落审计行。
        HttpResponse<String> revokeAgain =
                send(
                        admin,
                        "DELETE",
                        "/api/admin/ops/sessions/" + primaryId,
                        "{\"reason\":\"设备丢失\"}",
                        Map.of(
                                "X-XSRF-TOKEN",
                                csrfToken(admin),
                                "Authorization",
                                "Bearer " + accessToken(adminLogin.body())));
        assertThat(revokeAgain.statusCode()).isEqualTo(404);
        assertThat(revokeAgain.body()).contains("\"code\":40400");
        assertThat(
                        jdbcTemplate.queryForObject(
                                "SELECT COUNT(*) FROM admin_audit_log WHERE action ="
                                        + " 'OPS_REVOKE_SESSION' AND target_id = ?",
                                Long.class,
                                primaryId))
                .isEqualTo(1L);
    }

    /** test profile 下 XSRF Cookie 带 Secure，用忽略 Secure 的 CookieHandler 模拟浏览器握手。 */
    private HttpClient newClient() {
        return HttpClient.newBuilder()
                .cookieHandler(new InsecureCookieHandler())
                .connectTimeout(Duration.ofSeconds(5))
                .build();
    }

    private String csrfToken(HttpClient client) throws Exception {
        HttpResponse<String> response = send(client, "GET", "/api/auth/csrf", null, Map.of());
        assertThat(response.statusCode()).isEqualTo(200);
        Matcher matcher = CSRF_TOKEN.matcher(response.body());
        assertThat(matcher.find()).isTrue();
        return matcher.group(1);
    }

    private static String accessToken(String body) {
        Matcher matcher = ACCESS_TOKEN.matcher(body);
        assertThat(matcher.find()).isTrue();
        return matcher.group(1);
    }

    private HttpResponse<String> send(
            HttpClient client,
            String method,
            String path,
            String jsonBody,
            Map<String, String> headers)
            throws Exception {
        HttpRequest.Builder builder =
                HttpRequest.newBuilder(URI.create(baseUrl + path))
                        .timeout(Duration.ofSeconds(10))
                        .header("Accept", "application/json");
        headers.forEach(builder::header);
        if (jsonBody == null) {
            builder.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            builder.header("Content-Type", "application/json")
                    .method(method, HttpRequest.BodyPublishers.ofString(jsonBody));
        }
        return client.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }
}
