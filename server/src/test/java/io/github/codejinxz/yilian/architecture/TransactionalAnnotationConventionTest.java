package io.github.codejinxz.yilian.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import com.tngtech.archunit.core.domain.JavaAnnotation;
import com.tngtech.archunit.core.domain.JavaClass;
import com.tngtech.archunit.core.domain.JavaClasses;
import com.tngtech.archunit.core.domain.JavaMethod;
import com.tngtech.archunit.core.importer.ClassFileImporter;
import com.tngtech.archunit.core.importer.ImportOption;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * 事务注解纪律的可执行约束：生产代码的事务注解必须声明 rollbackFor = Exception.class（写事务）或 readOnly = true（只读事务），且 Dao 与 LLM
 * 适配器不得持有事务边界。
 */
class TransactionalAnnotationConventionTest {

    private static final String ROOT = "io.github.codejinxz.yilian";

    private static final String TRANSACTIONAL_NAME = Transactional.class.getName();

    /** 只导入生产类，避免测试代码中的事务方法影响约束判断。 */
    private static final JavaClasses PRODUCTION_CLASSES =
            new ClassFileImporter()
                    .withImportOption(ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
                    .importPackages(ROOT);

    /** 生产代码每个 @Transactional 注解都要符合写事务/只读事务属性约定。 */
    @Test
    @DisplayName("[AC-2] 生产代码事务注解均声明 rollbackFor 或 readOnly")
    void everyProductionTransactionalAnnotationIsCompliant() {
        List<String> violations = new ArrayList<>();
        for (JavaClass javaClass : PRODUCTION_CLASSES) {
            for (JavaAnnotation<JavaClass> annotation : javaClass.getAnnotations()) {
                if (isTransactional(annotation) && !isCompliant(annotation)) {
                    violations.add(javaClass.getName() + " (类级注解)");
                }
            }
            for (JavaMethod method : javaClass.getMethods()) {
                for (JavaAnnotation<JavaMethod> annotation : method.getAnnotations()) {
                    if (isTransactional(annotation) && !isCompliant(annotation)) {
                        violations.add(
                                javaClass.getName() + "#" + method.getName() + " -> " + annotation);
                    }
                }
            }
        }
        assertThat(violations)
                .as("事务注解必须带 rollbackFor = Exception.class 或 readOnly = true")
                .isEmpty();
    }

    /** dao 与 llm 适配器不持有事务边界，事务统一由调用方 Service 提供。 */
    @Test
    @DisplayName("[AC-2] dao 与 llm 适配器不含 @Transactional")
    void daoAndLlmComponentsDoNotDeclareTransactions() {
        List<String> violations = new ArrayList<>();
        for (JavaClass javaClass : PRODUCTION_CLASSES) {
            if (!isDaoOrLlmPackage(javaClass.getPackageName())) {
                continue;
            }
            for (JavaAnnotation<JavaClass> annotation : javaClass.getAnnotations()) {
                if (isTransactional(annotation)) {
                    violations.add(javaClass.getName() + " (类级注解)");
                }
            }
            for (JavaMethod method : javaClass.getMethods()) {
                for (JavaAnnotation<JavaMethod> annotation : method.getAnnotations()) {
                    if (isTransactional(annotation)) {
                        violations.add(javaClass.getName() + "#" + method.getName());
                    }
                }
            }
        }
        assertThat(violations).as("dao/llm 适配器不应声明 @Transactional").isEmpty();
    }

    /**
     * 判断注解是否为 Spring 事务注解。
     *
     * @param annotation ArchUnit 注解
     * @return 是 @Transactional 返回 true
     */
    private static boolean isTransactional(JavaAnnotation<?> annotation) {
        return annotation.getRawType().getName().equals(TRANSACTIONAL_NAME);
    }

    /**
     * 判断事务注解是否满足写事务或只读事务的属性约定。
     *
     * @param annotation @Transactional 注解
     * @return 声明 rollbackFor = Exception.class 或 readOnly = true 返回 true
     */
    private static boolean isCompliant(JavaAnnotation<?> annotation) {
        Transactional transactional = annotation.as(Transactional.class);
        return transactional.readOnly()
                || Arrays.asList(transactional.rollbackFor()).contains(Exception.class);
    }

    /**
     * 判断包是否属于 dao 或 llm 适配器包。
     *
     * @param packageName 包名
     * @return 任一包段为 dao 或 llm 时返回 true
     */
    private static boolean isDaoOrLlmPackage(String packageName) {
        for (String segment : packageName.split("\\.")) {
            if ("dao".equals(segment) || "llm".equals(segment)) {
                return true;
            }
        }
        return false;
    }
}
