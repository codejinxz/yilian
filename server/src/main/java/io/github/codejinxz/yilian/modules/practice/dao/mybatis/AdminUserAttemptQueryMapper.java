package io.github.codejinxz.yilian.modules.practice.dao.mybatis;

import io.github.codejinxz.yilian.modules.practice.service.vo.AdminUserAttemptSummaryView.Item;

import org.apache.ibatis.annotations.Mapper;
import org.apache.ibatis.annotations.Param;

import java.util.List;

/**
 * 管理端用户练习记录汇总 Mapper：SQL 在 {@code mapper/AdminUserAttemptQueryMapper.xml}。
 *
 * <p>实现细节，业务代码不要注入本接口——注入 {@code AdminUserAttemptQueryDao} 契约。
 */
@Mapper
public interface AdminUserAttemptQueryMapper {

    /**
     * 用户累计答题数。
     *
     * @param userId 用户 id
     * @return attempts 总行数
     */
    long countByUser(@Param("userId") long userId);

    /**
     * 用户平均分（最新判分口径）。
     *
     * @param userId 用户 id
     * @return 平均分取整；无得分判分为 null
     */
    Integer avgLatestScore(@Param("userId") long userId);

    /**
     * 用户最近作答行。
     *
     * @param userId 用户 id
     * @param limit 最多条数
     * @return 作答行，createdAt 倒序
     */
    List<Item> findRecentItems(@Param("userId") long userId, @Param("limit") int limit);
}
