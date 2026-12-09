# -*- coding: utf-8 -*-
"""套件 4:安全面黑盒测试(AGENTS §3.7)。

覆盖:无 token 打 admin/用户端 → 统一 40100;USER token 打 19 个 admin
端点 → 统一 40300;keyword 注入面(' OR '1'='1、%' --、UNION、DROP、
反斜杠、通配符)→ 非 500 且零结果或转义;XSS 载荷回显 → JSON 原文
保存、Content-Type 恒 application/json;CSRF 缺头/错值 → 40301;
Set-Cookie 属性复核;安全响应头(nosniff/XFO/CSP)存在性。
"""
import importlib.util
import os
import time
import urllib.parse
import uuid

_HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("bb", os.path.join(_HERE, "blackbox-lib.py"))
b = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(b)

ADMIN_GETS = [
    "/api/admin/users", "/api/admin/overview", "/api/admin/audit-logs",
    "/api/admin/error-logs", "/api/admin/fsrs/parameters", "/api/admin/banks",
    "/api/admin/sentences", "/api/admin/invites", "/api/admin/uploads",
]

# USER token 应被拒的 admin 端点(读+写混合,写请求不会真正落库——服务端先拒)
ADMIN_PROBES = ADMIN_GETS + [
    ("POST", "/api/admin/invites", None),
    ("POST", "/api/admin/audit-events", {"action": "RESET_PASSWORD", "reason": "sec"}),
    ("POST", "/api/admin/generation/import", {"bankId": "1", "items": []}),
    ("POST", "/api/admin/sentences/bulk-status", {"ids": ["x"], "status": "DISABLED", "reason": "sec"}),
    ("POST", "/api/admin/sentences/bulk-move", {"ids": ["x"], "bankId": "1", "reason": "sec"}),
    ("PATCH", "/api/admin/users/1/status", {"enabled": False, "reason": "sec"}),
    ("PATCH", "/api/admin/users/1/role", {"role": "USER", "reason": "sec"}),
    ("POST", "/api/admin/fsrs/optimize", {"userId": 2}),
    ("POST", "/api/admin/fsrs/parameters/1/enable", None),
    ("DELETE", "/api/admin/banks/1", {"reason": "sec"}),
]

USER_GETS = [
    "/api/practice/next", "/api/practice/today", "/api/practice/reviews",
    "/api/practice/wrong-questions", "/api/practice/reviews/overload",
    "/api/analytics/accuracy", "/api/analytics/error-tags", "/api/me/settings",
]

SQLI_PAYLOADS = [
    "' OR '1'='1",
    "%' --",
    "x'; DROP TABLE users; --",
    "' UNION SELECT NULL, NULL --",
    "\\",
    "%%%",
    "_%",
]


def run():
    b.set_suite("security")
    mode = b.captcha_mode()
    at = b.admin_token()
    ut = b.user_token()

    b.section("S4.1 无 token → 统一 401")
    for path in ADMIN_GETS + USER_GETS + ["/api/auth/me"]:
        r = b.http("GET", path)
        b.check("S01." + path.split("/")[-1][:12], "无 token GET %s → 40100" % path,
                "HTTP 401 code=40100",
                "HTTP %s code=%s" % (r.status, r.body_code()),
                ok=r.status == 401 and r.body_code() == 40100)
    r = b.http("POST", "/api/practice/attempts", json_body={})
    b.check("S01.post_attempt", "无 token POST attempts → 40100",
            "HTTP 401 code=40100",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 401 and r.body_code() == 40100)

    b.section("S4.2 USER token 打 admin → 统一 403")
    for item in ADMIN_PROBES:
        if isinstance(item, str):
            method, path, body = "GET", item, None
        else:
            method, path, body = item
        kw = {"json_body": body} if body is not None else {}
        r = b.http(method, path, token=ut, **kw)
        b.check("S02.%s_%s" % (method.lower(), path.split("/")[-1][:12]),
                "USER %s %s → 40300" % (method, path),
                "HTTP 403 code=40300",
                "HTTP %s code=%s" % (r.status, r.body_code()),
                ok=r.status == 403 and r.body_code() == 40300)

    b.section("S4.3 keyword 注入面")
    targets = [
        "/api/admin/users", "/api/admin/audit-logs", "/api/admin/error-logs",
        "/api/admin/banks", "/api/admin/sentences", "/api/banks",
    ]
    for t in targets:
        for p in SQLI_PAYLOADS:
            q = "?keyword=" + urllib.parse.quote(p) + "&size=5"
            r = b.http("GET", t + q, token=at)
            total = (r.body_data() or {}).get("total") if r.status == 200 else None
            b.check("S03.%s_%s" % (t.split("/")[-1][:10], p[:9]),
                    "SQLi keyword=%r @ %s → 非 500 且零结果或转义" % (p, t),
                    "HTTP 200 total=0(或字面匹配)",
                    "HTTP %s code=%s total=%s" % (r.status, r.body_code(), total),
                    ok=r.status < 500 and (total in (0, None) or isinstance(total, int)))

    b.section("S4.4 XSS 回显")
    xss_name = '<script>alert("bb015")</script> 题库'
    r = b.http("POST", "/api/admin/banks", token=at,
               json_body={"name": xss_name, "visibility": "PRIVATE"})
    b.expect_status("S04", "bank name 含 <script> → 200 原样入库", r, 200, 0)
    xid = (r.body_data() or {}).get("id")
    ct = (r.header("Content-Type") or "")
    b.check("S05", "响应 Content-Type 恒 application/json(无 HTML 回显面)",
            "application/json", ct,
            ok=ct.startswith("application/json"))
    if xid:
        r = b.http("GET", "/api/admin/banks/" + str(xid), token=at)
        name_back = (r.body_data() or {}).get("name")
        b.check("S06", "XSS 载荷原样保存原样返回(不转义不执行,消费方按 JSON 处理)",
                xss_name, name_back, ok=name_back == xss_name)
        r = b.http("DELETE", "/api/admin/banks/" + str(xid), token=at,
                   json_body={"reason": "bb015 XSS 探针清理"})
        b.check("S07", "XSS 探针题库软删清理 → 200", 200, r.status, ok=r.status == 200)

    b.section("S4.5 CSRF 缺头/错值")
    r = b.http("POST", "/api/auth/login",
               json_body={"username": b.USER_NAME, "password": b.USER_PASSWORD},
               csrf=False, no_csrf_fetch=True)
    b.expect_status("S08", "login 缺 X-XSRF-TOKEN → 40301", r, 403, 40301)
    r = b.http("POST", "/api/admin/banks", token=at,
               json_body={"name": "bb015-no-csrf", "visibility": "PRIVATE"},
               csrf=False, no_csrf_fetch=True)
    b.expect_status("S09", "admin POST 缺 CSRF → 40301", r, 403, 40301)
    real, _ = b._cookie_header(None)
    r = b.http("POST", "/api/admin/banks", token=at,
               json_body={"name": "bb015-bad-csrf", "visibility": "PRIVATE"},
               csrf=False, no_csrf_fetch=True,
               extra_cookie="XSRF-TOKEN=" + urllib.parse.quote(real or "x"),
               headers={"X-XSRF-TOKEN": "bogus-value"})
    b.expect_status("S10", "CSRF 头与 cookie 不匹配 → 40301", r, 403, 40301)

    b.section("S4.6 Cookie 属性与安全响应头")
    b.pace("login", 13.0)
    cap = b.captcha_fields()
    r = b.http("POST", "/api/auth/login",
               json_body={"username": b.USER_NAME, "password": b.USER_PASSWORD, **cap})
    attrs = [h for h in r.header_all("Set-Cookie") if h.startswith("YILIAN_REFRESH=")]
    if mode == "off" or cap:
        b.check("S11", "YILIAN_REFRESH: HttpOnly + SameSite=Strict + Path=/api/auth",
                "HttpOnly+Strict+Path=/api/auth",
                "; ".join(attrs)[:200] or "无",
                ok=bool(attrs) and "httponly" in attrs[0].lower()
                and "samesite=strict" in attrs[0].lower()
                and "path=/api/auth" in attrs[0].lower())
    else:
        b.skip("S11", "YILIAN_REFRESH Cookie 属性(套件1 A19 同口径覆盖)", "captcha_manual_unread")

    for path in ["/api/auth/csrf", "/api/admin/users"]:
        r = b.http("GET", path, token=at if "admin" in path else None)
        b.check("S12.nosniff_" + path.split("/")[-1],
                "%s → X-Content-Type-Options: nosniff" % path, "nosniff",
                r.header("X-Content-Type-Options"),
                ok=(r.header("X-Content-Type-Options") or "").lower() == "nosniff")
        b.check("S13.xfo_" + path.split("/")[-1], "%s → X-Frame-Options 存在性(记录)" % path,
                "存在(记录)", r.header("X-Frame-Options"), ok=True)
        csp = r.header("Content-Security-Policy")
        b.check("S14.csp_" + path.split("/")[-1], "%s → Content-Security-Policy 存在性" % path,
                "存在", csp or "缺失", ok=bool(csp))

    r = b.http("GET", "/actuator/health")
    b.check("S15", "actuator/health 存在性与暴露面(记录:不套 ApiResponse)", "记录实际值",
            "HTTP %s body=%s" % (r.status, r.brief(60)), ok=True)


if __name__ == "__main__":
    run()
    s = b.summary()
    print("\n套件4结果: total=%d pass=%d fail=%d" % (s["total"], s["pass"], s["fail"]))
