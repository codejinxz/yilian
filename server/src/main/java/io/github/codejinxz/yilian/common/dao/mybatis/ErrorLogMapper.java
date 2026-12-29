package io.github.codejinxz.yilian.common.dao.mybatis;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

/** {@code error_log} 单行写入 Mapper：SQL 在 {@code mapper/ErrorLogMapper.xml}，实现在服务端基础设施内部使用。 */
@Mapper
public interface ErrorLogMapper {

    /**
     * 追加一条未知异常记录。
     *
     * @param traceId 请求追踪 id
     * @param module 所属模块
     * @param exceptionClass 异常类全名
     * @param message 脱敏并截断后的异常消息，可空
     * @param stackTrace 脱敏并截断后的堆栈，可空
     * @param requestMethod 请求方法，可空
     * @param requestPath 请求路径，可空
     * @param userId 当前登录用户 id，可空
     * @param operator 操作者用户名快照，可空
     * @param clientIp 客户端 IP，可空
     * @return 影响行数
     */
    int insert(
            @Param("traceId") String traceId,
            @Param("module") String module,
            @Param("exceptionClass") String exceptionClass,
            @Param("message") String message,
            @Param("stackTrace") String stackTrace,
            @Param("requestMethod") String requestMethod,
            @Param("requestPath") String requestPath,
            @Param("userId") Long userId,
            @Param("operator") String operator,
            @Param("clientIp") String clientIp);
}
