# -*- coding: utf-8 -*-
"""套件 6:049-055 新端点黑盒测试。

覆盖(按风险从高到低):
- 鉴权矩阵:匿名 401、普通用户打管理端 403、me/export 匿名 401。
- 049 查看答题原文:不存在 40403、缺原因 40000、成功 200 且回放原文 + auditId。
- 050 用户练习记录:不存在用户 40400、metrics/heat/items 形状。
- 053 管理员单用户导出:不存在 40400、附件下载头、无凭据字段。
- 054 运维三端点:会话分页摘要、吊销不存在 40400、限流投影形状。
- 032 两步验证:status/setup 错密/activate 错码/启用后登录 40305/challenge
  第二步/recovery 码消费与重放/disable 双确认/非管理员 reset-2fa 403。
- 036 自助导出与删号:附件头、无凭据字段、错密 40101、成功回执、重登
  40101、重复删号 40900。

有状态流程使用一次性账号:管理员邀请码 → 注册 → 答题 → 2FA → 导出/删号;
结束态软删,不留未用账号。TOTP 用标准库按 RFC 6238(HMAC-SHA1/8 位/30s)自算。
"""
import base64
import hashlib
import hmac
import importlib.util
import os
import re
import struct
import time
import urllib.parse
import uuid

_HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("bb", os.path.join(_HERE, "blackbox-lib.py"))
b = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(b)

PACE = 13.0          # login/register 场景最小间隔
ATTEMPT_PACE = 1.7   # attempts 60/min 下的安全间隔
FORBIDDEN_KEYS = {"password", "passwordHash", "password_hash", "totpSecret",
                  "totpSecretCipher", "recoveryCodes", "codeHash", "secret"}


def _totp(secret_b32, step_offset=0):
    """按 RFC 6238 计算 8 位 TOTP(与服务端自研实现同参数)。

    @param secret_b32 Base32 密钥(可含空格/小写)
    @param step_offset 相对当前 30 秒步长的偏移
    @return 8 位数字字符串
    """
    s = re.sub(r"\s+", "", secret_b32 or "").upper()
    pad = "=" * ((8 - len(s) % 8) % 8)
    key = base64.b32decode(s + pad)
    counter = int(time.time()) // 30 + step_offset
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    code = (struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF) % 100000000
    return "%08d" % code


def _wrong_totp(secret_b32):
    """生成一个确定不等于当前有效码的 8 位串。"""
    good = _totp(secret_b32)
    bad = "00000001"
    while bad == good:
        bad = "%08d" % ((int(bad) + 1) % 100000000)
    return bad


def _walk_keys(node):
    """递归收集 JSON 对象里的全部键名(数组展开)。"""
    keys = set()
    if isinstance(node, dict):
        for k, v in node.items():
            keys.add(k)
            keys |= _walk_keys(v)
    elif isinstance(node, list):
        for v in node:
            keys |= _walk_keys(v)
    return keys


def _credential_keys(node):
    return sorted(_walk_keys(node) & FORBIDDEN_KEYS)


def _attempt_body(sentence, attempt_id):
    """由 next 返回的句子组装一次 CLOZE 首次提交。"""
    chunks = sentence.get("chunks") or []
    slots = []
    for i in sentence.get("blank") or []:
        answers = (chunks[i] or {}).get("answers") or [""]
        slots.append({"chunkIndex": i, "value": answers[0]})
    return {
        "attemptId": attempt_id,
        "sentenceId": sentence["id"],
        "sentenceVersionId": str(sentence.get("sentenceVersionId")),
        "mode": "CLOZE",
        "kind": "FIRST",
        "retryOfId": None,
        "answer": {"schemaVersion": 1, "mode": "CLOZE", "slots": slots},
        "hintsUsed": 0,
        "durationMs": 12000,
        "clientCreatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }


def _create_account(at):
    """管理员建邀请码 → 注册一次性账号;失败返回 None(由调用方降级)。"""
    b.pace("invite", 61.0)
    r = b.http("POST", "/api/admin/invites", token=at)
    invite = (r.body_data() or {}).get("code")
    if not (invite and invite.startswith("YL-")):
        b.check("N00a", "一次性账号:管理员生成邀请码", "200 + YL- 前缀",
                "HTTP %s code=%s invite=%r" % (r.status, r.body_code(), invite), ok=False)
        return None
    b.check("N00a", "一次性账号:管理员生成邀请码", "200 + YL- 前缀",
            "HTTP %s invite=%s" % (r.status, invite), ok=True)

    username = "bb056x%s" % uuid.uuid4().hex[:6]
    password = "Bb056#pw2026"
    b.pace("register", PACE)
    cap = b.captcha_fields()
    r = b.http("POST", "/api/auth/register",
               json_body={"email": "%s@test.local" % username, "username": username,
                          "password": password, "inviteCode": invite, **cap})
    d = r.body_data() or {}
    token = d.get("accessToken")
    user = d.get("user") or {}
    ok = r.status == 200 and bool(token) and bool(user.get("id"))
    b.check("N00b", "一次性账号:注册即登录", "HTTP 200 + accessToken + user.id",
            "HTTP %s code=%s user=%s" % (r.status, r.body_code(), user.get("id")), ok=ok)
    if not ok:
        return None
    return {"username": username, "password": password, "token": token,
            "id": str(user.get("id")), "totp_secret": None, "deleted": False}


def _create_attempt(acct):
    """取一道可练题并提交,返回 attemptId 与 sentenceId;失败返回 None。"""
    nxt = b.find_next(acct["token"])
    if not nxt or not nxt.get("sentence") or not nxt["sentence"].get("chunks"):
        b.check("N00c", "一次性账号:取到可练题", "next 返回带 chunks 的句子",
                "next=%s" % str(nxt)[:120], ok=False)
        return None
    sentence = nxt["sentence"]
    attempt_id = str(uuid.uuid4())
    b.pace("attempt", ATTEMPT_PACE)
    r = b.http("POST", "/api/practice/attempts", token=acct["token"],
               json_body=_attempt_body(sentence, attempt_id))
    ok = r.status == 200 and r.body_code() == 0
    b.check("N00c", "一次性账号:提交答题建立 attempt", "HTTP 200 code=0",
            "HTTP %s code=%s" % (r.status, r.body_code()), ok=ok)
    if not ok:
        return None
    return {"attemptId": attempt_id, "sentenceId": sentence["id"]}


def _auth_matrix(at, ut):
    """新端点的匿名 401 / 普通用户 403 鉴权矩阵。"""
    b.section("S6.1 新端点鉴权矩阵")
    raw_path = "/api/admin/attempts/00000000-0000-0000-0000-000000000000/raw"
    user_attempts = "/api/admin/users/2/attempts"
    user_export = "/api/admin/users/2/export"
    ops_sessions = "/api/admin/ops/sessions"
    ops_revoke = "/api/admin/ops/sessions/not-a-session"
    ops_limits = "/api/admin/ops/rate-limits"

    probes = [
        ("N01", "POST", raw_path, {"reason": "鉴权矩阵"}, "raw 查看原文"),
        ("N03", "GET", user_attempts, None, "用户练习记录"),
        ("N05", "GET", user_export, None, "管理员单用户导出"),
        ("N07", "GET", ops_sessions, None, "运维会话列表"),
        ("N09", "DELETE", ops_revoke, {"reason": "鉴权矩阵"}, "运维吊销会话"),
        ("N11", "GET", ops_limits, None, "运维限流投影"),
        ("N14", "GET", "/api/me/export", None, "本人数据导出"),
        ("N13", "GET", "/api/auth/2fa/status", None, "2FA 状态"),
    ]
    for cid, method, path, body, label in probes:
        r = b.http(method, path, json_body=body)
        b.expect_status(cid, "匿名 %s %s → 40100" % (method, label), r, 401, 40100)

    probes_user = [
        ("N02", "POST", raw_path, {"reason": "鉴权矩阵"}, "raw 查看原文"),
        ("N04", "GET", user_attempts, None, "用户练习记录"),
        ("N06", "GET", user_export, None, "管理员单用户导出"),
        ("N08", "GET", ops_sessions, None, "运维会话列表"),
        ("N10", "DELETE", ops_revoke, {"reason": "鉴权矩阵"}, "运维吊销会话"),
        ("N12", "GET", ops_limits, None, "运维限流投影"),
    ]
    for cid, method, path, body, label in probes_user:
        r = b.http(method, path, token=ut, json_body=body)
        b.expect_status(cid, "USER %s %s → 40300" % (method, label), r, 403, 40300)


def _raw_cases(at, ut, attempt):
    b.section("S6.2 049 查看答题原文")
    r = b.http("POST", "/api/admin/attempts/01JZZZZZZZZZZZZZZZZZZZZZ99/raw",
               token=at, json_body={"reason": "黑盒套件原文查看(不存在提交)"})
    b.expect_status("N15", "raw 不存在 attempt → 40403", r, 404, 40403)
    r = b.http("POST", "/api/admin/attempts/%s/raw" % attempt["attemptId"],
               token=at, json_body={})
    b.expect_status("N16", "raw 缺 reason → 40000", r, 400, 40000)
    r = b.http("POST", "/api/admin/attempts/%s/raw" % attempt["attemptId"],
               token=at, json_body={"reason": "黑盒套件原文查看回归"})
    b.expect_status("N17", "raw 成功 → 200 + 审计行", r, 200, 0)
    d = r.body_data() or {}
    answer = d.get("answer") or {}
    b.check("N18", "raw 回放原文与审计 id", "answer.slots 非空 + auditId 非空",
            "slots=%d auditId=%s" % (len(answer.get("slots") or []), bool(d.get("auditId"))),
            ok=bool(answer.get("slots")) and bool(d.get("auditId")))
    b.check("N19", "raw 身份投影: attemptId/userId/sentenceId 对齐",
            "%s/%s/%s" % (attempt["attemptId"], "non-empty", attempt["sentenceId"]),
            "%s/%s/%s" % (d.get("attemptId"), d.get("userId"), d.get("sentenceId")),
            ok=d.get("attemptId") == attempt["attemptId"] and bool(d.get("userId"))
            and d.get("sentenceId") == attempt["sentenceId"])
    b.check("N20", "raw 响应不含凭据字段", "无 password/token 类键",
            str(_credential_keys(d)), ok=not _credential_keys(d))


def _user_attempts_cases(at, acct, attempt=None):
    b.section("S6.3 050 用户练习记录")
    r = b.http("GET", "/api/admin/users/99999999/attempts", token=at)
    b.expect_status("N21", "用户练习记录 不存在用户 → 40400", r, 404, 40400)
    r = b.http("GET", "/api/admin/users/%s/attempts" % acct["id"], token=at)
    b.expect_status("N22", "用户练习记录 → 200", r, 200, 0)
    d = r.body_data() or {}
    metrics = d.get("metrics") or {}
    b.check("N23", "metrics 四字段", "totalAttempts/avgScore/activeDays30/streakDays",
            "keys=%s" % sorted(metrics.keys()),
            ok=all(k in metrics for k in ("totalAttempts", "avgScore",
                                          "activeDays30", "streakDays")))
    b.check("N24", "heat 固定 30 桶", "30",
            "%d" % len(d.get("heat") or []), ok=len(d.get("heat") or []) == 30)
    items = d.get("items") or []
    ids = {i.get("attemptId") for i in items}
    expected_id = (attempt or {}).get("attemptId")
    hit = bool(expected_id) and expected_id in ids
    b.check("N25", "items ≤8 且含刚提交的 attempt", "<=8 + 刚提交 id 在 items 中",
            "items=%d expected=%s hit=%s" % (len(items), expected_id, hit),
            ok=len(items) <= 8 and hit)


def _export_cases(at, acct):
    b.section("S6.4 053 管理员单用户导出")
    r = b.http("GET", "/api/admin/users/99999999/export", token=at)
    b.expect_status("N26", "管理员导出 不存在用户 → 40400", r, 404, 40400)
    r = b.http("GET", "/api/admin/users/%s/export?reason=%s"
               % (acct["id"], urllib.parse.quote("黑盒套件单用户导出回归")), token=at)
    b.expect_status("N27", "管理员导出 → 200 附件", r, 200)
    cd = r.header("Content-Disposition") or ""
    b.check("N28", "Content-Disposition attachment 且文件名含 userId",
            "attachment + yilian-export-user-%s-" % acct["id"], cd,
            ok=cd.lower().startswith("attachment") and ("yilian-export-user-%s-" % acct["id"]) in cd)
    b.check("N29", "导出 JSON 无凭据字段", "无 password/totp/recovery 键",
            str(_credential_keys(r.json)), ok=not _credential_keys(r.json))
    d = r.json or {}
    b.check("N30", "导出整包结构", "schemaVersion + account + 四切片",
            "keys=%s" % sorted(d.keys()) if isinstance(d, dict) else type(d).__name__,
            ok=isinstance(d, dict) and d.get("schemaVersion") == 1
            and isinstance(d.get("account"), dict)
            and all(k in d for k in ("attempts", "attemptGradings", "appeals", "reviewCards")))


def _ops_cases(at):
    b.section("S6.5 054 运维三端点")
    r = b.http("GET", "/api/admin/ops/sessions", token=at)
    b.expect_status("N31", "会话列表 → 200 PageResponse", r, 200, 0)
    d = r.body_data() or {}
    b.check("N32", "会话分页六字段", "items/page/size/total/totalPages/hasNext",
            "缺=%s" % [k for k in ("items", "page", "size", "total",
                                    "totalPages", "hasNext") if k not in d],
            ok=all(k in d for k in ("items", "page", "size", "total",
                                    "totalPages", "hasNext")))
    items = d.get("items") or []
    if items:
        row = items[0]
        digest = row.get("sessionDigest") or ""
        b.check("N33", "sessionDigest 为 8 位摘要 + 省略号(凭据不出接口)",
                "8 字符 + … 且不等于 sessionId",
                "digest=%r sessionId_len=%d" % (digest, len(row.get("sessionId") or "")),
                ok=len(digest) == 9 and digest.endswith("…")
                and row.get("sessionId") != digest)
    else:
        b.skip("N33", "sessionDigest 摘要形状(当前无未过期会话)", "no_session")

    r = b.http("DELETE", "/api/admin/ops/sessions/not-a-session", token=at,
               json_body={"reason": "黑盒套件吊销不存在会话"})
    b.expect_status("N34", "吊销不存在会话 → 40400", r, 404, 40400)

    r = b.http("GET", "/api/admin/ops/rate-limits", token=at)
    b.expect_status("N35", "限流投影 → 200", r, 200, 0)
    d = r.body_data() or {}
    b.check("N36", "限流投影形状: items/degraded/hint", "三字段",
            "keys=%s" % sorted(d.keys()),
            ok=all(k in d for k in ("items", "degraded", "hint")))
    items = d.get("items") or []
    if items:
        row = items[0]
        b.check("N37", "限流条目字段: dimension/scene/target/count/windowSeconds",
                "字段齐全", "keys=%s" % sorted(row.keys()),
                ok=all(k in row for k in ("dimension", "scene", "target",
                                          "count", "windowSeconds")))
    else:
        b.skip("N37", "限流条目字段形状(当前窗口无计数)", "no_rate_limit_key")


def _login_password(acct):
    b.pace("login", PACE)
    cap = b.captcha_fields()
    return b.http("POST", "/api/auth/login",
                  json_body={"username": acct["username"], "password": acct["password"], **cap})


def _totp_cases(at, acct):
    b.section("S6.6 032 两步验证")
    r = b.http("GET", "/api/auth/2fa/status", token=acct["token"])
    b.expect_status("N38", "2FA status → 200", r, 200, 0)
    b.check("N39", "启用前 enabled=false", "False",
            repr((r.body_data() or {}).get("enabled")),
            ok=(r.body_data() or {}).get("enabled") is False)

    r = b.http("POST", "/api/auth/2fa/setup", token=acct["token"],
               json_body={"password": "Wrong#123"})
    b.expect_status("N40", "2FA setup 错密 → 40101", r, 401, 40101)
    r = b.http("POST", "/api/auth/2fa/setup", token=acct["token"],
               json_body={"password": acct["password"]})
    b.expect_status("N41", "2FA setup 正确密码 → 200", r, 200, 0)
    d = r.body_data() or {}
    secret = d.get("secret") or ""
    acct["totp_secret"] = secret or None
    b.check("N42", "setup 返回 Base32 密钥与 otpauth URI",
            "32 字符 + otpauth://totp/ + digits=8",
            "secret_len=%d uri=%r" % (len(secret), str(d.get("otpauthUri"))[:40]),
            ok=len(secret) == 32 and "otpauth://totp/" in (d.get("otpauthUri") or "")
            and "digits=8" in (d.get("otpauthUri") or ""))
    if not secret:
        for cid in ("N43", "N44", "N45", "N46", "N47", "N48", "N49", "N50"):
            b.skip(cid, "2FA 后续流程(未取得密钥)", "setup_failed")
        return

    r = b.http("POST", "/api/auth/2fa/activate", token=acct["token"],
               json_body={"code": _wrong_totp(secret)})
    b.expect_status("N43", "2FA activate 错码 → 40101", r, 401, 40101)
    r = b.http("POST", "/api/auth/2fa/activate", token=acct["token"],
               json_body={"code": _totp(secret)})
    b.expect_status("N44", "2FA activate 正确码 → 200", r, 200, 0)
    codes = (r.body_data() or {}).get("recoveryCodes") or []
    b.check("N45", "activate 下发 10 个 8 位恢复码", "10 × 8 位数字",
            "count=%d len0=%d" % (len(codes), len(codes[0]) if codes else -1),
            ok=len(codes) == 10 and all(re.fullmatch(r"\d{8}", c or "") for c in codes))

    r = b.http("GET", "/api/auth/2fa/status", token=acct["token"])
    d = r.body_data() or {}
    b.check("N46", "启用后 status: enabled + 剩余恢复码 10", "True/10",
            "enabled=%s remaining=%s" % (d.get("enabled"), d.get("remainingRecoveryCodes")),
            ok=d.get("enabled") is True and d.get("remainingRecoveryCodes") == 10)

    r = _login_password(acct)
    b.expect_status("N47", "2FA 账号密码登录 → 40305 + challengeToken", r, 403, 40305)
    challenge = (r.body_data() or {}).get("challengeToken")
    b.check("N48", "challenge expiresIn=300", "300",
            repr((r.body_data() or {}).get("expiresIn")),
            ok=(r.body_data() or {}).get("expiresIn") == 300)
    if not challenge:
        for cid in ("N49", "N50", "N51", "N52"):
            b.skip(cid, "2FA 登录第二步(无 challengeToken)", "challenge_missing")
        codes = codes or []
    else:
        r = b.http("POST", "/api/auth/login/totp",
                   json_body={"challengeToken": challenge, "code": _wrong_totp(secret)})
        b.expect_status("N49", "login/totp 错码 → 40101", r, 401, 40101)
        r = b.http("POST", "/api/auth/login/totp",
                   json_body={"challengeToken": challenge, "code": _totp(secret)})
        b.expect_status("N50", "login/totp 正确码 → 200", r, 200, 0)

    rec = codes[0] if codes else None
    if rec:
        r = _login_password(acct)
        ch2 = (r.body_data() or {}).get("challengeToken")
        r = b.http("POST", "/api/auth/login/totp",
                   json_body={"challengeToken": ch2, "code": rec})
        b.expect_status("N51", "恢复码登录 → 200", r, 200, 0)
        b.check("N52", "恢复码消费后 remainingRecoveryCodes=9", "9",
                repr((r.body_data() or {}).get("remainingRecoveryCodes")),
                ok=(r.body_data() or {}).get("remainingRecoveryCodes") == 9)
        r = _login_password(acct)
        ch3 = (r.body_data() or {}).get("challengeToken")
        r = b.http("POST", "/api/auth/login/totp",
                   json_body={"challengeToken": ch3, "code": rec})
        b.expect_status("N53", "同一恢复码重放 → 40101", r, 401, 40101)
    else:
        for cid in ("N51", "N52", "N53"):
            b.skip(cid, "恢复码流转(无恢复码)", "no_recovery_code")

    # 非管理员打 reset-2fa:USER token 应被 40300 拒绝。
    r = b.http("POST", "/api/admin/users/%s/reset-2fa" % acct["id"],
               token=acct["token"], json_body={"reason": "黑盒套件非管理员越权探针"})
    b.expect_status("N54", "非管理员 reset-2fa → 40300", r, 403, 40300)

    r = b.http("POST", "/api/auth/2fa/disable", token=acct["token"],
               json_body={"password": "Wrong#123", "code": _totp(secret)})
    b.expect_status("N55", "disable 错密 → 40101", r, 401, 40101)
    r = b.http("POST", "/api/auth/2fa/disable", token=acct["token"],
               json_body={"password": acct["password"], "code": _totp(secret)})
    b.expect_status("N56", "disable 双确认 → 200", r, 200, 0)
    b.check("N57", "disable 文案中文", "两步验证已关闭",
            repr(r.body_message()), ok="两步验证已关闭" in (r.body_message() or ""))
    r = b.http("GET", "/api/auth/2fa/status", token=acct["token"])
    b.check("N58", "关闭后 status enabled=false", "False",
            repr((r.body_data() or {}).get("enabled")),
            ok=(r.body_data() or {}).get("enabled") is False)


def _self_service_cases(acct):
    b.section("S6.7 036 自助导出与删号")
    r = b.http("GET", "/api/me/export", token=acct["token"])
    b.expect_status("N59", "本人导出 → 200", r, 200)
    cd = r.header("Content-Disposition") or ""
    b.check("N60", "本人导出 Content-Disposition 附件", "attachment + yilian-export-",
            cd, ok=cd.lower().startswith("attachment")
            and "yilian-export-" in cd)
    b.check("N61", "本人导出无凭据字段", "无 password/totp/recovery 键",
            str(_credential_keys(r.json)), ok=not _credential_keys(r.json))

    r = b.http("POST", "/api/auth/delete-account", token=acct["token"],
               json_body={"password": "Wrong#123"})
    b.expect_status("N62", "删号错密 → 40101", r, 401, 40101)
    r = b.http("POST", "/api/auth/delete-account", token=acct["token"],
               json_body={"password": acct["password"]})
    b.expect_status("N63", "删号成功 → 200", r, 200, 0)
    d = r.body_data() or {}
    b.check("N64", "删号回执 deletedAtUtc/anonymizeAtUtc", "两字段非空",
            "deleted=%s anonymize=%s" % (bool(d.get("deletedAtUtc")),
                                          bool(d.get("anonymizeAtUtc"))),
            ok=bool(d.get("deletedAtUtc")) and bool(d.get("anonymizeAtUtc")))
    acct["deleted"] = bool(d.get("deletedAtUtc"))

    r = _login_password(acct)
    b.expect_status("N65", "删号后登录 → 40101", r, 401, 40101)
    r = b.http("POST", "/api/auth/delete-account", token=acct["token"],
               json_body={"password": acct["password"]})
    b.expect_status("N66", "重复删号 → 40900", r, 409, 40900)


def _best_effort_delete(acct):
    """结束态兜底:仍存活则软删(2FA 未关时带当前动态码)。"""
    if not acct or acct.get("deleted") or not acct.get("token"):
        return
    body = {"password": acct["password"]}
    if acct.get("totp_secret"):
        body["totpCode"] = _totp(acct["totp_secret"])
    r = b.http("POST", "/api/auth/delete-account", token=acct["token"], json_body=body)
    print("清理: 一次性账号软删 → HTTP %s code=%s" % (r.status, r.body_code()))


def run():
    b.set_suite("new-endpoints")
    at = b.admin_token()
    ut = b.user_token()
    acct = None
    try:
        _auth_matrix(at, ut)
        acct = _create_account(at)
        if not acct:
            return
        attempt = _create_attempt(acct)
        if attempt:
            _raw_cases(at, ut, attempt)
        else:
            for cid in ("N15", "N16", "N17", "N18", "N19", "N20"):
                b.skip(cid, "049 原文端点(无可用 attempt)", "no_attempt")
        _user_attempts_cases(at, acct, attempt)
        _export_cases(at, acct)
        _ops_cases(at)
        _totp_cases(at, acct)
        _self_service_cases(acct)
    finally:
        _best_effort_delete(acct)


if __name__ == "__main__":
    run()
    s = b.summary()
    print("\n套件6结果: total=%d pass=%d skip=%d fail=%d"
          % (s["total"], s["pass"], s["skip"], s["fail"]))
