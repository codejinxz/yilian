package io.github.codejinxz.yilian.common.dao.mybatis;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.time.Instant;

/** 幂等占位表 Mapper：SQL 在 {@code mapper/IdempotencyRecordMapper.xml}。 */
@Mapper
public interface IdempotencyRecordMapper {

    /**
     * 插入幂等占位记录；唯一键冲突由数据库抛错。
     *
     * @param owner 归属者
     * @param scope 业务作用域
     * @param key 幂等键
     * @param requestHash 请求摘要
     * @param createdAt 创建时间
     * @param expiresAt 过期时间
     * @return 影响行数
     */
    int insert(
            @Param("owner") String owner,
            @Param("scope") String scope,
            @Param("key") String key,
            @Param("requestHash") String requestHash,
            @Param("createdAt") Instant createdAt,
            @Param("expiresAt") Instant expiresAt);

    /**
     * 删除同归属者、作用域、键下已过期的占位记录。
     *
     * @param owner 归属者
     * @param scope 业务作用域
     * @param key 幂等键
     * @param now 当前时刻（等于该时刻也视为过期）
     * @return 删除行数
     */
    int deleteExpired(
            @Param("owner") String owner,
            @Param("scope") String scope,
            @Param("key") String key,
            @Param("now") Instant now);

    /**
     * 删除匹配归属者、作用域、键与请求摘要的占位记录。
     *
     * @param owner 归属者
     * @param scope 业务作用域
     * @param key 幂等键
     * @param requestHash 请求摘要
     * @return 删除行数
     */
    int deleteMatching(
            @Param("owner") String owner,
            @Param("scope") String scope,
            @Param("key") String key,
            @Param("requestHash") String requestHash);
}
