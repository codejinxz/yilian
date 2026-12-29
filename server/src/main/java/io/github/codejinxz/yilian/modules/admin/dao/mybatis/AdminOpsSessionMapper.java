package io.github.codejinxz.yilian.modules.admin.dao.mybatis;

import io.github.codejinxz.yilian.modules.admin.dao.AdminOpsSessionRow;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.List;

/**
 * 运维会话查询与吊销 Mapper：SQL 在 {@code mapper/AdminOpsSessionMapper.xml}。
 *
 * <p>{@code spring_session} 与 {@code spring_session_ATTRIBUTES} 是 Spring Session JDBC 托管表，
 * 表名按运行时精确拼写（大小写敏感环境不能改写成全小写）。
 */
@Mapper
public interface AdminOpsSessionMapper {

    /**
     * 分页查询未过期会话，按最后访问时间倒序。
     *
     * @param expiryAfterMillis 当前时刻 epoch 毫秒
     * @param limit 每页条数
     * @param offset 偏移量
     * @return 会话行
     */
    List<AdminOpsSessionRow> page(
            @Param("expiryAfterMillis") long expiryAfterMillis,
            @Param("limit") int limit,
            @Param("offset") int offset);

    /**
     * 统计未过期会话总数。
     *
     * @param expiryAfterMillis 当前时刻 epoch 毫秒
     * @return 总行数
     */
    long count(@Param("expiryAfterMillis") long expiryAfterMillis);

    /**
     * 读取会话主体名。
     *
     * @param primaryId 会话行主键
     * @return 主体名；会话不存在返回 null
     */
    String principalName(@Param("primaryId") String primaryId);

    /**
     * 删除指定会话的属性行。
     *
     * @param primaryId 会话行主键
     * @return 删除行数
     */
    int deleteAttributesByPrimaryId(@Param("primaryId") String primaryId);

    /**
     * 删除指定会话行。
     *
     * @param primaryId 会话行主键
     * @return 删除行数
     */
    int deleteSessionByPrimaryId(@Param("primaryId") String primaryId);
}
