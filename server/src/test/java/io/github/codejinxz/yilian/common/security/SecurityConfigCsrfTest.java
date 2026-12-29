package io.github.codejinxz.yilian.common.security;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.csrf.CsrfToken;

/** CSRF Cookie 的 Secure 属性：仅纯 local 关闭，local+prod 与 prod 标记一律加 Secure。 */
class SecurityConfigCsrfTest {

    private final SecurityConfig configuration = new SecurityConfig();

    /** 纯 local 走 HTTP 调试，XSRF Cookie 不带 Secure。 */
    @Test
    void csrfCookieIsNotSecureInLocalOnly() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("local");

        assertThat(setCookieHeader(environment)).doesNotContain("Secure");
    }

    /** local+prod 叠加按 prod 从严，XSRF Cookie 带 Secure。 */
    @Test
    void csrfCookieIsSecureInLocalPlusProd() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("local", "prod");

        assertThat(setCookieHeader(environment)).contains("Secure");
    }

    /** prod 标记开启时即使 active profile 含 local，XSRF Cookie 仍带 Secure。 */
    @Test
    void csrfCookieIsSecureWhenProdMarkerEnabled() {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles("local");
        environment.setProperty("YILIAN_PROD_MARKER", "true");

        assertThat(setCookieHeader(environment)).contains("Secure");
    }

    /** 默认测试 profile（无 local）按 prod 从严，XSRF Cookie 带 Secure。 */
    @Test
    void csrfCookieIsSecureOutsideLocal() {
        assertThat(setCookieHeader(new MockEnvironment())).contains("Secure");
    }

    /**
     * 生成并保存 CSRF 令牌，取 Set-Cookie 头。
     *
     * @param environment Spring 环境
     * @return Set-Cookie 头
     */
    private String setCookieHeader(MockEnvironment environment) {
        CookieCsrfTokenRepository repository =
                (CookieCsrfTokenRepository) configuration.csrfTokenRepository(environment);
        MockHttpServletRequest request = new MockHttpServletRequest();
        MockHttpServletResponse response = new MockHttpServletResponse();
        CsrfToken token = repository.generateToken(request);
        repository.saveToken(token, request, response);
        String header = response.getHeader("Set-Cookie");
        assertThat(header).isNotNull();
        return header;
    }
}
