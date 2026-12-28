package io.github.codejinxz.yilian.modules.practice.llm;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.Bindable;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.core.env.MapPropertySource;
import org.springframework.core.env.StandardEnvironment;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;

/**
 * {@link LlmProperties} 绑定与三态口径单测 [AC-2]：YILIAN_LLM_* 环境变量经 relaxed binding 映射、 model/timeout
 * 缺省兜底、hasCredentials 判定依据（openai 轨要求 base-url 与 api-key 齐备，anthropic 轨仅需 base-url）。
 */
class LlmPropertiesTest {

    /** [AC-2] 环境变量（kebab-case）绑定：值两端空白被规范化，超时字符串解析为 Duration。 */
    @Test
    void bindsEnvOverridesAndTrimsValues_ac2() {
        Map<String, Object> source = new HashMap<>();
        source.put("yilian.llm.base-url", " https://open.bigmodel.cn/api/paas/v4 ");
        source.put("yilian.llm.api-key", " sk-owner-plan-key ");
        source.put("yilian.llm.model", " glm-4.7 ");
        source.put("yilian.llm.timeout", "20s");

        LlmProperties properties = bind(source);

        assertThat(properties.baseUrl()).isEqualTo("https://open.bigmodel.cn/api/paas/v4");
        assertThat(properties.apiKey()).isEqualTo("sk-owner-plan-key");
        assertThat(properties.model()).isEqualTo("glm-4.7");
        assertThat(properties.timeout()).isEqualTo(Duration.ofSeconds(20));
        assertThat(properties.hasCredentials()).isTrue();
    }

    /** [AC-2] 缺省兜底：未配置 model/timeout 时取 glm-4.7 / 15s，不出现 null 下游。 */
    @Test
    void fallsBackToDefaultModelAndTimeout_ac2() {
        Map<String, Object> source = new HashMap<>();
        source.put("yilian.llm.base-url", "https://open.bigmodel.cn/api/paas/v4");
        source.put("yilian.llm.api-key", "k");

        LlmProperties properties = bind(source);

        assertThat(properties.model()).isEqualTo(LlmProperties.DEFAULT_MODEL);
        assertThat(properties.timeout()).isEqualTo(LlmProperties.DEFAULT_TIMEOUT);
    }

    /** [AC-2] openai 轨 hasCredentials 口径：base-url 与 api-key 缺一即「功能不存在」；model 缺省不算缺配置。 */
    @Test
    void hasCredentialsRequiresBaseUrlAndKey_ac2() {
        assertThat(bind(Map.of("yilian.llm.api-key", "k")).hasCredentials()).isFalse();
        assertThat(bind(Map.of("yilian.llm.base-url", "https://x")).hasCredentials()).isFalse();
        assertThat(bind(Map.of()).hasCredentials()).isFalse();
        assertThat(
                        bind(Map.of("yilian.llm.base-url", "https://x", "yilian.llm.api-key", "k"))
                                .hasCredentials())
                .isTrue();
    }

    /** [AC-2] 非法/空白 timeout 回落缺省 15s，不让脏配置把调用拖成无限等待。 */
    @Test
    void fallsBackToDefaultTimeoutWhenInvalid_ac2() {
        assertThat(bind(Map.of("yilian.llm.timeout", "0s")).timeout())
                .isEqualTo(LlmProperties.DEFAULT_TIMEOUT);
        assertThat(bind(Map.of("yilian.llm.timeout", "-3s")).timeout())
                .isEqualTo(LlmProperties.DEFAULT_TIMEOUT);
    }

    /** [AC-1] provider 缺省 openai：仅配置 base-url/api-key 时按 openai 绑定。 */
    @Test
    void providerDefaultsToOpenai_ac1() {
        assertThat(
                        bind(Map.of("yilian.llm.base-url", "https://x", "yilian.llm.api-key", "k"))
                                .provider())
                .isEqualTo(LlmProperties.LlmProvider.OPENAI);
        assertThat(bind(Map.of()).provider()).isEqualTo(LlmProperties.LlmProvider.OPENAI);
    }

    /** [AC-1] provider=anthropic 显式绑定；凭证口径变为仅 baseUrl 必填（ZCode 网关本机无鉴权）。 */
    @Test
    void anthropicProviderRequiresOnlyBaseUrl_ac1() {
        LlmProperties properties =
                bind(
                        Map.of(
                                "yilian.llm.provider",
                                "anthropic",
                                "yilian.llm.base-url",
                                " http://127.0.0.1:47860/gateway/zcode "));

        assertThat(properties.provider()).isEqualTo(LlmProperties.LlmProvider.ANTHROPIC);
        assertThat(properties.baseUrl()).isEqualTo("http://127.0.0.1:47860/gateway/zcode");
        assertThat(properties.apiKey()).isEmpty();
        assertThat(properties.hasCredentials()).isTrue();

        // anthropic 轨缺 baseUrl 仍视为功能不存在。
        assertThat(bind(Map.of("yilian.llm.provider", "anthropic")).hasCredentials()).isFalse();
    }

    /** [AC-1] provider 非 openai|anthropic 的脏值：绑定失败即启动失败（fail-fast），不静默回落。 */
    @Test
    void rejectsUnknownProvider_ac1() {
        assertThatThrownBy(() -> bind(Map.of("yilian.llm.provider", "gemini")))
                .isInstanceOf(Exception.class);
    }

    /** [AC-2] legacy 轨映射：asEndpoint 形状转换与 legacyProtocol 双轨→三协议映射。 */
    @Test
    void mapsLegacyTrackToEndpointAndProtocol_ac2() {
        LlmProperties openai =
                bind(
                        Map.of(
                                "yilian.llm.base-url", "https://open.bigmodel.cn/api/paas/v4",
                                "yilian.llm.api-key", "k"));
        assertThat(openai.legacyProtocol()).isEqualTo(LlmProtocol.OPENAI_CHAT);
        LlmEndpoint openaiEndpoint = openai.asEndpoint();
        assertThat(openaiEndpoint.baseUrl()).isEqualTo("https://open.bigmodel.cn/api/paas/v4");
        assertThat(openaiEndpoint.apiKey()).isEqualTo("k");
        assertThat(openaiEndpoint.model()).isEqualTo(LlmProperties.DEFAULT_MODEL);
        assertThat(openaiEndpoint.timeout()).isEqualTo(LlmProperties.DEFAULT_TIMEOUT);

        LlmProperties anthropic =
                bind(
                        Map.of(
                                "yilian.llm.provider",
                                "anthropic",
                                "yilian.llm.base-url",
                                " http://x "));
        assertThat(anthropic.legacyProtocol()).isEqualTo(LlmProtocol.ANTHROPIC_MESSAGES);
        assertThat(anthropic.asEndpoint().baseUrl()).isEqualTo("http://x");
    }

    /**
     * 以 Spring Binder 模拟环境变量绑定（与 @ConfigurationProperties 同一机制）。
     *
     * @param source 属性表
     * @return 绑定结果
     */
    private static LlmProperties bind(Map<String, Object> source) {
        StandardEnvironment environment = new StandardEnvironment();
        environment.getPropertySources().addFirst(new MapPropertySource("test", source));
        return Binder.get(environment)
                .bind("yilian.llm", Bindable.of(LlmProperties.class))
                .orElse(new LlmProperties(null, null, null, null, null));
    }
}
