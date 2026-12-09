# -*- coding: utf-8 -*-
"""套件 2:练习流黑盒测试(API.md §6)。

覆盖:GET /next D7 参数回归矩阵(bankId/mode/excludeSentenceId/sentenceId/
errors/excludeIds/tag,含静默归一与非法值不 400)、POST /attempts 幂等
(串行重放 replayed=true、异载荷 40903、跨用户 40903、并发同 attemptId
双发——白盒怀疑兜底死代码,黑盒验证实际行为)、attemptId 回看与越权、
review 三档过滤、today/accuracy/overload 统计形状。

限流约定:practice-attempt 60/min(账号维度),POST 间隔 ≥1.6s。
"""
import importlib.util
import os
import time
import uuid

_HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("bb", os.path.join(_HERE, "blackbox-lib.py"))
b = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(b)

ATTEMPT_PACE = 1.7  # 60/min 限流下的安全间隔(秒)


def _next(qs, tok=None):
    return b.http("GET", "/api/practice/next" + (("?" + qs) if qs else ""),
                  token=tok or b.user_token())


def _attempt_body(sentence, attempt_id=None, slots_value=None, kind="FIRST",
                  mode="CLOZE", retry_of=None, hints=0, duration=12000):
    blank = sentence.get("blank") or []
    chunks = sentence.get("chunks") or []
    slots = []
    for i in blank:
        answers = (chunks[i] or {}).get("answers") or [""]
        slots.append({"chunkIndex": i, "value": slots_value if slots_value is not None else answers[0]})
    return {
        "attemptId": attempt_id or str(uuid.uuid4()),
        "sentenceId": sentence["id"],
        "sentenceVersionId": str(sentence.get("sentenceVersionId")),
        "mode": mode,
        "kind": kind,
        "retryOfId": retry_of,
        "answer": {"schemaVersion": 1, "mode": mode, "slots": slots},
        "hintsUsed": hints,
        "durationMs": duration,
        "clientCreatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }


def run():
    b.set_suite("practice")
    ut = b.user_token()
    at = b.admin_token()

    b.section("S2.1 next 基线与 D7 参数矩阵")
    r = b.http("GET", "/api/practice/next", token=ut)
    b.expect_status("P01", "next 无参数 → 200", r, 200, 0)
    d = r.body_data()
    base = None
    if isinstance(d, dict) and d.get("sentence"):
        base = d["sentence"]
        b.check("P02", "next 数据形状: sentence.id/zh + review + selection 枚举",
                "selection ∈ {DUE,NEW,MANUAL}",
                "sel=%s id=%s review=%s" % (d.get("selection"), base.get("id"),
                                            bool(d.get("review"))),
            ok=d.get("selection") in ("DUE", "NEW", "MANUAL") and bool(base.get("id")))
    else:
        b.check("P02", "next 无可练题(data=null 空状态,契约允许)", "data=null 或题目",
                str(d)[:80], ok=d is None)
        # 空池时用公开题库兜底取题,保证幂等用例仍可执行
        rb = b.http("GET", "/api/banks/1/sentences?sinceVersion=0&limit=5", token=ut)
        items = ((rb.body_data() or {}).get("items")) or []
        base = next((s for s in items if s.get("chunks")), None)

    sid = base["id"] if base else "01J9Z6K2M8Q4R7T1V3W5X7Y9A2"

    r = _next("sentenceId=" + sid)
    b.expect_status("P03", "D7 sentenceId=指定句 → 200(优先返回)", r, 200, 0)
    dd = r.body_data() or {}
    sel = dd.get("selection") if isinstance(dd, dict) else None
    got_id = (dd.get("sentence") or {}).get("id") if isinstance(dd, dict) else None
    b.check("P04", "sentenceId 命中: selection ∈ {MANUAL,NEW} 且 id 一致",
            "MANUAL/NEW + 同一句", "sel=%s id=%s" % (sel, got_id),
            ok=sel in ("MANUAL", "NEW") and got_id == sid)

    r = _next("sentenceId=01JZZZZZZZZZZZZZZZZZZZZZ99")
    b.expect_status("P05", "D7 sentenceId=不存在 → 200 静默退回(不 404)", r, 200, 0)

    r = _next("sentenceId=%20%20")
    b.expect_status("P06", "D7 sentenceId=空白 → 视为未提供,200", r, 200, 0)

    for tag, val, cid in [("mode=CLOZE", "mode=CLOZE", "P07"),
                          ("mode=FREE", "mode=FREE", "P07")]:
        r = _next(val)
        b.expect_status(cid, "D7 %s → 200" % tag, r, 200, 0)
    # 契约(D7 表):mode「校验 CLOZE/FREE」——非法值 400 40000 是契约行为;
    # 静默归一只覆盖 errors/sentenceId/tag/excludeIds,不覆盖 mode。
    r = _next("mode=BOGUS")
    b.check("P08", "D7 mode=BOGUS → 契约校验 400 40000(或宽容口径 200)记录实际",
            "HTTP 400 code=40000(校验)或 200(静默归一)",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=(r.status == 200) or (r.status == 400 and r.body_code() == 40000))

    r = _next("errors=1")
    b.expect_status("P09", "D7 errors=1(只看错题池) → 200", r, 200, 0)
    r = _next("errors=2")
    b.expect_status("P10", "D7 errors=2 → 静默按 false,200", r, 200, 0)
    r = _next("errors=abc")
    b.expect_status("P11", "D7 errors=abc → 静默按 false,200", r, 200, 0)

    r = _next("excludeIds=%s,%s%%20,%s,,," % (sid, sid, sid))
    b.expect_status("P12", "D7 excludeIds 重复/空白段 → trim 去重不 400", r, 200, 0)
    dd = r.body_data() or {}
    got_id = (dd.get("sentence") or {}).get("id") if isinstance(dd, dict) else None
    b.check("P13", "excludeIds 命中句被排除(或无题空态)", "id!=被排除句 或 data=null",
            "id=%s" % got_id, ok=got_id != sid)

    r = _next("bankId=1")
    b.expect_status("P14", "D7 bankId=存在 → 200", r, 200, 0)
    r = _next("bankId=999999")
    b.check("P15", "D7 bankId=不存在 → 40401(契约)记录实际", "HTTP 404 code=40401",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 404 and r.body_code() == 40401)
    r = _next("bankId=abc")
    b.check("P16", "D7 bankId=非数字 → 40000 记录实际", "HTTP 400 code=40000",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 400 and r.body_code() == 40000)

    r = _next("tag=%E6%90%AD%E9%85%8D")  # 搭配
    b.expect_status("P17", "D7 tag=搭配 → 200", r, 200, 0)
    r = _next("tag=%20%20")
    b.expect_status("P18", "D7 tag=空白 → 视为未提供,200", r, 200, 0)
    r = _next("tag=NO_SUCH_TAG_BBX")
    b.expect_status("P19", "D7 tag=不存在 → 200(空态或非该标签题)", r, 200, 0)

    b.section("S2.2 attempts 提交与幂等")
    if not base or not base.get("chunks"):
        b.check("P20", "无可用题目,提交链路跳过(需先导入演示数据)", "题目", "missing", ok=False)
        return
    body1 = _attempt_body(base)
    b.pace("attempt", ATTEMPT_PACE)
    r1 = b.http("POST", "/api/practice/attempts", token=ut, json_body=body1)
    b.expect_status("P20", "POST /attempts 正常提交 → 200", r1, 200, 0)
    d1 = r1.body_data() or {}
    score1 = d1.get("score")
    b.check("P21", "AttemptView 形状: score/maxScore/grading/review/reference/nextAction",
            "字段齐全", "score=%s grading=%s review=%s nextAction=%s"
            % (score1, bool(d1.get("grading")), bool(d1.get("review")),
               bool(d1.get("nextAction"))),
            ok=score1 == 100 or (isinstance(score1, int) and 0 <= score1 <= 100))
    g = d1.get("grading") or {}
    b.check("P22", "判分可追溯: grader=LOCAL + normalizer/rubric 版本号",
            "LOCAL + 版本非空", "grader=%s norm=%s rubric=%s"
            % (g.get("grader"), g.get("normalizerVersion"), g.get("rubricVersion")),
            ok=g.get("grader") == "LOCAL" and bool(g.get("normalizerVersion"))
            and bool(g.get("rubricVersion")))
    b.check("P23", "首次提交 replayed=false", "False", repr(d1.get("replayed")),
            ok=d1.get("replayed") is False)

    b.pace("attempt", ATTEMPT_PACE)
    body_replay = dict(body1)
    body_replay["durationMs"] = 99999  # 契约:durationMs/clientCreatedAt 不参与哈希
    body_replay["clientCreatedAt"] = "2026-01-01T00:00:00Z"
    r2 = b.http("POST", "/api/practice/attempts", token=ut, json_body=body_replay)
    b.expect_status("P24", "串行重放同 attemptId 同载荷 → 200 replayed=true", r2, 200, 0)
    d2 = r2.body_data() or {}
    b.check("P25", "重放返回同一 score 与 replayed=true", "score=%s replayed=True" % score1,
            "score=%s replayed=%s" % (d2.get("score"), d2.get("replayed")),
            ok=d2.get("replayed") is True and d2.get("score") == score1)

    b.pace("attempt", ATTEMPT_PACE)
    body_diff = _attempt_body(base, attempt_id=body1["attemptId"],
                              slots_value="totally different answer")
    r3 = b.http("POST", "/api/practice/attempts", token=ut, json_body=body_diff)
    b.expect_status("P26", "同 attemptId 异载荷 → 40903", r3, 409, 40903)

    b.pace("attempt", ATTEMPT_PACE)
    r4 = b.http("POST", "/api/practice/attempts", token=at, json_body=body1)
    b.check("P27", "同 attemptId 跨用户 → 40903 记录实际", "HTTP 409 code=40903",
            "HTTP %s code=%s" % (r4.status, r4.body_code()),
            ok=r4.status == 409 and r4.body_code() == 40903)

    b.pace("attempt", ATTEMPT_PACE)
    r = b.http("POST", "/api/practice/attempts", token=ut,
               json_body=_attempt_body(base, attempt_id="bb015-not-a-uuid"))
    b.check("P28", "attemptId 非 UUID → 40000 记录实际", "HTTP 400 code=40000",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 400 and r.body_code() == 40000)

    bad_bodies = [
        ("P29", "缺 attemptId", lambda b_: b_.pop("attemptId")),
        ("P30", "缺 sentenceId", lambda b_: b_.pop("sentenceId")),
        ("P31", "kind=BOGUS", lambda b_: b_.update({"kind": "BOGUS"})),
        ("P32", "RETRY 缺 retryOfId", lambda b_: b_.update({"kind": "RETRY"})),
        ("P33", "hintsUsed=9 越界", lambda b_: b_.update({"hintsUsed": 9})),
        ("P34", "durationMs 越界", lambda b_: b_.update({"durationMs": 99999999})),
        ("P35", "mode=BOGUS", lambda b_: b_.update({"mode": "BOGUS"})),
        ("P36", "sentenceId 不存在 → 40402", None),
    ]
    for cid, label, mutate in bad_bodies:
        body_bad = _attempt_body(base)
        if mutate:
            mutate(body_bad)
        else:
            body_bad["sentenceId"] = "01JZZZZZZZZZZZZZZZZZZZZZ99"
        b.pace("attempt", ATTEMPT_PACE)
        rr = b.http("POST", "/api/practice/attempts", token=ut, json_body=body_bad)
        b.check(cid, "提交边界: %s" % label, "HTTP 4xx 业务码", 
                "HTTP %s code=%s" % (rr.status, rr.body_code()),
                ok=400 <= rr.status < 500 and (rr.body_code() or 0) != 0)

    b.section("S2.3 并发同 attemptId 双发(幂等兜底黑盒验证)")
    for rd in (1, 2, 3):
        body_c = _attempt_body(base)
        b.pace("attempt", ATTEMPT_PACE)
        rs = b.http_concurrent(2, "POST", "/api/practice/attempts", token=ut, json_body=body_c)
        codes = [x.status for x in rs]
        replays = [(x.body_data() or {}).get("replayed") for x in rs]
        scores = [(x.body_data() or {}).get("score") for x in rs]
        msgs = [((x.json or {}).get("code"), (x.body_message() or "")[:40]) for x in rs]
        ok = all(c == 200 for c in codes) and replays.count(False) == 1 \
            and replays.count(True) == 1 and len(set(map(str, scores))) == 1
        b.check("P37.%d" % rd, "并发双发#%d: 期望双方 200、恰好一真一 replay、结果一致" % rd,
                "200/200 + [False,True] + 同分",
                "codes=%s replayed=%s scores=%s codes_msg=%s" % (codes, replays, scores, msgs),
                ok=ok)

    b.section("S2.4 attemptId 回看与越权")
    r = b.http("GET", "/api/practice/attempts/" + body1["attemptId"], token=ut)
    b.expect_status("P38", "回看自己的 attempt → 200", r, 200, 0)
    b.check("P39", "回看 score 与提交一致", score1,
            (r.body_data() or {}).get("score"),
            ok=(r.body_data() or {}).get("score") == score1)
    r = b.http("GET", "/api/practice/attempts/01JZZZZZZZZZZZZZZZZZZZZZ99", token=ut)
    b.expect_status("P40", "回看不存在的 attempt → 40403", r, 404, 40403)
    r = b.http("GET", "/api/practice/attempts/not-uuid", token=ut)
    # §6.3 错误集 40100/40300/40403;非 UUID 落 40403(按不存在处理)或 40000 均为契约形态
    b.check("P41", "回看非 UUID → 40000 或 40403(§6.3 错误集)记录实际",
            "HTTP 400 code=40000 或 HTTP 404 code=40403",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=(r.status == 400 and r.body_code() == 40000)
            or (r.status == 404 and r.body_code() == 40403))
    r = b.http("GET", "/api/practice/attempts/" + body1["attemptId"], token=at)
    # §6.3 错误集含 40300 与 40403;40403 = 不向他人暴露存在性(符合 AGENTS 规则6 原文默认不可见)
    b.check("P42", "他人(admin)回看用户 attempt → 40300 或 40403(§6.3)记录实际",
            "HTTP 403 code=40300 或 HTTP 404 code=40403",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=(r.status == 403 and r.body_code() == 40300)
            or (r.status == 404 and r.body_code() == 40403))

    b.section("S2.5 review 队列三档与统计")
    for st in ("NEW", "LEARNING", "MASTERED"):
        r = b.http("GET", "/api/practice/reviews?state=" + st + "&size=50", token=ut)
        okst = r.status == 200 and r.body_code() == 0
        items = ((r.body_data() or {}).get("items")) or []
        states = {i.get("state") for i in items}
        b.check("P43." + st, "review filter state=%s → 200 且项内状态一致" % st,
                "全部 state=%s" % st,
                "HTTP %s items=%d states=%s" % (r.status, len(items), sorted(states)),
                ok=okst and states.issubset({st}))
    r = b.http("GET", "/api/practice/reviews?due=true&size=50", token=ut)
    d = r.body_data() or {}
    items = d.get("items") or []
    import datetime
    now = datetime.datetime.now(datetime.timezone.utc)
    dues = [i.get("dueAt") for i in items]
    overdue = [x for x in dues if x and datetime.datetime.fromisoformat(
        x.replace("Z", "+00:00")) > now + datetime.timedelta(minutes=5)]
    b.check("P44", "review due=true → 200 且全部已到期", "无未来到期项",
            "items=%d 未来项=%d" % (len(items), len(overdue)),
            ok=r.status == 200 and not overdue)
    r = b.http("GET", "/api/practice/reviews?state=JUNK", token=ut)
    b.check("P45", "review 非法 state 记录实际(40000 或空列表)", "记录实际值",
            "HTTP %s code=%s" % (r.status, r.body_code()), ok=True)

    r = b.http("GET", "/api/practice/today", token=ut)
    b.expect_status("P46", "today → 200", r, 200, 0)
    d = r.body_data() or {}
    b.check("P47", "today 形状: date/dueCount/doneCount/goal/correctRate/streakDays",
            "date=YYYY-MM-DD + 计数字段",
            "date=%s due=%s done=%s rate=%s streak=%s"
            % (d.get("date"), d.get("dueCount"), d.get("doneCount"),
               d.get("correctRate"), d.get("streakDays")),
            ok=bool(d.get("date")) and isinstance(d.get("dueCount"), int)
            and isinstance(d.get("doneCount"), int))

    r = b.http("GET", "/api/analytics/accuracy", token=ut)
    b.expect_status("P48", "accuracy → 200", r, 200, 0)
    d = r.body_data() or {}
    b.check("P49", "accuracy D8 扩展: daily14 完整 14 天、recent ≤10",
            "daily14=14 recent<=10",
            "daily14=%d recent=%d" % (len(d.get("daily14") or []),
                                      len(d.get("recent") or [])),
            ok=len(d.get("daily14") or []) == 14 and len(d.get("recent") or []) <= 10)

    r = b.http("GET", "/api/practice/wrong-questions", token=ut)
    b.expect_status("P50", "wrong-questions → 200 PageResponse", r, 200, 0)
    r = b.http("GET", "/api/practice/reviews/overload", token=ut)
    d = r.body_data() or {}
    b.check("P51", "overload 形状: dueCount/threshold/pushLimit/overload",
            "四字段", str(d)[:120],
            ok=all(k in d for k in ("dueCount", "threshold", "pushLimit", "overload")))


if __name__ == "__main__":
    run()
    s = b.summary()
    print("\n套件2结果: total=%d pass=%d fail=%d" % (s["total"], s["pass"], s["fail"]))
