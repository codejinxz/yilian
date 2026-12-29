package io.github.codejinxz.yilian.architecture;

import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.classes;
import static com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses;

import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.base.DescribedPredicate;
import com.tngtech.archunit.core.domain.Dependency;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.PackageMatchers;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;
import com.tngtech.archunit.lang.ArchCondition;
import com.tngtech.archunit.lang.ArchRule;
import com.tngtech.archunit.lang.ConditionEvents;
import com.tngtech.archunit.lang.SimpleConditionEvent;

import io.github.codejinxz.yilian.YilianApplication;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Set;
import java.util.stream.Stream;

/**
 * 分层与模块依赖纪律的可执行约束。
 *
 * <p>扫描范围只取生产类，测试类与测试夹具不参与，避免测试包结构干扰分层判断。规则以当前代码结构为基线冻结：allow-list 中的既有偏差逐条写明现状原因与收敛方向，新增违例立即失败。
 */
class LayeringArchTest {

    /** 业务模块首段包名；common 是横切基础设施，不参与跨模块规则。 */
    private static final List<String> MODULES =
            List.of("admin", "auth", "content", "practice", "upload", "system");

    /** 包根。 */
    private static final String ROOT = "io.github.codejinxz.yilian";

    /**
     * service.impl 包内的缓存辅助类：它不是 Service 契约实现，而是实现层内部的缓存组件。 收敛方向：把缓存读取收进对应 ServiceImpl，或迁到
     * service/impl 之外的 support 包。
     */
    private static final String FROZEN_SERVICE_IMPL_HELPER =
            "io.github.codejinxz.yilian.modules.content.service.impl.BankMetadataCache";

    /** 排除冻结辅助类的谓词，供命名规则使用。 */
    private static final DescribedPredicate<JavaClass> NOT_FROZEN_HELPER =
            DescribedPredicate.describe(
                    "不是冻结的缓存辅助类",
                    javaClass -> !javaClass.getName().equals(FROZEN_SERVICE_IMPL_HELPER));

    /**
     * 冻结的跨模块实体依赖：{@code UserCredentials.role()} 直接暴露 system 模块的 UserRole 枚举， auth
     * 的签发逻辑读取枚举名。收敛方向：UserCredentials 把角色投影为字符串或 auth 自有的 角色类型，切断 auth 对 system.entity 的传递依赖。
     */
    private static final Set<String> FROZEN_CROSS_MODULE_DEPENDENCIES =
            Set.of(
                    "io.github.codejinxz.yilian.modules.auth.service.impl.AuthServiceImpl"
                            + "->io.github.codejinxz.yilian.modules.system.entity.UserRole",
                    "io.github.codejinxz.yilian.modules.auth.service.impl.JwtTokenServiceImpl"
                            + "->io.github.codejinxz.yilian.modules.system.entity.UserRole");

    private static JavaClasses productionClasses;

    /** controller 不得直接依赖持久层；持久化访问必须经同模块 Service 接口。 */
    @Test
    @DisplayName("[AC-1] controller 不直接依赖 dao/repository")
    void controllersDoNotDependOnPersistence() {
        controllerMustNotDependOnDao().check(productionClasses());
    }

    /** 生产代码不再直接使用 Spring JDBC 模板 API：技术 SQL 统一走 MyBatis Mapper。 */
    @Test
    @DisplayName("[AC-1] 生产代码不依赖 Spring JDBC 模板")
    void productionCodeDoesNotDependOnSpringJdbcTemplates() {
        productionMustNotDependOnSpringJdbc().check(productionClasses());
    }

    /** dao/jdbc 包与 Jdbc* 命名类不得残留在生产代码中。 */
    @Test
    @DisplayName("[AC-1] 生产代码无 dao/jdbc 包与 Jdbc* 类残留")
    void productionCodeHasNoLegacyJdbcDaoResidue() {
        assertThat(
                        productionClasses().stream()
                                .filter(
                                        javaClass ->
                                                javaClass
                                                        .getPackageName()
                                                        .matches(
                                                                ".*(?:^|\\.)dao\\.jdbc(?:\\..*)?$"))
                                .map(JavaClass::getName)
                                .toList())
                .as("生产代码不应保留 dao/jdbc 包")
                .isEmpty();
        assertThat(
                        productionClasses().stream()
                                .filter(javaClass -> javaClass.getSimpleName().startsWith("Jdbc"))
                                .map(JavaClass::getName)
                                .toList())
                .as("生产代码不应保留以 Jdbc 命名的迁移前类")
                .isEmpty();
    }

    /** 跨模块只允许依赖对方的 service 契约，不得引用他模块的 service.impl、dao 或 entity。 */
    @Test
    @DisplayName("[AC-1] 跨模块不依赖他模块实现层/持久层/实体")
    void modulesDoNotDependOnForeignInternals() {
        for (String module : MODULES) {
            classes()
                    .that()
                    .resideInAPackage(ROOT + ".modules." + module + "..")
                    .should(notDependOnForeignInternals(module))
                    .because("跨模块只依赖 service 接口，不引用实现、Dao 或实体（" + module + "）")
                    .check(productionClasses());
        }
    }

    /** service.impl 包内的顶层类统一以 Impl 结尾，便于按命名识别实现层。 */
    @Test
    @DisplayName("[AC-1] service.impl 类名以 Impl 结尾")
    void serviceImplementationsEndWithImpl() {
        classes()
                .that()
                .resideInAPackage("..service.impl..")
                .and(JavaClass.Predicates.TOP_LEVEL_CLASSES)
                .and(NOT_FROZEN_HELPER)
                .should()
                .haveSimpleNameEndingWith("Impl")
                .because("service 契约实现统一以 Impl 结尾")
                .check(productionClasses());
    }

    /** service.impl 包内的实现类必须实现本模块 service 包（含子包）中的接口。 */
    @Test
    @DisplayName("[AC-1] service.impl 实现本模块 service 接口")
    void serviceImplementationsImplementModuleContract() {
        for (String module : MODULES) {
            classes()
                    .that()
                    .resideInAPackage(ROOT + ".modules." + module + ".service.impl..")
                    .and()
                    .haveSimpleNameEndingWith("Impl")
                    .should(implementModuleServiceInterface(module))
                    .because("实现层只实现本模块 service 契约，跨模块协作走对方 service 接口")
                    .check(productionClasses());
        }
    }

    /** 模块 dao 包（不含子包）直接声明的接口统一以 Dao 结尾；JpaRepository 与 MyBatis Mapper 是实现细节，放在 dao 子包，不参与此命名约束。 */
    @Test
    @DisplayName("[AC-1] dao 包接口以 Dao 结尾")
    void daoInterfacesEndWithDao() {
        classes()
                .that(JavaClass.Predicates.INTERFACES)
                .and()
                .resideInAPackage("..dao")
                .should()
                .haveSimpleNameEndingWith("Dao")
                .because("业务代码只依赖 Dao 接口，持久层实现细节留在 dao 子包")
                .check(productionClasses());
    }

    /** 业务模块只落在 modules 包下：根包直系只放启动类，common 作为横切基础设施保持顶层。新增业务包若回到根级，这里立即失败，模块归组约定不只在文档里成立。 */
    @Test
    @DisplayName("[AC-1] 业务模块类只位于 modules 包下")
    void businessModulesResideUnderModules() {
        classes()
                .that()
                .resideInAPackage(ROOT + "..")
                .and(
                        DescribedPredicate.not(
                                JavaClass.Predicates.belongToAnyOf(YilianApplication.class)))
                .should()
                .resideInAnyPackage(ROOT + ".common..", ROOT + ".modules..")
                .because("业务模块统一收在 modules 下；common 是横切基础设施；根包只放启动类")
                .check(productionClasses());
    }

    /**
     * 构造 controller 不依赖持久层的规则，供自检复用同一规则对象。
     *
     * @return 禁止 controller 依赖持久层的规则
     */
    static ArchRule controllerMustNotDependOnDao() {
        return noClasses()
                .that()
                .resideInAPackage("..controller..")
                .should()
                .dependOnClassesThat()
                .resideInAnyPackage("..dao..", "..repository..")
                .because("Controller 只做参数校验与编排，持久化访问经同模块 Service 接口");
    }

    /**
     * 构造生产代码不依赖 Spring JDBC 模板的规则，供自检复用同一规则对象。
     *
     * @return 禁止依赖 Spring JDBC 核心包的规则
     */
    static ArchRule productionMustNotDependOnSpringJdbc() {
        return noClasses()
                .that()
                .resideInAPackage(ROOT + "..")
                .should()
                .dependOnClassesThat()
                .resideInAPackage("org.springframework.jdbc.core..")
                .because("生产代码数据访问统一走 JPA 与 MyBatis Mapper，不再直接使用 JdbcTemplate/JdbcClient 等模板 API");
    }

    /**
     * 生产类扫描结果；只导入生产 classpath，测试类由导入选项排除。
     *
     * @return 生产类集合
     */
    private static synchronized JavaClasses productionClasses() {
        if (productionClasses == null) {
            productionClasses =
                    new ClassFileImporter()
                            .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                            .importPackages(ROOT);
        }
        return productionClasses;
    }

    /**
     * 生成指定模块之外、不允许被依赖的包模式。
     *
     * @param module 当前模块
     * @return 他模块实现层、持久层与实体的包模式
     */
    private static String[] foreignInternals(String module) {
        return MODULES.stream()
                .filter(other -> !other.equals(module))
                .flatMap(
                        other ->
                                Stream.of(
                                        ROOT + ".modules." + other + ".service.impl..",
                                        ROOT + ".modules." + other + ".dao..",
                                        ROOT + ".modules." + other + ".entity.."))
                .toArray(String[]::new);
    }

    /**
     * 校验一个类不直接依赖他模块的实现层、持久层或实体，冻结依赖按源类与目标类精确放行。
     *
     * @param module 当前模块
     * @return 依赖方向判定条件
     */
    private static ArchCondition<JavaClass> notDependOnForeignInternals(String module) {
        PackageMatchers foreignPackages = PackageMatchers.of(foreignInternals(module));
        return new ArchCondition<>("不依赖他模块实现层、持久层与实体") {
            @Override
            public void check(JavaClass javaClass, ConditionEvents events) {
                for (Dependency dependency : javaClass.getDirectDependenciesFromSelf()) {
                    JavaClass target = dependency.getTargetClass();
                    if (isFrozenCrossModuleDependency(javaClass, target)) {
                        continue;
                    }
                    if (foreignPackages.test(target.getPackageName())) {
                        events.add(
                                SimpleConditionEvent.violated(
                                        dependency, dependency.getDescription()));
                    }
                }
            }
        };
    }

    /**
     * 判断一条依赖边是否在冻结 allow-list 中。
     *
     * @param origin 依赖源类
     * @param target 依赖目标类
     * @return 是否为冻结依赖
     */
    private static boolean isFrozenCrossModuleDependency(JavaClass origin, JavaClass target) {
        return FROZEN_CROSS_MODULE_DEPENDENCIES.contains(
                origin.getName() + "->" + target.getName());
    }

    /**
     * 校验实现类直接实现的接口来自本模块 service 包。
     *
     * @param module 当前模块
     * @return 实现契约的判定条件
     */
    private static ArchCondition<JavaClass> implementModuleServiceInterface(String module) {
        String serviceRoot = ROOT + ".modules." + module + ".service";
        return new ArchCondition<>("实现本模块 service 包中的接口") {
            @Override
            public void check(JavaClass javaClass, ConditionEvents events) {
                boolean implemented =
                        javaClass.getRawInterfaces().stream()
                                .anyMatch(
                                        contract ->
                                                contract.getPackageName().equals(serviceRoot)
                                                        || contract.getPackageName()
                                                                .startsWith(serviceRoot + "."));
                if (!implemented) {
                    events.add(
                            SimpleConditionEvent.violated(
                                    javaClass,
                                    javaClass.getName() + " 未实现 " + serviceRoot + " 包中的接口"));
                }
            }
        };
    }
}
