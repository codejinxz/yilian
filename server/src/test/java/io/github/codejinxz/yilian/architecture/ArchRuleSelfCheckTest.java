package io.github.codejinxz.yilian.architecture;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.importer.ClassFileImporter;

import io.github.codejinxz.yilian.architecture.fixture.controller.CleanController;
import io.github.codejinxz.yilian.architecture.fixture.controller.LeakyController;
import io.github.codejinxz.yilian.architecture.fixture.dao.FixtureDao;
import io.github.codejinxz.yilian.architecture.fixture.legacy.JdbcTemplateFixture;
import io.github.codejinxz.yilian.architecture.fixture.service.FixtureService;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 分层规则拦截力自检：用刻意违规的测试夹具证明规则会判红，用合法夹具证明不会误判。
 *
 * <p>夹具位于 architecture.fixture 包，只在此处显式导入，生产类扫描通过导入选项排除测试类， 因此夹具不会参与正式的分层检查。
 */
class ArchRuleSelfCheckTest {

    /** controller 直接依赖 Dao 时，分层规则必须失败并指出违规类。 */
    @Test
    @DisplayName("[AC-2] controller 直接依赖 dao 时规则判红")
    void rejectsControllerDependingOnDao() {
        JavaClasses classes =
                new ClassFileImporter().importClasses(LeakyController.class, FixtureDao.class);

        assertThatThrownBy(() -> LayeringArchTest.controllerMustNotDependOnDao().check(classes))
                .isInstanceOf(AssertionError.class)
                .hasMessageContaining(LeakyController.class.getSimpleName());
    }

    /** controller 只依赖 Service 契约时，分层规则必须通过。 */
    @Test
    @DisplayName("[AC-2] controller 只依赖 service 时规则通过")
    void acceptsControllerDependingOnService() {
        JavaClasses classes =
                new ClassFileImporter().importClasses(CleanController.class, FixtureService.class);

        assertThatCode(() -> LayeringArchTest.controllerMustNotDependOnDao().check(classes))
                .doesNotThrowAnyException();
    }

    /** 生产类直接依赖 JdbcTemplate 时，Spring JDBC 模板禁用规则必须失败并指出违规类。 */
    @Test
    @DisplayName("[AC-1] 依赖 JdbcTemplate 时规则判红")
    void rejectsProductionClassDependingOnJdbcTemplate() {
        JavaClasses classes =
                new ClassFileImporter()
                        .importClasses(JdbcTemplateFixture.class, JdbcTemplate.class);

        assertThatThrownBy(
                        () -> LayeringArchTest.productionMustNotDependOnSpringJdbc().check(classes))
                .isInstanceOf(AssertionError.class)
                .hasMessageContaining(JdbcTemplateFixture.class.getSimpleName());
    }
}
