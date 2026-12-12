package io.github.codejinxz.yilian.architecture.fixture.controller;

import io.github.codejinxz.yilian.architecture.fixture.dao.FixtureDao;

/** 分层规则自检夹具：故意让 controller 直接依赖 Dao，作为规则判红的样本。 */
public final class LeakyController {

    private final FixtureDao fixtureDao;

    /**
     * 构造时注入 Dao，形成被规则禁止的依赖边。
     *
     * @param fixtureDao 持久层接口
     */
    public LeakyController(FixtureDao fixtureDao) {
        this.fixtureDao = fixtureDao;
    }
}
