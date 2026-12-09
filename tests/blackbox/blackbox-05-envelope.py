# -*- coding: utf-8 -*-
"""套件 5:错误信封一致性(API.md §1.2)。

覆盖:未知路径 404、405 方法不允许、415 媒体类型、坏 JSON 40001;
并汇总 suites 1–4 期间所有 4xx/5xx 响应的信封形状违例
(code 非 0 整数/message 非空中文/data 字段存在)。
"""
import importlib.util
import json
import os

_HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("bb", os.path.join(_HERE, "blackbox-lib.py"))
b = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(b)


def run():
    b.set_suite("envelope")
    at = b.admin_token()
    ut = b.user_token()

    b.section("S5.1 404 未知路径")
    # 无 token 未知路径:安全过滤器先于路由,40100(与 S01 全端点 401 行为一致)或 404 均记;
    # 带 token 未知路径:契约 404 + 信封。
    for path, tok in [("/api/definitely-not-exist", None),
                      ("/api/practice/nonexistent-sub", ut),
                      ("/api/admin/nonexistent", at),
                      ("/api/v0/legacy", None)]:
        r = b.http("GET", path, token=tok)
        if tok:
            b.expect_status("E01." + path.split("/")[-1][:10], "GET %s → 404" % path, r, 404)
        else:
            b.check("E01." + path.split("/")[-1][:10],
                    "无 token GET %s → 40100(安全过滤先行)或 404 记录实际" % path,
                    "HTTP 401 code=40100 或 HTTP 404",
                    "HTTP %s code=%s" % (r.status, r.body_code()),
                    ok=(r.status == 401 and r.body_code() == 40100) or r.status == 404)
        b.check("E02." + path.split("/")[-1][:10], "%s 响应为 JSON 信封(非 HTML 错误页)" % path,
                "JSON", "html" if (r.text or "").lstrip().startswith("<") else "json",
                ok=not (r.text or "").lstrip().startswith("<"))
        if r.status == 404:
            b.expect_envelope("E03." + path.split("/")[-1][:10], "404 信封形状", r)

    b.section("S5.2 405 方法不允许")
    for method, path, tok in [
            ("POST", "/api/auth/me", ut),            # GET-only
            ("DELETE", "/api/practice/next", ut),    # GET-only
            ("PUT", "/api/practice/today", ut),
            ("GET", "/api/admin/generation/import", at),  # POST-only(读探测)
            ("POST", "/api/admin/overview", at)]:
        kw = {}
        if method in ("POST", "PUT"):
            kw = {"json_body": {}}
        r = b.http(method, path, token=tok, **kw)
        b.check("E04.%s_%s" % (method.lower(), path.split("/")[-1][:10]),
                "%s %s → 405/404 记录实际(40500 契约)" % (method, path),
                "HTTP 405 code=40500",
                "HTTP %s code=%s" % (r.status, r.body_code()),
                ok=(r.status == 405 and r.body_code() == 40500)
                or (r.status == 404 and r.body_code() == 40400))

    b.section("S5.3 415 媒体类型")
    r = b.http("POST", "/api/auth/login",
               raw_body=json.dumps({"username": b.USER_NAME, "password": b.USER_PASSWORD}),
               content_type="text/plain")
    b.check("E05", "login text/plain → 41500 记录实际", "HTTP 415 code=41500",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 415 and r.body_code() == 41500)
    r = b.http("POST", "/api/practice/attempts", token=ut,
               raw_body="a=1&b=2", content_type="application/x-www-form-urlencoded")
    b.check("E06", "attempts form 类型 → 41500 记录实际", "HTTP 415 code=41500",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 415 and r.body_code() == 41500)

    b.section("S5.4 坏 JSON")
    r = b.http("POST", "/api/auth/login", raw_body="not-json{{")
    b.check("E07", "login 坏 JSON → 40001 记录实际(40000/40001)", "HTTP 400 code=40001",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 400 and r.body_code() in (40000, 40001))
    r = b.http("POST", "/api/admin/banks", token=at, raw_body='{"name": ')
    b.check("E08", "banks 坏 JSON → 40001 记录实际", "HTTP 400 code=40001",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 400 and r.body_code() in (40000, 40001))

    b.section("S5.5 全套件错误信封汇总")
    viols = b.envelope_violations
    b.check("E09", "suites 1-4 全部 4xx/5xx 响应信封形状合规", "0 违例",
            "违例=%d %s" % (len(viols), [v["case"] for v in viols][:8]),
            ok=len(viols) == 0)


if __name__ == "__main__":
    run()
    s = b.summary()
    print("\n套件5结果: total=%d pass=%d fail=%d" % (s["total"], s["pass"], s["fail"]))
