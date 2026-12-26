package io.github.codejinxz.yilian.modules.practice.dao.mybatis;

import io.github.codejinxz.yilian.modules.practice.dao.AdminUserAttemptQueryDao;
import io.github.codejinxz.yilian.modules.practice.service.vo.AdminUserAttemptSummaryView.Item;

import org.springframework.stereotype.Repository;

import java.util.List;

/** 管理端用户练习记录汇总查询 Dao 的 MyBatis 实现。 */
@Repository
public class MyBatisAdminUserAttemptQueryDao implements AdminUserAttemptQueryDao {

    private final AdminUserAttemptQueryMapper mapper;

    /**
     * @param mapper 汇总查询 Mapper
     */
    public MyBatisAdminUserAttemptQueryDao(AdminUserAttemptQueryMapper mapper) {
        this.mapper = mapper;
    }

    @Override
    public long countByUser(long userId) {
        return mapper.countByUser(userId);
    }

    @Override
    public Integer avgLatestScore(long userId) {
        return mapper.avgLatestScore(userId);
    }

    @Override
    public List<Item> findRecentItems(long userId, int limit) {
        return mapper.findRecentItems(userId, limit);
    }
}
