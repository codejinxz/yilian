package io.github.codejinxz.yilian.architecture.fixture.controller;

import io.github.codejinxz.yilian.architecture.fixture.service.FixtureService;

/** 分层规则自检夹具：controller 只依赖 Service 契约，作为规则放行的样本。 */
public final class CleanController {

    private final FixtureService fixtureService;

    /**
     * 构造时注入 Service 契约，依赖方向符合分层纪律。
     *
     * @param fixtureService Service 契约
     */
    public CleanController(FixtureService fixtureService) {
        this.fixtureService = fixtureService;
    }
}
