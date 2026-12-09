# -*- coding: utf-8 -*-
"""套件 1:鉴权流黑盒测试(API.md §4)。

覆盖:csrf/captcha 形状、login 错凭据 40101、验证码缺失/错误负例、
me 带/不带 token、refresh 无 cookie 40100 与轮换吊销、logout、register
非法/有效邀请码、新注册用户 passwordChanged 实际语义、40303 强制改密拦截
(pwdChanged=false 自签 token)、password 修改全链路(错误旧密 40101/
弱新密 40003/成功/还原)。

验证码口径:manual 模式走人工读图,读码失败按「验证码前置校验顺序」降级;
off 模式不带验证码字段,依赖图形码的负例标记 SKIP(原因 captcha_off)。

限流约定:login 10/min、register 5/min、password-change 5/min、
invite 5/10min —— 全部写请求经 pace() 保持 ≥13s 间隔。
"""
import importlib.util
import os
import time
import uuid

_HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("bb", os.path.join(_HERE, "blackbox-lib.py"))
b = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(b)

PACE = 13.0  # login/register/password-change 共用的最小间隔(秒)


def _cookie_attrs(resp, name):
    """取指定 cookie 的 Set-Cookie 原串列表。"""
    return [h for h in resp.header_all("Set-Cookie") if h.startswith(name + "=")]


def _refresh_value(resp):
    for h in _cookie_attrs(resp, "YILIAN_REFRESH"):
        return h.split(";", 1)[0]
    return None


def run():
    b.set_suite("auth")
    mode = b.captcha_mode()
    b.section("S1.1 csrf / captcha 形状")
    r = b.http("GET", "/api/auth/csrf")
    b.expect_status("A01", "csrf 200 + code=0", r, 200, 0)
    d = r.body_data() or {}
    b.check("A02", "csrf data.token 非空、headerName 正确",
            "token 非空 + X-XSRF-TOKEN",
            "token=%r header=%r" % (bool(d.get("token")), d.get("headerName")),
            ok=bool(d.get("token")) and d.get("headerName") == "X-XSRF-TOKEN")
    sc = r.header_all("Set-Cookie")
    xsrf_sc = [h for h in sc if h.startswith("XSRF-TOKEN=")]
    b.check("A03", "csrf Set-Cookie: XSRF-TOKEN 可读(HttpOnly 缺席)、SameSite=Strict",
            "HttpOnly 缺席 + SameSite=Strict + Path=/",
            "; ".join(xsrf_sc)[:160],
            ok=bool(xsrf_sc) and "httponly" not in xsrf_sc[0].lower()
            and "samesite=strict" in xsrf_sc[0].lower() and "path=/" in xsrf_sc[0].lower())

    r = b.http("GET", "/api/auth/captcha-image")
    b.expect_status("A04", "captcha-image 200 + code=0", r, 200, 0)
    d = r.body_data() or {}
    # 契约两种合法形状:开启态=enabled:true + captchaId/imageBase64 非空;
    # 关闭态(YILIAN_SECURITY_CAPTCHA_ENABLED=false 自动化口径)=enabled:false + 空挑战。
    # 开启态的图片形状已在人工读图流程中核实,此处两种都接受并记录实际。
    flag = d.get("enabled")
    if flag is True:
        ok5 = bool(d.get("captchaId")) and bool(d.get("imageBase64"))
    else:
        ok5 = flag is False
    b.check("A05", "captcha data 形状(开/关两态契约)", "开启态非空挑战 或 关闭态 enabled=false",
            "enabled=%r captchaId=%r image=%r" % (flag,
                                                  bool(d.get("captchaId")),
                                                  bool(d.get("imageBase64"))),
            ok=ok5)

    b.section("S1.2 login 错误路径")
    # 依赖图形码前置的负例:off 模式服务端直接放行,没有可测对象,标 SKIP。
    if mode == "off":
        b.skip("A06b", "login 缺 captcha → 40000(验证码前置校验)", "captcha_off")
        b.skip("A06c", "login 错 captcha → 40000(验证码前置校验)", "captcha_off")
    else:
        b.pace("login", PACE)
        r = b.http("POST", "/api/auth/login",
                   json_body={"username": "nobody-bb", "password": "wrong-pass-123"})
        b.expect_status("A06b", "login 缺 captcha → 40000 请输入图形验证码", r, 400, 40000)
        b.pace("login", PACE)
        r = b.http("POST", "/api/auth/login",
                   json_body={"username": "nobody-bb", "password": "wrong-pass-123",
                              "captchaId": "bb-no-such-captcha", "captchaCode": "zzzz"})
        b.expect_status("A06c", "login 错 captcha → 40000 验证码错误或已过期", r, 400, 40000)

    b.pace("login", PACE)
    # manual 模式:服务端 captcha 开启,login 先过图形码前置;off 模式:不带验证码字段。
    cap = b.captcha_fields()
    r = b.http("POST", "/api/auth/login",
               json_body={"username": "nobody-bb015", "password": "wrong-pass-123", **cap})
    if mode == "off" or cap:
        b.expect_status("A06", "login 不存在用户/错密码 → 40101(统一文案防枚举)", r, 401, 40101)
        msg = r.body_message() or ""
        b.check("A07", "40101 文案为「用户名或密码错误」统一口径", "用户名或密码错误", msg,
                ok="用户名或密码错误" in msg)
    else:
        b.check("A06", "login 错凭据 → 40101 [ENV-CAPTCHA 降级:验证码前置校验顺序]",
                "HTTP 400 code=40000 请输入图形验证码(先于 40101)",
                "HTTP %s code=%s msg=%s" % (r.status, r.body_code(), r.body_message()),
                ok=r.status == 400 and r.body_code() == 40000)
        b.skip("A07", "40101 文案断言(读码失败,未进入凭据校验)", "captcha_manual_unread")

    b.pace("login", PACE)
    r = b.http("POST", "/api/auth/login", json_body={"username": "", "password": ""})
    b.expect_status("A08", "login 空字段 → 40000 校验失败", r, 400, 40000)
    d = r.body_data()
    b.check("A09", "40000 可携带字段级 errors 明细", "data.errors 或 data=null",
            "data=%s" % (str(d)[:120]),
            ok=d is None or isinstance(d, dict))

    b.section("S1.3 me 带/不带 token")
    at = b.admin_token()
    r = b.http("GET", "/api/auth/me", token=at)
    b.expect_status("A10", "me + 自签 ADMIN token → 200", r, 200, 0)
    d = r.body_data() or {}
    b.check("A11", "me data 形状: admin 身份", "id=1/admin/ADMIN",
            "id=%s user=%s role=%s" % (d.get("id"), d.get("username"), d.get("role")),
            ok=str(d.get("id")) == "1" and d.get("username") == "admin"
            and d.get("role") == "ADMIN")
    r = b.http("GET", "/api/auth/me")
    b.expect_status("A12", "me 无 token → 40100", r, 401, 40100)
    r = b.http("GET", "/api/auth/me", token="garbage.token.sig")
    b.expect_status("A13", "me 垃圾 token → 40100", r, 401, 40100)
    r = b.http("GET", "/api/auth/me", token=b.sign_token("1", "admin", "ADMIN", ttl=-10))
    b.expect_status("A14", "me 过期 token → 40100", r, 401, 40100)

    b.section("S1.4 refresh / logout / 会话轮换")
    r = b.http("POST", "/api/auth/refresh")
    b.expect_status("A15", "refresh 无 cookie → 40100", r, 401, 40100)

    b.pace("login", PACE)
    cap16 = b.captcha_fields()
    r = b.http("POST", "/api/auth/login",
               json_body={"username": b.USER_NAME, "password": b.USER_PASSWORD, **cap16})
    if mode == "off":
        b.expect_status("A16", "login smoketest01 正确密码 → 200", r, 200, 0)
    elif not cap16:
        b.check("A16", "login smoketest01 → 200 [ENV-CAPTCHA 降级:验证码前置校验顺序]",
                "HTTP 400 code=40000 请输入图形验证码(先于凭据校验)",
                "HTTP %s code=%s msg=%s" % (r.status, r.body_code(), r.body_message()),
                ok=r.status == 400 and r.body_code() == 40000)
    else:
        b.expect_status("A16", "login smoketest01 正确密码 → 200", r, 200, 0)
    logged_in = (mode == "off" or bool(cap16)) and r.status == 200
    d = r.body_data() or {}
    b.check("A17", "AuthResponse 形状: accessToken/tokenType/expiresIn/user",
            "Bearer + expiresIn>0 + user",
            "tokenType=%s expiresIn=%s user=%s" % (d.get("tokenType"),
                                                    d.get("expiresIn"),
                                                    (d.get("user") or {}).get("username")),
            ok=logged_in and d.get("tokenType") == "Bearer" and (d.get("expiresIn") or 0) > 0
            and (d.get("user") or {}).get("username") == b.USER_NAME)
    b.check("A18", "登录用户 passwordChanged=true(常规账号无强制改密)", "True",
            repr((d.get("user") or {}).get("passwordChanged")),
            ok=logged_in and (d.get("user") or {}).get("passwordChanged") is True)
    cookie1 = _refresh_value(r)
    attrs = _cookie_attrs(r, "YILIAN_REFRESH")
    b.check("A19", "YILIAN_REFRESH Cookie 属性: HttpOnly+SameSite=Strict+Path=/api/auth",
            "HttpOnly + SameSite=Strict + Path=/api/auth",
            "; ".join(attrs)[:200] or "无 Set-Cookie",
            ok=logged_in and bool(attrs) and "httponly" in attrs[0].lower()
            and "samesite=strict" in attrs[0].lower()
            and "path=/api/auth" in attrs[0].lower())

    if not logged_in:
        reason = "captcha_off" if mode == "off" else "captcha_manual_unread"
        for cid, nm in [("A20", "refresh 带 cookie → 200 轮换"),
                        ("A21", "轮换新 token/cookie"),
                        ("A22", "旧 session id 刷新 40100"),
                        ("A23", "logout 200"),
                        ("A24", "logout 信封"),
                        ("A25", "logout 后 refresh 40100")]:
            b.skip(cid, "%s(无真实登录会话)" % nm, reason)
        new_tok = None
    else:
        r = b.http("POST", "/api/auth/refresh", token=None, extra_cookie=cookie1)
        b.expect_status("A20", "refresh 带 cookie → 200 轮换新 access token", r, 200, 0)
        cookie2 = _refresh_value(r)
        new_tok = (r.body_data() or {}).get("accessToken")
        b.check("A21", "轮换后 accessToken 更新且下发新 refresh cookie",
                "新 token + 新 cookie",
                "tok=%s cookie=%s" % (bool(new_tok), bool(cookie2)),
                ok=bool(new_tok) and bool(cookie2))

        r = b.http("POST", "/api/auth/refresh", extra_cookie=cookie1)
        b.expect_status("A22", "旧 session id 刷新 → 40100(轮换即吊销)", r, 401, 40100)

        r = b.http("POST", "/api/auth/logout", token=new_tok)
        b.expect_status("A23", "logout 带 Bearer+CSRF → 200 code=0", r, 200, 0)
        b.check("A24", "logout message 中文、data=null", "data=null",
                "message=%r data=%r" % (r.body_message(), r.body_data()),
                ok=r.body_data() is None and bool(r.body_message()))
        r = b.http("POST", "/api/auth/refresh", extra_cookie=cookie2)
        b.expect_status("A25", "logout 后 refresh → 40100(吊销全部会话)", r, 401, 40100)

    b.section("S1.5 register 邀请码")
    b.pace("register", PACE)
    cap26 = b.captcha_fields()
    r = b.http("POST", "/api/auth/register",
               json_body={"email": "bb015-%s@test.local" % uuid.uuid4().hex[:8],
                          "username": "bb015x%s" % uuid.uuid4().hex[:6],
                          "password": "Bb015#pw2026", "inviteCode": "YL-0000-DEAD", **cap26})
    if mode == "off" or cap26:
        b.expect_status("A26", "register 非法邀请码 → 40002", r, 400, 40002)
    else:
        b.check("A26", "register 非法邀请码 → 40002 [ENV-CAPTCHA 降级:验证码前置校验顺序]",
                "HTTP 400 code=40000 请输入图形验证码(先于 40002)",
                "HTTP %s code=%s msg=%s" % (r.status, r.body_code(), r.body_message()),
                ok=r.status == 400 and r.body_code() == 40000)

    b.pace("invite", 61.0)  # invite-code 场景 5 次/10min,只打一次
    r = b.http("POST", "/api/admin/invites", token=at)
    b.expect_status("A27", "POST /admin/invites → 200 一次性邀请码", r, 200, 0)
    invite = (r.body_data() or {}).get("code")
    b.check("A28", "邀请码形状 YL-XXXX-XXXX、明文仅随响应返回", "YL- 前缀",
            repr(invite), ok=bool(invite) and invite.startswith("YL-"))

    b.pace("register", PACE)
    cap29 = b.captcha_fields()
    uname = "bb015a%s" % uuid.uuid4().hex[:6]
    r = b.http("POST", "/api/auth/register",
               json_body={"email": "%s@test.local" % uname, "username": uname,
                          "password": "Bb015#pw2026", "inviteCode": invite, **cap29})
    registered = mode == "off" or bool(cap29)
    if not registered:
        b.skip("A29", "register 有效邀请码 → 200(读码失败,未进入邀请码校验)",
               "captcha_manual_unread")
        new_tok = None
    else:
        b.expect_status("A29", "register 有效邀请码 → 200 直接登录", r, 200, 0)
        d = r.body_data() or {}
        new_tok = d.get("accessToken")
        b.check("A30", "注册即登录: AuthResponse + USER 角色", "accessToken + USER",
                "tok=%s role=%s" % (bool(new_tok), (d.get("user") or {}).get("role")),
                ok=bool(new_tok) and (d.get("user") or {}).get("role") == "USER")
        # 注册语义黑盒核实:注册用户设的是自己的密码,服务端 passwordChanged 实际值。
        b.check("A31", "新注册用户 passwordChanged 实际值(记录口径)", "记录实际值",
                repr((d.get("user") or {}).get("passwordChanged")), ok=True)
        r = b.http("GET", "/api/practice/today", token=new_tok)
        b.check("A32", "新注册用户业务接口实际行为(记录:是否 40303)", "记录实际值",
                "HTTP %s code=%s" % (r.status, r.body_code()), ok=True)
        if new_tok:
            # 注册用例自建的账号在结束前软删,避免每轮运行累积测试用户。
            rd = b.http("POST", "/api/auth/delete-account", token=new_tok,
                        json_body={"password": "Bb015#pw2026"})
            print("清理:A29 注册账号软删 → HTTP %s code=%s" % (rd.status, rd.body_code()))
    if not registered:
        reason = "captcha_off" if mode == "off" else "captcha_manual_unread"
        for cid, nm in [("A30", "注册即登录形状"), ("A31", "passwordChanged 记录"),
                        ("A32", "新用户业务接口行为")]:
            b.skip(cid, nm, reason)

    b.section("S1.6 40303 强制改密拦截语义")
    pfalse = b.user_token(pwd_changed=False)
    r = b.http("GET", "/api/practice/today", token=pfalse)
    b.expect_status("A33", "pwdChanged=false 打业务接口 → 40303", r, 403, 40303)
    r = b.http("GET", "/api/auth/me", token=pfalse)
    b.expect_status("A34", "pwdChanged=false 打白名单 /me → 200", r, 200, 0)
    r = b.http("GET", "/api/auth/csrf")
    b.check("A35", "csrf 端点不受强制改密影响(PUBLIC)", 200, r.status, ok=r.status == 200)
    b.pace("password", PACE)
    r = b.http("PUT", "/api/auth/password", token=pfalse,
               json_body={"currentPassword": b.USER_PASSWORD, "newPassword": "x"})
    b.expect_status("A36", "pwdChanged=false 打白名单 /password(弱密 → 40003),可达", r, 400, 40003)

    b.section("S1.7 password 修改(smoketest01,改后还原)")
    b.pace("password", PACE)
    r = b.http("PUT", "/api/auth/password", token=b.user_token(),
               json_body={"currentPassword": "WrongOld#1", "newPassword": "Bb015#tmp1"})
    b.expect_status("A37", "改密旧密码错误 → 40101", r, 401, 40101)

    b.pace("password", PACE)
    r = b.http("PUT", "/api/auth/password", token=b.user_token(),
               json_body={"currentPassword": b.USER_PASSWORD, "newPassword": "short"})
    b.expect_status("A38", "改密弱新密码 → 40003", r, 400, 40003)

    b.pace("password", PACE)
    r = b.http("PUT", "/api/auth/password", token=b.user_token(),
               json_body={"currentPassword": b.USER_PASSWORD, "newPassword": "Bb015#tmp1"})
    b.expect_status("A39", "改密成功 → 200", r, 200, 0)

    b.pace("login", PACE)
    cap40 = b.captcha_fields()
    r = b.http("POST", "/api/auth/login",
               json_body={"username": b.USER_NAME, "password": b.USER_PASSWORD, **cap40})
    if mode == "off" or cap40:
        b.expect_status("A40", "改密后旧密码登录 → 40101", r, 401, 40101)
    else:
        b.check("A40", "改密后旧密码登录 → 40101 [ENV-CAPTCHA 降级:验证码前置校验顺序]",
                "HTTP 400 code=40000 请输入图形验证码(先于 40101)",
                "HTTP %s code=%s msg=%s" % (r.status, r.body_code(), r.body_message()),
                ok=r.status == 400 and r.body_code() == 40000)
    b.pace("login", PACE)
    cap41 = b.captcha_fields()
    r = b.http("POST", "/api/auth/login",
               json_body={"username": b.USER_NAME, "password": "Bb015#tmp1", **cap41})
    if mode == "off" or cap41:
        b.expect_status("A41", "改密后新密码登录 → 200", r, 200, 0)
        b.check("A42", "改密后登录 passwordChanged=true", "True",
                repr((r.body_data() or {}).get("user", {}).get("passwordChanged")),
                ok=(r.body_data() or {}).get("user", {}).get("passwordChanged") is True)
    else:
        b.skip("A41", "改密后新密码登录 → 200(读码失败)", "captcha_manual_unread")
        b.skip("A42", "改密后登录 passwordChanged=true(读码失败)", "captcha_manual_unread")

    b.pace("password", PACE)
    r = b.http("PUT", "/api/auth/password", token=b.user_token(),
               json_body={"currentPassword": "Bb015#tmp1", "newPassword": b.USER_PASSWORD})
    b.expect_status("A43", "改密还原(环境无残留) → 200", r, 200, 0)


if __name__ == "__main__":
    run()
    s = b.summary()
    print("\n套件1结果: total=%d pass=%d fail=%d" % (s["total"], s["pass"], s["fail"]))
