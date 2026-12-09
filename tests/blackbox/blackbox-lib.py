# -*- coding: utf-8 -*-
"""译练黑盒 API 功能套件公共库。

职责(全部标准库实现,无第三方依赖):
- HTTP 客户端:默认直打 http://localhost:8080(可用环境变量
  YILIAN_BLACKBOX_BASE 覆盖为临时实例),非 GET 自动完成
  「GET /api/auth/csrf 取 XSRF-TOKEN cookie → 回填 X-XSRF-TOKEN 头 + Cookie」
  的握手;可显式关闭(csrf=False)用于 CSRF 缺头/错值的安全面断言。
- 自签 JWT:运行时读取 server/config/application-local.yml 的开发密钥
  (密钥本身不落入本仓库任何文件),按 JwtTokenServiceImpl 同形 claims
  (iss/sub/username/role/pwdChanged/jti)签 HS256 token。
- 验证码三模式:auto(探 GET /api/auth/captcha-image 的 enabled 后分流)、
  manual(人工读图文件握手,现行行为)、off(服务端验证码关闭,login/register
  不带 captcha 字段;依赖验证码的负例统一标记 SKIP)。
- 用例注册:check()/expect_*/skip() 记录期望与实际,自动汇总
  PASS/SKIP/FAIL;失败条目进入缺陷列表供 report/defects 生成。
- 节流:login 10/min(IP+账号)、register/password-change 5/min、
  invite 5/10min、attempt 60/min;写请求按场景保持最小间隔,
  避免限流 429 干扰功能断言。

用法:套件脚本按文件路径加载本模块为 b;b.run_suite(fn) 或直接调用。
"""
import base64
import hashlib
import hmac
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from concurrent.futures import ThreadPoolExecutor
from http import cookiejar as _cookiejar  # 模块内 def http 会遮蔽 stdlib http,故用别名

BASE = os.environ.get("YILIAN_BLACKBOX_BASE", "http://localhost:8080").rstrip("/")
HERE = os.path.dirname(os.path.abspath(__file__))
# tests/blackbox → tests → 仓库根;运行产物统一落本目录的 artifacts/ 与 logs/。
PROJECT = os.path.abspath(os.path.join(HERE, "..", ".."))
LOCAL_CONFIG = os.path.join(PROJECT, "server", "config", "application-local.yml")
ARTIFACTS_DIR = os.path.join(HERE, "artifacts")
LOGS_DIR = os.path.join(HERE, "logs")
os.makedirs(ARTIFACTS_DIR, exist_ok=True)
os.makedirs(LOGS_DIR, exist_ok=True)

# 已知测试账号:自签 token 的身份来源。
ADMIN_ID = "1"
ADMIN_NAME = "admin"
USER_ID = "2"
USER_NAME = "smoketest01"
USER_PASSWORD = "Smoke#2026x"  # 演示数据集里的固定口令;改密用例会先改后还原

_results = []       # 全部用例结果:{id, suite, name, expect, actual, ok, skipped, skip_reason, note}
_defects = []       # 失败用例子集,生成 defects.md 用
_suite = "core"
_last_call = {}     # 场景 -> 上次调用时间戳,pace() 用
LAST_REQ = {}       # 最近一次 http() 的请求快照,check() 捕获为复现信息
envelope_violations = []  # 全部 4xx/5xx 响应的信封形状违例,suite5 汇总断言
_captcha_mode = None      # None=未探测;manual/off=生效模式
SENSITIVE_KEYS = {"password", "currentPassword", "newPassword",
                  "captchaCode", "totpCode", "recoveryCode"}


class Resp:
    """一次 HTTP 响应的完整快照:状态码、响应头(含多值 Set-Cookie)、体。"""

    def __init__(self, status, headers, text):
        self.status = status
        self.headers = headers  # list[(name, value)],保留重复的 Set-Cookie
        self.text = text
        try:
            self.json = json.loads(text)
        except Exception:
            self.json = None

    def header_all(self, name):
        n = name.lower()
        return [v for (k, v) in self.headers if k.lower() == n]

    def header(self, name, default=None):
        vs = self.header_all(name)
        return vs[0] if vs else default

    def body_code(self):
        return self.json.get("code") if isinstance(self.json, dict) else None

    def body_data(self):
        return self.json.get("data") if isinstance(self.json, dict) else None

    def body_message(self):
        return self.json.get("message") if isinstance(self.json, dict) else None

    def brief(self, limit=220):
        s = self.text or ""
        return s if len(s) <= limit else s[:limit] + "..."


def read_jwt_secret():
    """从 application-local.yml 读取 yilian.security.jwt.secret(仅本机开发值)。

    @return: HS256 密钥字符串
    """
    with open(LOCAL_CONFIG, encoding="utf-8") as f:
        for line in f:
            m = re.match(r"\s*secret:\s*(\S+)\s*$", line)
            if m:
                return m.group(1)
    raise RuntimeError("application-local.yml 中未找到 jwt secret")


def _b64url(raw):
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def sign_token(sub, username, role, pwd_changed=True, ttl=900, issuer="yilian"):
    """签发与 JwtTokenServiceImpl 同形的 HS256 access token。

    @param sub 用户 id(字符串化)
    @param username 用户名
    @param role USER / ADMIN
    @param pwd_changed 是否已改初始密码(false 用于 40303 强制改密语义用例)
    @param ttl 有效期秒数
    @return JWT 字符串
    """
    secret = read_jwt_secret()
    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "iss": issuer,
        "sub": str(sub),
        "username": username,
        "role": role,
        "pwdChanged": bool(pwd_changed),
        "iat": now,
        "exp": now + ttl,
        "jti": str(uuid.uuid4()),
    }
    h = _b64url(json.dumps(header, separators=(",", ":")).encode())
    p = _b64url(json.dumps(payload, separators=(",", ":")).encode())
    sig = _b64url(hmac.new(secret.encode(), f"{h}.{p}".encode(), hashlib.sha256).digest())
    return f"{h}.{p}.{sig}"


def admin_token(pwd_changed=True):
    return sign_token(ADMIN_ID, ADMIN_NAME, "ADMIN", pwd_changed)


def user_token(pwd_changed=True):
    return sign_token(USER_ID, USER_NAME, "USER", pwd_changed)


def pace(scene, min_interval):
    """同场景请求节流,保持与限流窗口的安全距离。"""
    last = _last_call.get(scene)
    wait = 0.0 if last is None else min_interval - (time.time() - last)
    if wait > 0:
        time.sleep(wait)
    _last_call[scene] = time.time()


def _cookie_header(extra_cookie):
    """取一次 CSRF 播种:返回 (xsrf_cookie_value, None)。"""
    cj = _cookiejar.CookieJar()
    op = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    req = urllib.request.Request(BASE + "/api/auth/csrf", method="GET")
    op.open(req, timeout=30)
    val = None
    for c in cj:
        if c.name == "XSRF-TOKEN":
            val = urllib.parse.unquote(c.value)
    return val, extra_cookie


def _mask_values(node):
    """递归把请求体里凭据类键的值替换为 ***。"""
    if isinstance(node, dict):
        return {k: ("***" if k in SENSITIVE_KEYS else _mask_values(v)) for k, v in node.items()}
    if isinstance(node, list):
        return [_mask_values(v) for v in node]
    return node


def redact_body(text):
    """对即将落盘/打印的请求体做凭据脱敏。

    结果文件与缺陷复现 curl 会保存请求快照;密码、验证码、恢复码一旦写盘即
    成为二次泄漏源,因此快照层统一替换,而不是只在报告渲染时处理。

    @param text 原始请求体文本
    @return 脱敏后的文本(非 JSON 时按键名正则兜底)
    """
    if not text:
        return text
    try:
        return json.dumps(_mask_values(json.loads(text)), ensure_ascii=False)
    except Exception:
        return re.sub(r'("(?:' + "|".join(sorted(SENSITIVE_KEYS)) + r')"\s*:\s*)"[^"]*"',
                      r'\1"***"', text)


def http(method, path, token=None, json_body=None, raw_body=None,
         content_type=None, csrf=True, extra_cookie=None, headers=None,
         timeout=60, no_csrf_fetch=False):
    """发送一次请求;非 GET 且 csrf=True 时先完成 CSRF 握手。

    @param token Bearer access token(可选)
    @param json_body dict/list,自动 JSON 序列化
    @param raw_body 原始字节体(415/坏 JSON 用例)
    @param content_type 显式 Content-Type(默认 application/json)
    @param csrf False 时不带 X-XSRF-TOKEN 头(CSRF 缺失用例)
    @param extra_cookie 追加的 Cookie 串(如 YILIAN_REFRESH=...)
    @param no_csrf_fetch True 时跳过 CSRF 预取(连 XSRF cookie 都不种)
    @return Resp
    """
    body = None
    if json_body is not None:
        body = json.dumps(json_body).encode("utf-8")
    elif raw_body is not None:
        body = raw_body if isinstance(raw_body, bytes) else raw_body.encode("utf-8")

    cookie_parts = []
    xsrf = None
    if method.upper() != "GET" and csrf:
        if not no_csrf_fetch:
            xsrf, _ = _cookie_header(extra_cookie)
            if xsrf:
                cookie_parts.append("XSRF-TOKEN=" + xsrf)
    if extra_cookie:
        cookie_parts.append(extra_cookie)

    req = urllib.request.Request(BASE + path, data=body, method=method.upper())
    if token:
        req.add_header("Authorization", "Bearer " + token)
    if body is not None or method.upper() in ("POST", "PUT", "PATCH"):
        req.add_header("Content-Type", content_type or "application/json")
    if xsrf and csrf:
        req.add_header("X-XSRF-TOKEN", xsrf)
    if cookie_parts:
        req.add_header("Cookie", "; ".join(cookie_parts))
    for k, v in (headers or {}).items():
        req.add_header(k, v)

    global LAST_REQ
    body_snapshot = redact_body(body.decode("utf-8", "replace")) if body else None
    LAST_REQ = {
        "method": method.upper(),
        "path": path,
        "token": (token[:8] + "...") if token else None,
        "body": (body_snapshot[:500] if body_snapshot else None),
        "content_type": content_type or ("application/json" if body else None),
        "csrf_header_sent": bool(xsrf and csrf),
    }

    try:
        resp = urllib.request.urlopen(req, timeout=timeout)
        return Resp(resp.status, list(resp.headers.items()), resp.read().decode("utf-8", "replace"))
    except urllib.error.HTTPError as e:
        return Resp(e.code, list(e.headers.items()), e.read().decode("utf-8", "replace"))
    except Exception as e:  # 连接失败等,返回可读错误
        return Resp(-1, [], json.dumps({"__client_error__": str(e)}))


def http_concurrent(n, method, path, **kw):
    """并发 n 路同参数请求(幂等双发用例);返回 Resp 列表。"""
    with ThreadPoolExecutor(max_workers=n) as ex:
        return list(ex.map(lambda _: http(method, path, **kw), range(n)))


# ---------------------------------------------------------------- 用例注册

def set_suite(name):
    global _suite
    _suite = name


def section(title):
    print("\n== %s ==" % title)


def check(cid, name, expect, actual, ok=None, note=None):
    """记录一条用例;ok 缺省按 expect==actual 判定。"""
    if ok is None:
        ok = expect == actual
    row = {"id": cid, "suite": _suite, "name": name, "expect": expect,
           "actual": actual, "ok": bool(ok), "skipped": False,
           "skip_reason": None, "note": note,
           "req": dict(LAST_REQ) if LAST_REQ else None}
    _results.append(row)
    if not ok:
        _defects.append(row)
    print(("PASS" if ok else "FAIL") + "  %s %s | expect=%s | actual=%s"
          % (cid, name, str(expect)[:120], str(actual)[:160]))
    return ok


def skip(cid, name, reason="captcha_off"):
    """记录一条显式跳过(环境不适用),不计 PASS 也不计 FAIL。

    典型场景:验证码关闭时,依赖图形码前置校验的负例没有可测对象;
    跳过时必须带原因,保证报告能区分「没测」与「测过」。

    @param cid 用例 id
    @param name 用例名
    @param reason 跳过原因(默认 captcha_off)
    @return True
    """
    row = {"id": cid, "suite": _suite, "name": name, "expect": "SKIP",
           "actual": "skipped(%s)" % reason, "ok": True, "skipped": True,
           "skip_reason": reason, "note": None,
           "req": dict(LAST_REQ) if LAST_REQ else None}
    _results.append(row)
    print("SKIP  %s %s | reason=%s" % (cid, name, reason))
    return True


def _envelope_problems(resp):
    """错误信封形状检查:code 非 0 整数、message 非空中文、data 字段存在。"""
    problems = []
    if resp.status < 400:
        return problems
    if not isinstance(resp.json, dict):
        problems.append("body 不是 JSON 对象")
        return problems
    c = resp.json.get("code")
    if not isinstance(c, int):
        problems.append("code 非整数: %r" % (c,))
    elif c == 0:
        problems.append("错误响应 code=0")
    msg = resp.json.get("message")
    if not (isinstance(msg, str) and msg.strip()):
        problems.append("message 为空")
    elif not re.search(r"[\u4e00-\u9fff]", msg):
        problems.append("message 非中文: %r" % msg)
    if "data" not in resp.json:
        problems.append("缺 data 字段")
    return problems


def expect_status(cid, name, resp, status, code=None):
    """断言 HTTP 状态码,可选断言业务码;错误响应自动校验信封形状。"""
    ok = resp.status == status
    if ok and code is not None:
        ok = resp.body_code() == code
    problems = _envelope_problems(resp)
    if problems and resp.status >= 400:
        envelope_violations.append({"case": cid, "path": LAST_REQ.get("path"),
                                    "status": resp.status, "problems": problems,
                                    "body": resp.brief()})
    if ok and problems:
        # 状态码/业务码对,但信封形状违规:仍记失败,避免静默放过
        ok = False
        return check(cid, name,
                     "HTTP %s%s" % (status, "" if code is None else " code=%s" % code),
                     "HTTP %s code=%s 信封违规: %s" % (resp.status, resp.body_code(), "; ".join(problems)),
                     ok=False, note=resp.brief())
    return check(cid, name,
                 "HTTP %s%s" % (status, "" if code is None else " code=%s" % code),
                 "HTTP %s code=%s msg=%s" % (resp.status, resp.body_code(), resp.body_message()),
                 ok=ok, note=resp.brief())


def expect_success(cid, name, resp):
    """断言 200 + code=0。"""
    return check(cid, name, "HTTP 200 code=0",
                 "HTTP %s code=%s" % (resp.status, resp.body_code()),
                 ok=resp.status == 200 and resp.body_code() == 0, note=resp.brief())


def expect_envelope(cid, name, resp):
    """显式断言错误信封形状(404/405/415 等框架级响应用)。"""
    problems = _envelope_problems(resp)
    return check(cid, name, "信封完整(code!=0/中文 message/data 存在)",
                 "; ".join(problems) or "信封完整", ok=not problems, note=resp.brief())


def summary():
    total = len(_results)
    skipped = sum(1 for r in _results if r.get("skipped"))
    passed = sum(1 for r in _results if r["ok"] and not r.get("skipped"))
    return {"total": total, "pass": passed, "skip": skipped,
            "fail": total - passed - skipped,
            "results": _results, "defects": _defects}


def dump_results(path):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(summary(), f, ensure_ascii=False, indent=1)


# ---------------------------------------------------------------- 数据发现

def find_bank(token, keyword=None):
    """取题库列表第一条(可按关键字),没有返回 None。"""
    q = "?size=50" + (("&keyword=" + urllib.parse.quote(keyword)) if keyword else "")
    r = http("GET", "/api/admin/banks" + q, token=token)
    data = r.body_data() or {}
    items = data.get("items") if isinstance(data, dict) else data
    if isinstance(items, list) and items:
        return items[0]
    return None


def find_sentence(admin_tok, bank_id):
    """取题库内第一条带 chunks 的题目,返回 (sentenceId, sentenceVersionId, chunks, blank)。"""
    r = http("GET", "/api/admin/banks/%s/sentences?size=20" % bank_id, token=admin_tok)
    data = r.body_data() or {}
    items = data.get("items") or []
    for s in items:
        if s.get("chunks"):
            return s
    return items[0] if items else None


def find_next(admin_or_user_tok):
    """用 /api/practice/next 取一道当前可练题。"""
    r = http("GET", "/api/practice/next", token=admin_or_user_tok)
    d = r.body_data()
    if isinstance(d, dict) and d.get("sentence"):
        return d
    return None


def run_suite(name, fn):
    """套件入口:设置套件名并执行;异常不吞,交给 runner 汇总。"""
    set_suite(name)
    print("\n" + "#" * 8 + " %s " % name + "#" * 8)
    fn()


# ---------------------------------------------------------------- 图形码(三模式)

CAPTCHA_DIR = os.path.join(ARTIFACTS_DIR, "recheck-captcha")


def set_captcha_mode(mode):
    """显式指定验证码模式(auto/manual/off);供 runner 参数注入。

    @param mode auto=探服务端 enabled 后分流,manual=人工读图,off=关闭态直连
    """
    global _captcha_mode
    mode = (mode or "auto").lower()
    if mode not in ("auto", "manual", "off"):
        raise ValueError("未知验证码模式: %r" % mode)
    if mode == "auto":
        _captcha_mode = None  # 延迟到首次 captcha_mode() 探测
    else:
        _captcha_mode = mode


def captcha_mode():
    """返回生效的验证码模式:manual(服务端开启,人工读图)或 off(关闭)。

    优先取 set_captcha_mode()/runner 参数;auto 模式探
    GET /api/auth/captcha-image 的 data.enabled 后缓存结论。

    @return "manual" 或 "off"
    """
    global _captcha_mode
    if _captcha_mode is None:
        forced = os.environ.get("YILIAN_BLACKBOX_CAPTCHA", "auto").strip().lower()
        if forced in ("manual", "off"):
            _captcha_mode = forced
        else:
            r = http("GET", "/api/auth/captcha-image")
            data = (r.body_data() or {}) if r.status == 200 else {}
            _captcha_mode = "manual" if data.get("enabled") is True else "off"
    return _captcha_mode


def captcha_fields(timeout=180.0, poll=1.0):
    """生成一个图形码挑战并等待人工读码(manual 模式);off 模式返回 {}。

    流程:GET /api/auth/captcha-image 取 captchaId+imageBase64 → 原图与 4x
    放大灰度图落盘 artifacts/recheck-captcha/pending-<id>*.png → 轮询同目录
    answer-<id>.txt(操作员读图后写入 4 位码)→ 命中即消费并清理落盘文件,
    返回 {"captchaId","captchaCode"};超时返回 {}(调用方按「验证码前置校验
    顺序」口径降级断言,不计 FAIL)。

    @param timeout 等待读码的最长秒数
    @param poll 轮询间隔秒数
    @return dict(captchaId/captchaCode)或 {}
    """
    if captcha_mode() == "off":
        # 关闭态:服务端校验直接放行,请求体不带验证码字段才是契约形态。
        return {}
    os.makedirs(CAPTCHA_DIR, exist_ok=True)
    r = http("GET", "/api/auth/captcha-image")
    d = (r.body_data() or {}) if r.status == 200 else {}
    cid, img = d.get("captchaId"), d.get("imageBase64")
    if not cid or not img:
        return {}
    import base64 as _b64
    from io import BytesIO
    png_path = os.path.join(CAPTCHA_DIR, "pending-%s.png" % cid)
    big_path = os.path.join(CAPTCHA_DIR, "pending-%s-big.png" % cid)
    try:
        raw = _b64.b64decode(img)
    except Exception:
        return {}
    with open(png_path, "wb") as f:
        f.write(raw)
    try:
        from PIL import Image
        im = Image.open(BytesIO(raw)).convert("L").resize((480, 160), Image.LANCZOS)
        im.save(big_path)
    except Exception:
        pass
    ans_path = os.path.join(CAPTCHA_DIR, "answer-%s.txt" % cid)
    deadline = time.time() + timeout
    try:
        while time.time() < deadline:
            if os.path.exists(ans_path):
                with open(ans_path, encoding="utf-8") as f:
                    code = f.read().strip()
                for p in (ans_path, png_path, big_path):
                    try:
                        os.remove(p)
                    except OSError:
                        pass
                return {"captchaId": cid, "captchaCode": code} if code else {}
            time.sleep(poll)
    finally:
        for p in (png_path, big_path):
            try:
                os.remove(p)
            except OSError:
                pass
    return {}
