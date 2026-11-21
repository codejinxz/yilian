package io.github.codejinxz.yilian.common.ratelimit;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.data.redis.core.Cursor;
import org.springframework.data.redis.core.ScanOptions;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ZSetOperations;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.mock.env.MockEnvironment;

import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * {@link RateLimitService} 的键格式、双维度、拒绝秒数与 fail-open 行为。
 *
 * <p>用内存中的 {@link StringRedisTemplate} 子类替代真实 Redis，不启动任何外部服务。
 */
class RateLimitServiceTest {

    private final RecordingRedisTemplate redisTemplate = new RecordingRedisTemplate();
    private final RateLimitService service =
            new RateLimitService(
                    redisTemplate, new MockEnvironment().withProperty("yilian.env", "test"));

    /** 放行时返回 1，并写入约定的 IP 键。 */
    @Test
    void allowedRequestWritesIpKey() {
        RateLimitDecision decision =
                service.acquire(
                        "login", List.of(RateLimitDimension.IP), 10, 60, "203.0.113.7", null);

        assertThat(decision.allowed()).isTrue();
        assertThat(decision.retryAfterSeconds()).isZero();
        assertThat(redisTemplate.keys)
                .containsExactly("yilian:test:ratelimit:ip:login:203.0.113.7");
        assertThat(redisTemplate.arguments[1]).isEqualTo("10");
        assertThat(redisTemplate.arguments[2]).isEqualTo("60000");
        assertThat(redisTemplate.arguments[3]).isEqualTo("61000");
    }

    /** IP + 账号双维度应同时生成两个键，并只做一次 Lua 调用。 */
    @Test
    void dualDimensionsUseBothKeys() {
        service.acquire(
                "login",
                List.of(RateLimitDimension.IP, RateLimitDimension.ACCOUNT),
                10,
                60,
                "203.0.113.7",
                "alice");

        assertThat(redisTemplate.keys)
                .containsExactly(
                        "yilian:test:ratelimit:ip:login:203.0.113.7",
                        "yilian:test:ratelimit:account:login:alice");
    }

    /** 脚本返回 0:秒数 时，判定结果应保留等待秒数。 */
    @Test
    void overLimitKeepsRetryAfterSeconds() {
        redisTemplate.result = "0:17";

        RateLimitDecision decision =
                service.acquire(
                        "deep-grade",
                        List.of(RateLimitDimension.ACCOUNT),
                        20,
                        3600,
                        "1.2.3.4",
                        "42");

        assertThat(decision.allowed()).isFalse();
        assertThat(decision.retryAfterSeconds()).isEqualTo(17);
        assertThat(redisTemplate.keys)
                .containsExactly("yilian:test:ratelimit:account:deep-grade:42");
    }

    /** Redis 不可用时必须 fail-open，不能把登录等主链路拖垮。 */
    @Test
    void redisFailureFailsOpen() {
        redisTemplate.failure = new IllegalStateException("redis down");

        RateLimitDecision decision =
                service.acquire(
                        "invite-code", List.of(RateLimitDimension.IP), 5, 600, "1.2.3.4", null);

        assertThat(decision.allowed()).isTrue();
    }

    /** 脚本返回无法识别的值时同样 fail-open，并保留 ERROR 日志路径。 */
    @Test
    void malformedResultFailsOpen() {
        redisTemplate.result = "unexpected";

        RateLimitDecision decision =
                service.acquire(
                        "invite-code", List.of(RateLimitDimension.IP), 5, 600, "1.2.3.4", null);

        assertThat(decision.allowed()).isTrue();
    }

    /** projection：键解析为维度/场景/目标，计数取 ZCARD、窗口取 TTL−1，按计数倒序；格式异常键跳过。 */
    @Test
    void projectionParsesKeysSortsByCountAndSkipsMalformed() {
        redisTemplate.scannedKeys =
                List.of(
                        "yilian:test:ratelimit:ip:login:203.0.113.7",
                        "yilian:test:ratelimit:account:login:alice",
                        "yilian:test:ratelimit:malformed");
        redisTemplate.counts =
                Map.of(
                        "yilian:test:ratelimit:ip:login:203.0.113.7",
                        5L,
                        "yilian:test:ratelimit:account:login:alice",
                        9L);
        redisTemplate.ttls =
                Map.of(
                        "yilian:test:ratelimit:ip:login:203.0.113.7",
                        60L,
                        "yilian:test:ratelimit:account:login:alice",
                        900L);
        Mockito.when(redisTemplate.zSetOps.zCard(Mockito.anyString()))
                .thenAnswer(
                        invocation ->
                                redisTemplate.counts.get(invocation.getArgument(0, String.class)));

        RateLimitProjection projection = service.projection(100);

        assertThat(projection.degraded()).isFalse();
        assertThat(projection.items()).hasSize(2);
        RateLimitSnapshot top = projection.items().get(0);
        assertThat(top.dimension()).isEqualTo("account");
        assertThat(top.scene()).isEqualTo("login");
        assertThat(top.target()).isEqualTo("alice");
        assertThat(top.count()).isEqualTo(9L);
        assertThat(top.windowSeconds()).isEqualTo(899L);
        assertThat(projection.items().get(1).windowSeconds()).isEqualTo(59L);
    }

    /** projection：Redis 不可用降级为空投影，观测方不被阻塞。 */
    @Test
    void projectionDegradesWhenRedisUnavailable() {
        redisTemplate.failure = new IllegalStateException("redis down");

        RateLimitProjection projection = service.projection(100);

        assertThat(projection.degraded()).isTrue();
        assertThat(projection.items()).isEmpty();
    }

    /** 记录键与参数的内存替身，避免单测依赖真实 Redis。 */
    static final class RecordingRedisTemplate extends StringRedisTemplate {

        private String result = "1";
        private RuntimeException failure;
        private List<String> keys = List.of();
        private Object[] arguments = new Object[0];
        private List<String> scannedKeys = List.of();
        private Map<String, Long> counts = Map.of();
        private Map<String, Long> ttls = Map.of();

        @SuppressWarnings("unchecked")
        final ZSetOperations<String, String> zSetOps = Mockito.mock(ZSetOperations.class);

        @Override
        @SuppressWarnings("unchecked")
        public <T> T execute(RedisScript<T> script, List<String> keys, Object... args) {
            this.keys = List.copyOf(keys);
            this.arguments = args == null ? new Object[0] : args.clone();
            if (failure != null) {
                throw failure;
            }
            return (T) result;
        }

        @Override
        @SuppressWarnings("unchecked")
        public ZSetOperations<String, String> opsForZSet() {
            return zSetOps;
        }

        @Override
        public Cursor<String> scan(ScanOptions options) {
            if (failure != null) {
                throw failure;
            }
            Iterator<String> iterator = scannedKeys.iterator();
            Cursor<String> cursor = Mockito.mock(Cursor.class);
            Mockito.when(cursor.hasNext()).thenAnswer(invocation -> iterator.hasNext());
            Mockito.when(cursor.next()).thenAnswer(invocation -> iterator.next());
            return cursor;
        }

        @Override
        public Long getExpire(String key, TimeUnit timeUnit) {
            Long ttl = ttls.get(key);
            return ttl == null ? -2L : ttl;
        }
    }
}
