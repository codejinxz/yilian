import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ErrorState } from "@/components/feedback";
import { ApiError } from "@/lib/api";

/**
 * ErrorState 语境文案：离线保留本机暂存与联网提交提示；403 展示拒绝访问标题与通用权限说明。
 */

describe("ErrorState", () => {
  it("离线：保留「网络暂时不可用」与答案本机保存文案", () => {
    render(
      <ErrorState
        error={new ApiError(0, -1, "网络连接失败，请检查网络后重试", "transport")}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("网络暂时不可用");
    expect(screen.getByRole("alert")).toHaveTextContent("已经填写的答案会保存在本机，联网后再提交");
  });

  it("403：展示服务端拒绝访问与通用权限说明", () => {
    render(<ErrorState error={new ApiError(403, 40300, "服务端拒绝访问")} onRetry={vi.fn()} />);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("服务端拒绝访问");
    expect(alert).toHaveTextContent("当前账号没有访问该内容的权限");
  });

  it("普通错误：使用通用标题并透出服务端 message", () => {
    render(
      <ErrorState error={new ApiError(500, 500, "服务响应异常，请稍后重试")} onRetry={vi.fn()} />,
    );

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("页面暂时打不开");
    expect(alert).toHaveTextContent("服务响应异常，请稍后重试");
  });
});
