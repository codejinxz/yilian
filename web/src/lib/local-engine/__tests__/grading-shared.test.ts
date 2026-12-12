// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { type GradingChunk, gradeCloze } from "@/features/practice/grading";

/** 共享黄金集单条用例：与 Java 侧读取同一份 JSON，字段一一对应。 */
interface SharedCase {
  id: string;
  mode: string;
  zh: string;
  chunks: GradingChunk[];
  blank: number[];
  userAnswer: string[];
  expected: { score: number; perChunk: boolean[] };
  sharedRationale: string;
}

interface SharedFile {
  version: number;
  description: string;
  sharedRationale: string;
  cases: SharedCase[];
}

const sharedFile = JSON.parse(
  readFileSync(new URL("../../../../../tests/golden/grading-shared.json", import.meta.url), "utf8"),
) as SharedFile;

describe("判分共享黄金集（Java 与前端读取同一文件）", () => {
  it("至少包含 20 条用例", () => {
    expect(sharedFile.cases.length).toBeGreaterThanOrEqual(20);
  });

  for (const testCase of sharedFile.cases) {
    it(`${testCase.id} ${testCase.zh}`, () => {
      expect(testCase.mode).toBe("CLOZE");

      const result = gradeCloze({
        sentence: testCase.zh,
        chunks: testCase.chunks,
        blank: testCase.blank,
        answers: testCase.userAnswer,
      });

      expect(result.score).toBe(testCase.expected.score);
      expect(result.annotations).toHaveLength(testCase.blank.length);
      expect(result.annotations.map((annotation) => annotation.correct)).toEqual(
        testCase.expected.perChunk,
      );
    });
  }
});
