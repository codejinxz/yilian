package io.github.codejinxz.yilian.common.logging;

import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import io.github.codejinxz.yilian.common.dao.mybatis.ErrorLogMapper;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.mock.web.MockHttpServletRequest;

/** {@link MyBatisErrorLogRecorder} 的字段落库、脱敏与失败隔离。 */
class MyBatisErrorLogRecorderTest {

    private final ErrorLogMapper errorLogMapper = mock(ErrorLogMapper.class);
    private final MyBatisErrorLogRecorder recorder = new MyBatisErrorLogRecorder(errorLogMapper);

    @AfterEach
    void tearDown() {
        MDC.clear();
    }

    /** 未知异常应写入 error_log，并使用 traceId、脱敏用户与请求信息。 */
    @Test
    void writesUnexpectedException() {
        MDC.put("traceId", "trace-1");
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/test/boom");

        recorder.record(new IllegalStateException("boom"), request);

        verify(errorLogMapper)
                .insert(
                        eq("trace-1"),
                        eq("system"),
                        eq("java.lang.IllegalStateException"),
                        eq("boom"),
                        contains("IllegalStateException: boom"),
                        eq("GET"),
                        eq("/api/test/boom"),
                        isNull(),
                        isNull(),
                        eq("127.0.0.1"));
    }

    /** 非 Web 线程（request 为 null）仍可落库：请求相关列置空，clientIp 用占位值。 */
    @Test
    void writesNullRequestColumnsWhenRequestAbsent() {
        MDC.put("traceId", "trace-null-request");

        recorder.record(new IllegalStateException("boom"), null);

        verify(errorLogMapper)
                .insert(
                        eq("trace-null-request"),
                        eq("system"),
                        eq("java.lang.IllegalStateException"),
                        eq("boom"),
                        contains("IllegalStateException: boom"),
                        isNull(),
                        isNull(),
                        isNull(),
                        isNull(),
                        eq("unknown"));
    }

    /** 数据库写入失败不能覆盖原始异常响应。 */
    @Test
    void persistenceFailureIsSwallowed() {
        when(errorLogMapper.insert(
                        any(), any(), any(), any(), any(), any(), any(), any(), any(), any()))
                .thenThrow(new DataAccessResourceFailureException("db down"));

        assertThatNoException()
                .isThrownBy(() -> recorder.record(new IllegalStateException("boom"), null));
    }
}
