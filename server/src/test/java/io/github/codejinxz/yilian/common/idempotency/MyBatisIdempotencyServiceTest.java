package io.github.codejinxz.yilian.common.idempotency;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import io.github.codejinxz.yilian.common.dao.mybatis.IdempotencyRecordMapper;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;

import java.time.Instant;

/** {@link MyBatisIdempotencyService} 的归属者隔离、唯一键冲突、过期重试与释放。 */
class MyBatisIdempotencyServiceTest {

    private static final IdempotencyRequest REQUEST =
            new IdempotencyRequest("42", "attempt-submit", "attempt-1", "hash-1", 3600);

    private final IdempotencyRecordMapper mapper = mock(IdempotencyRecordMapper.class);
    private final MyBatisIdempotencyService service = new MyBatisIdempotencyService(mapper);

    /** 首次插入成功即占用成功，并把归属者、作用域与键一起写入。 */
    @Test
    void firstInsertAcquiresWithOwnerScopeAndKey() {
        when(mapper.insert(any(), any(), any(), any(), any(), any())).thenReturn(1);

        assertThat(service.tryAcquire(REQUEST)).isTrue();

        verify(mapper)
                .insert(
                        eq("42"),
                        eq("attempt-submit"),
                        eq("attempt-1"),
                        eq("hash-1"),
                        any(Instant.class),
                        any(Instant.class));
    }

    /** 唯一键冲突且记录未过期时返回 false，由切面翻译成 409 而不是 500。 */
    @Test
    void duplicateKeyReturnsFalse() {
        when(mapper.insert(any(), any(), any(), any(), any(), any()))
                .thenThrow(new DuplicateKeyException("duplicate"));
        when(mapper.deleteExpired(eq("42"), eq("attempt-submit"), eq("attempt-1"), any()))
                .thenReturn(0);

        assertThat(service.tryAcquire(REQUEST)).isFalse();

        verify(mapper, never()).deleteMatching(any(), any(), any(), any());
    }

    /** 唯一键冲突但记录已过期时，删除该归属者、作用域下的过期行后再插入一次。 */
    @Test
    void expiredRecordIsReplaced() {
        when(mapper.insert(any(), any(), any(), any(), any(), any()))
                .thenThrow(new DuplicateKeyException("duplicate"))
                .thenReturn(1);
        when(mapper.deleteExpired(eq("42"), eq("attempt-submit"), eq("attempt-1"), any()))
                .thenReturn(1);

        assertThat(service.tryAcquire(REQUEST)).isTrue();
    }

    /** 并发抢占导致重试仍冲突时按重复返回 false。 */
    @Test
    void raceAfterExpiredCleanupReturnsFalse() {
        when(mapper.insert(any(), any(), any(), any(), any(), any()))
                .thenThrow(new DuplicateKeyException("duplicate"))
                .thenThrow(new DuplicateKeyException("race"));
        when(mapper.deleteExpired(eq("42"), eq("attempt-submit"), eq("attempt-1"), any()))
                .thenReturn(1);

        assertThat(service.tryAcquire(REQUEST)).isFalse();
    }

    /** 业务失败释放时只删除同一归属者、作用域、键与 request_hash 的记录。 */
    @Test
    void releaseDeletesOnlyMatchingOwnerScopeAndHash() {
        service.release(REQUEST);

        verify(mapper).deleteMatching("42", "attempt-submit", "attempt-1", "hash-1");
    }
}
