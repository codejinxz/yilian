package io.github.codejinxz.yilian.common.logging;

import static org.assertj.core.api.Assertions.assertThatNoException;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import io.github.codejinxz.yilian.common.dao.mybatis.OperationLogMapper;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

/** {@link MyBatisOperationLogRecorder} 的写入、审计字段归一与失败隔离。 */
class MyBatisOperationLogRecorderTest {

    private final OperationLogMapper operationLogMapper = mock(OperationLogMapper.class);
    private final MyBatisOperationLogRecorder recorder =
            new MyBatisOperationLogRecorder(operationLogMapper);

    @AfterEach
    void tearDown() {
        RequestContextHolder.resetRequestAttributes();
        MDC.clear();
    }

    /** 审计对象、原因与操作者快照按列顺序写入，不丢字段。 */
    @Test
    void writesAuditTargetAndReason() {
        MDC.put("traceId", "trace-operation");
        MockHttpServletRequest request =
                new MockHttpServletRequest("POST", "/api/admin/attempts/att-42/original");
        request.setRemoteAddr("192.0.2.10");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));

        recorder.record(
                annotation("viewOriginal"),
                "attempt",
                "att-42",
                "support-ticket-7",
                "success",
                12L,
                null,
                420L,
                "admin",
                "ROLE_ADMIN");

        verify(operationLogMapper)
                .insert(
                        eq("trace-operation"),
                        eq("admin"),
                        eq(420L),
                        eq("admin"),
                        eq("ROLE_ADMIN"),
                        eq("192.0.2.10"),
                        eq("view-original"),
                        eq("attempt"),
                        eq("att-42"),
                        eq("support-ticket-7"),
                        eq("SUCCESS"),
                        eq(12),
                        eq("POST"),
                        eq("/api/admin/attempts/att-42/original"));
    }

    /** login/logout 等未声明审计对象的操作仍写入，审计对象三列以 NULL 落库，操作者回退 unknown/SYSTEM。 */
    @Test
    void writesNullWhenAuditTargetIsNotDeclared() {
        MDC.put("traceId", "trace-logout");
        RequestContextHolder.setRequestAttributes(
                new ServletRequestAttributes(
                        new MockHttpServletRequest("POST", "/api/auth/logout")));

        recorder.record(annotation("logout"), "", "", "", "success", 1L, null, null, null, null);

        verify(operationLogMapper)
                .insert(
                        eq("trace-logout"),
                        eq("account"),
                        isNull(),
                        eq("unknown"),
                        eq("SYSTEM"),
                        eq("127.0.0.1"),
                        eq("logout"),
                        isNull(),
                        isNull(),
                        isNull(),
                        eq("SUCCESS"),
                        eq(1),
                        eq("POST"),
                        eq("/api/auth/logout"));
    }

    /** 旧注解的 {@code import} 模块必须在落库前归一为 {@code content}：直接落库会违反 CHECK 约束，走默认回落会归入 system。 */
    @Test
    void mapsLegacyImportModuleToContent() {
        MDC.put("traceId", "trace-import");
        RequestContextHolder.setRequestAttributes(
                new ServletRequestAttributes(
                        new MockHttpServletRequest("POST", "/api/admin/uploads")));

        recorder.record(annotation("upload"), "", "", "", "success", 1L, null, null, null, null);

        verify(operationLogMapper)
                .insert(
                        eq("trace-import"),
                        eq("content"),
                        isNull(),
                        eq("unknown"),
                        eq("SYSTEM"),
                        eq("127.0.0.1"),
                        eq("upload"),
                        isNull(),
                        isNull(),
                        isNull(),
                        eq("SUCCESS"),
                        eq(1),
                        eq("POST"),
                        eq("/api/admin/uploads"));
    }

    /** 旧注解的 {@code llm} 模块归一为 {@code ai}，与数据库 CHECK 白名单一致。 */
    @Test
    void mapsLegacyLlmModuleToAi() {
        MDC.put("traceId", "trace-llm");
        RequestContextHolder.setRequestAttributes(
                new ServletRequestAttributes(
                        new MockHttpServletRequest("PUT", "/api/admin/llm/config")));

        recorder.record(
                annotation("updateLlmConfig"), "", "", "", "success", 1L, null, null, null, null);

        verify(operationLogMapper)
                .insert(
                        eq("trace-llm"),
                        eq("ai"),
                        isNull(),
                        eq("unknown"),
                        eq("SYSTEM"),
                        eq("127.0.0.1"),
                        eq("LLM_CONFIG_UPDATE"),
                        isNull(),
                        isNull(),
                        isNull(),
                        eq("SUCCESS"),
                        eq(1),
                        eq("PUT"),
                        eq("/api/admin/llm/config"));
    }

    /** 审计表写入失败不能覆盖业务结果。 */
    @Test
    void persistenceFailureIsSwallowed() {
        when(operationLogMapper.insert(
                        any(), any(), any(), any(), any(), any(), any(), any(), any(), any(), any(),
                        any(), any(), any()))
                .thenThrow(new DataAccessResourceFailureException("db down"));

        assertThatNoException()
                .isThrownBy(
                        () ->
                                recorder.record(
                                        annotation("logout"),
                                        "",
                                        "",
                                        "",
                                        "success",
                                        1L,
                                        null,
                                        null,
                                        null,
                                        null));
    }

    /**
     * 按方法名读取测试注解。
     *
     * @param methodName 测试载体方法名
     * @return 方法上的操作日志注解
     */
    private static OperationLog annotation(String methodName) {
        try {
            return Sample.class.getDeclaredMethod(methodName).getAnnotation(OperationLog.class);
        } catch (NoSuchMethodException exception) {
            throw new IllegalStateException(exception);
        }
    }

    /** 供反射读取注解的测试载体。 */
    static class Sample {

        @OperationLog(module = "auth", action = "logout")
        void logout() {
            // 仅用于测试注解元数据。
        }

        @OperationLog(module = "import", action = "upload")
        void upload() {
            // 仅用于测试旧模块名 import 的归一映射。
        }

        @OperationLog(module = "llm", action = "LLM_CONFIG_UPDATE")
        void updateLlmConfig() {
            // 仅用于测试旧模块名 llm 的归一映射。
        }

        @OperationLog(
                module = "admin",
                action = "view-original",
                targetType = "attempt",
                targetId = "att-42",
                reason = "support-ticket-7")
        void viewOriginal() {
            // 仅用于测试审计对象与原因的读取。
        }
    }
}
