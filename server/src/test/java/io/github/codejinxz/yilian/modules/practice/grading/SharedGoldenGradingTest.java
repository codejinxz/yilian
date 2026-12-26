package io.github.codejinxz.yilian.modules.practice.grading;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.codejinxz.yilian.modules.content.service.vo.SentenceChunk;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Named;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;

import tools.jackson.databind.ObjectMapper;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.stream.Stream;

/**
 * 判分共享黄金集对拍：读取仓根 tests/golden/grading-shared.json，锁定 Java 主链与前端 {@code gradeCloze} 相同的逐槽判分语义。
 *
 * <p>共享集只收录双端批注形状一致的 CLOZE 用例；Java 专有的整句/看答案口径仍由 {@link
 * io.github.codejinxz.yilian.modules.practice.golden.GoldenGradingSetTest} 覆盖。
 */
class SharedGoldenGradingTest {

    /** 共享资产文件名（Maven testResources 将其挂到 classpath 根）。 */
    private static final String SHARED_FILE = "grading-shared.json";

    /** 共享资产最低条数；低于此值说明文件被误删或裁剪。 */
    private static final int MIN_CASES = 20;

    private static final ObjectMapper MAPPER = new ObjectMapper();

    /**
     * 参数源：每条共享用例一个具名参数，失败输出直接定位到用例 id。
     *
     * @return 具名用例流
     */
    static Stream<Named<SharedCase>> sharedCases() {
        return load().cases().stream()
                .map(testCase -> Named.of(testCase.id() + " " + testCase.zh(), testCase));
    }

    /**
     * 逐条对拍判分主链：断言总分与逐槽整块命中状态。
     *
     * @param testCase 共享用例
     */
    @ParameterizedTest(name = "{0}")
    @MethodSource("sharedCases")
    @DisplayName("[AC-3] 共享黄金集对拍 gradeCloze")
    void sharedGoldenMatchesGrader(SharedCase testCase) {
        assertThat(testCase.mode()).as("[%s] 共享集只收录 CLOZE 用例", testCase.id()).isEqualTo("CLOZE");

        GradingResult actual =
                Grader.gradeCloze(testCase.chunks(), testCase.blank(), testCase.userAnswer());

        assertThat(actual.score())
                .as("[%s] score", testCase.id())
                .isEqualTo(testCase.expected().score());
        assertThat(actual.annotations())
                .as("[%s] 批注数量应与挖空数量一致", testCase.id())
                .hasSize(testCase.blank().size());
        assertThat(actual.annotations().stream().map(GradingAnnotation::correct).toList())
                .as("[%s] perChunk", testCase.id())
                .isEqualTo(testCase.expected().perChunk());
    }

    /**
     * 读取共享资产并做最低条数校验。
     *
     * @return 共享资产
     */
    private static SharedFile load() {
        try (InputStream stream =
                SharedGoldenGradingTest.class.getClassLoader().getResourceAsStream(SHARED_FILE)) {
            if (stream == null) {
                throw new IllegalStateException("共享黄金集缺失：" + SHARED_FILE);
            }
            SharedFile file = MAPPER.readValue(stream, SharedFile.class);
            if (file.cases() == null || file.cases().size() < MIN_CASES) {
                throw new IllegalStateException(
                        "共享黄金集条数不足：" + SHARED_FILE + " 至少需要 " + MIN_CASES + " 条");
            }
            return file;
        } catch (IOException exception) {
            throw new UncheckedIOException("共享黄金集解析失败：" + SHARED_FILE, exception);
        }
    }

    /** 共享资产根结构。 */
    record SharedFile(
            int version, String description, String sharedRationale, List<SharedCase> cases) {}

    /** 单条共享用例：CLOZE 输入与期望分数、逐槽命中状态。 */
    record SharedCase(
            String id,
            String mode,
            String zh,
            List<SentenceChunk> chunks,
            List<Integer> blank,
            List<String> userAnswer,
            Expected expected,
            String sharedRationale) {}

    /** 期望值：总分与按 blank 顺序排列的逐槽整块命中状态。 */
    record Expected(Integer score, List<Boolean> perChunk) {}
}
