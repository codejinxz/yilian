package io.github.codejinxz.yilian.architecture;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;

/**
 * 源文件的 package 声明必须与所在目录一致。
 *
 * <p>javac 对显式传入的源文件不校验目录与包声明是否一致，surefire 又按 class 文件扫描用例，所以“文件移动了、package
 * 没跟着改”不会被构建发现；这里直接读源码树逐文件比对，让这类不一致在测试阶段失败。源码根取 Maven 的项目目录，与 {@code mvn test} 的工作目录一致。
 */
class PackageDirectoryConsistencyTest {

    private static final Pattern PACKAGE_LINE =
            Pattern.compile("(?m)^\\s*package\\s+([\\w.]+)\\s*;");

    /** 每个源文件的 package 声明都要等于它相对 src/{main,test}/java 的目录路径。 */
    @Test
    @DisplayName("[AC-1] 源文件 package 声明与目录一致")
    void packageDeclarationsMatchDirectories() throws IOException {
        List<String> mismatches = new ArrayList<>();
        int checked = 0;
        for (String sourceSet : List.of("main", "test")) {
            Path javaRoot = Paths.get("src", sourceSet, "java");
            try (Stream<Path> sources = Files.walk(javaRoot)) {
                for (Path file :
                        sources.filter(path -> path.toString().endsWith(".java")).toList()) {
                    checked++;
                    String declared =
                            PACKAGE_LINE
                                    .matcher(Files.readString(file, StandardCharsets.UTF_8))
                                    .results()
                                    .findFirst()
                                    .map(match -> match.group(1))
                                    .orElse("(none)");
                    // 按 Path 段拼接包名而不替换分隔符：Windows 与 Linux 的文件分隔符不同
                    Path parent = javaRoot.relativize(file).getParent();
                    String directory =
                            parent == null
                                    ? ""
                                    : StreamSupport.stream(parent.spliterator(), false)
                                            .map(Path::toString)
                                            .collect(Collectors.joining("."));
                    if (!declared.equals(directory)) {
                        mismatches.add(file + ": package=" + declared + " directory=" + directory);
                    }
                }
            }
        }
        // 哨兵：扫描必须覆盖到整棵源码树，否则“零不一致”与“没扫到”无法区分。
        assertThat(checked).isGreaterThan(500);
        assertThat(mismatches).isEmpty();
    }
}
