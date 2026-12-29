package io.github.codejinxz.yilian.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.core.domain.JavaAnnotation;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.JavaMethod;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;

import io.github.codejinxz.yilian.common.logging.OperationLog;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

/**
 * 操作日志模块词表的可执行约束：生产代码 {@code @OperationLog(module = ...)} 必须落在 {@code admin_audit_log.module} 的数据库
 * CHECK 允许值内，防止非法值在运行期被归一吞掉或写库失败。
 */
class OperationLogModuleConventionTest {

    private static final String ROOT = "io.github.codejinxz.yilian";

    private static final String OPERATION_LOG_NAME = OperationLog.class.getName();

    /** 数据库 CHECK 约束允许的模块名集合。 */
    private static final Set<String> ALLOWED_MODULES =
            Set.of("account", "content", "practice", "ai", "admin", "analytics", "system");

    /** 只导入生产类，避免测试夹具中的旧模块名干扰词表校验。 */
    private static final JavaClasses PRODUCTION_CLASSES =
            new ClassFileImporter()
                    .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                    .importPackages(ROOT);

    /** 生产代码每个操作日志注解的 module 都必须在数据库白名单内。 */
    @Test
    @DisplayName("[AC-4] 生产代码 @OperationLog 的 module 均在数据库白名单内")
    void everyOperationLogModuleIsWhitelisted() {
        List<String> violations = new ArrayList<>();
        int annotatedMethods = 0;
        for (JavaClass javaClass : PRODUCTION_CLASSES) {
            for (JavaMethod method : javaClass.getMethods()) {
                for (JavaAnnotation<JavaMethod> annotation : method.getAnnotations()) {
                    if (!annotation.getRawType().getName().equals(OPERATION_LOG_NAME)) {
                        continue;
                    }
                    annotatedMethods++;
                    String module = annotation.as(OperationLog.class).module();
                    if (!ALLOWED_MODULES.contains(module)) {
                        violations.add(
                                javaClass.getName() + "#" + method.getName() + " module=" + module);
                    }
                }
            }
        }
        assertThat(annotatedMethods).as("生产代码应存在 @OperationLog 注解方法").isGreaterThan(0);
        assertThat(violations).as("module 必须是数据库 CHECK 允许值: " + ALLOWED_MODULES).isEmpty();
    }
}
