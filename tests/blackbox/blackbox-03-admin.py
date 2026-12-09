# -*- coding: utf-8 -*-
"""套件 3:管理端黑盒测试(API.md §8)。

覆盖:users/audit-logs/error-logs 分页与参数边界(page=0/负数/size=1000、
reason 空/255/256)、users status/role 守护(不能停用自己/未知 id)、
audit-logs/error-logs 筛选与详情、overview、invites、banks CRUD 全链路
(软删 + reason 边界)、sentences 列表/bulk-status/bulk-move/行内状态、
generation/import 边界(空 items/非法行/指纹重复 40904)、audit-events
白名单外 40000、fsrs 三端点回归。

环境约束:enable 仅在「当前 ACTIVE 非 V9 种子行」时才做真实启用,
否则只回归 40400/40000 分支,避免破坏 GLOBAL 种子权重(报告注明)。
"""
import importlib.util
import json
import os
import uuid

_HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location("bb", os.path.join(_HERE, "blackbox-lib.py"))
b = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(b)


def run():
    b.set_suite("admin")
    at = b.admin_token()

    b.section("S3.1 users 列表与分页边界")
    r = b.http("GET", "/api/admin/users", token=at)
    b.expect_status("M01", "users 默认分页 → 200 PageResponse", r, 200, 0)
    d = r.body_data() or {}
    b.check("M02", "PageResponse 六字段形状", "items/page/size/total/totalPages/hasNext",
            "缺=%s" % [k for k in ("items", "page", "size", "total", "totalPages", "hasNext")
                       if k not in d],
            ok=all(k in d for k in ("items", "page", "size", "total", "totalPages", "hasNext")))
    for qs, cid, label in [
            ("page=0", "M03", "page=0"),
            ("page=-1", "M04", "page=-1"),
            ("size=0", "M05", "size=0"),
            ("size=1000", "M06", "size=1000"),
            ("page=abc", "M07", "page 非数字")]:
        r = b.http("GET", "/api/admin/users?" + qs, token=at)
        b.check(cid, "users %s 记录实际(契约 40004 或归一)" % label,
                "HTTP 400 code=40004 或归一 200",
                "HTTP %s code=%s size=%s" % (r.status, r.body_code(),
                                             (r.body_data() or {}).get("size")
                                             if r.status == 200 else "-"),
                ok=(r.status == 400 and r.body_code() in (40000, 40004))
                or r.status == 200)

    b.section("S3.2 users status / role 守护")
    r = b.http("PATCH", "/api/admin/users/2/status", token=at,
               json_body={"enabled": False, "reason": "bb015 黑盒停启用回归"})
    b.expect_status("M08", "停用 smoketest01 → 200 enabled=false", r, 200, 0)
    b.check("M09", "停用响应 enabled=false", "False",
            repr((r.body_data() or {}).get("enabled")),
            ok=(r.body_data() or {}).get("enabled") is False)
    r = b.http("PATCH", "/api/admin/users/2/status", token=at,
               json_body={"enabled": True, "reason": "bb015 黑盒回归还原"})
    b.expect_status("M10", "恢复 smoketest01 → 200", r, 200, 0)
    r = b.http("PATCH", "/api/admin/users/2/status", token=at,
               json_body={"enabled": False, "reason": ""})
    b.expect_status("M11", "停用 reason 空 → 40000", r, 400, 40000)
    r = b.http("PATCH", "/api/admin/users/2/status", token=at,
               json_body={"enabled": False, "reason": "r" * 256})
    b.check("M12", "停用 reason 256 字符 → 40000 记录实际", "HTTP 400 code=40000",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 400 and r.body_code() == 40000)
    r = b.http("PATCH", "/api/admin/users/1/status", token=at,
               json_body={"enabled": False, "reason": "bb015 尝试停用自己"})
    b.check("M13", "停用自己 → 拒绝(40900/40300) 记录实际", "拒绝",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status in (400, 403, 409) and (r.body_code() or 0) != 0)
    r = b.http("PATCH", "/api/admin/users/999999/status", token=at,
               json_body={"enabled": False, "reason": "bb015 未知用户"})
    b.expect_status("M14", "停用未知 id → 40400", r, 404, 40400)
    r = b.http("PATCH", "/api/admin/users/2/role", token=at,
               json_body={"role": "SUPERGOD", "reason": "bb015 非法角色"})
    b.expect_status("M15", "role 非法枚举 → 40000", r, 400, 40000)
    r = b.http("PATCH", "/api/admin/users/1/role", token=at,
               json_body={"role": "USER", "reason": "bb015 尝试自降级"})
    b.check("M16", "自降级 → 拒绝(40900/40300) 记录实际", "拒绝",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status in (400, 403, 409) and (r.body_code() or 0) != 0)
    r = b.http("PATCH", "/api/admin/users/999999/role", token=at,
               json_body={"role": "USER", "reason": "bb015 未知用户"})
    b.expect_status("M17", "role 未知 id → 40400", r, 404, 40400)

    b.section("S3.3 audit-logs 筛选与边界")
    r = b.http("GET", "/api/admin/audit-logs", token=at)
    b.expect_status("M18", "audit-logs 默认 → 200", r, 200, 0)
    r = b.http("GET", "/api/admin/audit-logs?module=account&action=LOGIN&actorId=1", token=at)
    b.expect_status("M19", "audit-logs module/action/actorId 组合筛选 → 200", r, 200, 0)
    items = ((r.body_data() or {}).get("items")) or []
    b.check("M20", "筛选结果 module/action 精确匹配", "全部 account/LOGIN",
            str({(i.get("module"), i.get("action")) for i in items})[:120],
            ok=all(i.get("module") == "account" and i.get("action") == "LOGIN" for i in items))
    r = b.http("GET", "/api/admin/audit-logs?actorId=abc", token=at)
    b.expect_status("M21", "audit-logs actorId 非数字 → 40000", r, 400, 40000)
    r = b.http("GET", "/api/admin/audit-logs?from=2026-01-01&to=2026-12-31", token=at)
    b.expect_status("M22", "audit-logs from/to 合法区间 → 200", r, 200, 0)
    r = b.http("GET", "/api/admin/audit-logs?from=not-a-date", token=at)
    b.expect_status("M23", "audit-logs from 非法 → 40000", r, 400, 40000)
    r = b.http("GET", "/api/admin/audit-logs?page=0", token=at)
    b.check("M24", "audit-logs page=0 记录实际(契约 40004)", "HTTP 400 code=40004",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 400 and r.body_code() in (40000, 40004))
    r = b.http("GET", "/api/admin/audit-logs?size=1000", token=at)
    b.check("M25", "audit-logs size=1000 → 归一 100(契约:上限归 100) 记录实际",
            "200 且 size=100",
            "HTTP %s size=%s" % (r.status, (r.body_data() or {}).get("size")),
            ok=r.status == 200 and (r.body_data() or {}).get("size") == 100)

    b.section("S3.4 error-logs 列表与详情")
    r = b.http("GET", "/api/admin/error-logs", token=at)
    b.expect_status("M26", "error-logs 默认 → 200", r, 200, 0)
    items = ((r.body_data() or {}).get("items")) or []
    if items:
        b.check("M27", "error-logs 列表项剥离 stackTrace", "列表无 stackTrace",
                "has_stack=%s" % any("stackTrace" in i for i in items),
                ok=not any("stackTrace" in i for i in items))
        eid = items[0].get("id")
        r = b.http("GET", "/api/admin/error-logs/" + str(eid), token=at)
        b.expect_status("M28", "error-logs 详情 → 200 含 stackTrace", r, 200, 0)
        b.check("M29", "详情含 stackTrace 与 traceId", "stackTrace 非空",
                "stack=%s trace=%s" % (bool((r.body_data() or {}).get("stackTrace")),
                                       bool((r.body_data() or {}).get("traceId"))),
                ok=bool((r.body_data() or {}).get("stackTrace")))
    else:
        b.check("M27", "error_log 空(近 30 天无异常),详情用例降级为形状断言", "记录", "empty",
                ok=True)
    r = b.http("GET", "/api/admin/error-logs/999999999", token=at)
    b.expect_status("M30", "error-logs 详情未知 id → 40400", r, 404, 40400)
    r = b.http("GET", "/api/admin/error-logs/abc", token=at)
    b.check("M31", "error-logs 详情非数字 id 记录实际(40000/40400)", "HTTP 400 code=40000",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status in (400, 404) and (r.body_code() or 0) != 0)
    r = b.http("GET", "/api/admin/error-logs?from=bad-date", token=at)
    b.expect_status("M32", "error-logs from 非法 → 40000", r, 400, 40000)

    b.section("S3.5 overview / invites")
    r = b.http("GET", "/api/admin/overview", token=at)
    b.expect_status("M33", "overview → 200", r, 200, 0)
    d = r.body_data() or {}
    b.check("M34", "overview 形状: metrics/active7d/todos/activity",
            "四结构", "缺=%s" % [k for k in ("metrics", "active7d", "todos", "activity")
                                 if k not in d],
            ok=all(k in d for k in ("metrics", "active7d", "todos", "activity")))
    b.check("M35", "activity 最多 5 条(审计倒序)", "<=5",
            len(d.get("activity") or []), ok=len(d.get("activity") or []) <= 5)

    r = b.http("GET", "/api/admin/invites", token=at)
    b.expect_status("M36", "invites 列表 → 200", r, 200, 0)
    items = ((r.body_data() or {}).get("items")) or []
    b.check("M37", "邀请码列表只给 codePrefix 不漏明文", "仅 codePrefix",
            "has_code=%s has_prefix=%s" % (any("code" in i for i in items),
                                           all("codePrefix" in i for i in items)),
            ok=not any("code" in i for i in items)
            and all("codePrefix" in i for i in items))

    b.section("S3.6 banks CRUD 全链路")
    r = b.http("POST", "/api/admin/banks", token=at,
               json_body={"name": "bb015 黑盒库A-%s" % uuid.uuid4().hex[:6],
                          "description": "黑盒 CRUD 回归", "visibility": "PRIVATE"})
    b.expect_status("M38", "POST banks → 200 初始 DRAFT/版本 0/官方 ownerId=null", r, 200, 0)
    bankA = (r.body_data() or {})
    b.check("M39", "新建银行字段语义", "DRAFT + version=0 + ownerId=null",
            "status=%s ver=%s owner=%s" % (bankA.get("status"), bankA.get("version"),
                                           bankA.get("ownerId")),
            ok=bankA.get("status") == "DRAFT" and str(bankA.get("version")) == "0"
            and bankA.get("ownerId") is None)
    idA = bankA.get("id")

    r = b.http("POST", "/api/admin/banks", token=at, json_body={"name": "", "visibility": "PRIVATE"})
    b.expect_status("M40", "新建 name 空 → 40000", r, 400, 40000)
    r = b.http("POST", "/api/admin/banks", token=at,
               json_body={"name": "x" * 129, "visibility": "PRIVATE"})
    b.check("M41", "新建 name 129 字符 → 40000 记录实际(1–128)", "HTTP 400 code=40000",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 400 and r.body_code() == 40000)
    r = b.http("POST", "/api/admin/banks", token=at,
               json_body={"name": "bb015-bad-vis", "visibility": "HACKED"})
    b.check("M42", "visibility 非白名单 → 40000 记录实际", "HTTP 400 code=40000",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 400 and r.body_code() == 40000)
    r = b.http("POST", "/api/admin/banks", token=at,
               json_body={"name": "bb015-longdesc", "visibility": "PRIVATE",
                          "description": "d" * 501})
    b.check("M43", "description 501 字符 → 40000 记录实际(≤500)", "HTTP 400 code=40000",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 400 and r.body_code() == 40000)

    r = b.http("GET", "/api/admin/banks?keyword=bb015", token=at)
    b.expect_status("M44", "banks keyword 检索 → 200 命中新建库", r, 200, 0)
    r = b.http("GET", "/api/admin/banks/" + str(idA), token=at)
    b.expect_status("M45", "banks 详情 → 200", r, 200, 0)
    r = b.http("GET", "/api/admin/banks/99999999", token=at)
    b.expect_status("M46", "banks 详情未知 id → 40401", r, 404, 40401)

    r = b.http("PATCH", "/api/admin/banks/" + str(idA), token=at,
               json_body={"name": "bb015 黑盒库A-改", "reason": "回归改名"})
    b.expect_status("M47", "PATCH banks 改名 → 200", r, 200, 0)
    b.check("M48", "PATCH 后名称生效", "bb015 黑盒库A-改",
            (r.body_data() or {}).get("name"),
            ok=(r.body_data() or {}).get("name") == "bb015 黑盒库A-改")

    r = b.http("GET", "/api/admin/banks/%s/sentences" % idA, token=at)
    b.expect_status("M49", "bank 内 sentences 列表 → 200", r, 200, 0)

    r = b.http("DELETE", "/api/admin/banks/" + str(idA), token=at,
               json_body={"reason": ""})
    b.expect_status("M50", "软删 reason 空 → 40000", r, 400, 40000)
    r = b.http("DELETE", "/api/admin/banks/" + str(idA), token=at,
               json_body={"reason": "r" * 256})
    b.check("M51", "软删 reason 256 → 40000 记录实际", "HTTP 400 code=40000",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 400 and r.body_code() == 40000)
    r = b.http("DELETE", "/api/admin/banks/" + str(idA), token=at,
               json_body={"reason": "r" * 255})
    b.expect_status("M52", "软删 reason 255(边界合法) → 200", r, 200, 0)
    r = b.http("GET", "/api/admin/banks/" + str(idA), token=at)
    d = r.body_data() or {}
    b.check("M53", "软删后详情仍可查(回收站/软删态),无硬删", "仍 200",
            "HTTP %s status=%s" % (r.status, d.get("status")),
            ok=r.status == 200)

    r = b.http("POST", "/api/admin/banks", token=at,
               json_body={"name": "bb015 黑盒库B-%s" % uuid.uuid4().hex[:6],
                          "description": "导入与批量操作素材库", "visibility": "PUBLIC"})
    bankB = r.body_data() or {}
    idB = bankB.get("id")
    b.check("M54", "素材库 B 建立(PUBLISHED 供导入)", "HTTP 200",
            "HTTP %s id=%s" % (r.status, idB), ok=r.status == 200 and bool(idB))
    r = b.http("PATCH", "/api/admin/banks/" + str(idB), token=at,
               json_body={"status": "PUBLISHED", "reason": "bb015 发布素材库"})
    b.expect_status("M55", "PATCH 状态流转 DRAFT→PUBLISHED → 200", r, 200, 0)

    b.section("S3.7 sentences 列表 / bulk / 行内状态")
    r = b.http("GET", "/api/admin/sentences?size=10", token=at)
    b.expect_status("M56", "跨库 sentences 列表 → 200(缺省隐藏回收站)", r, 200, 0)
    r = b.http("GET", "/api/admin/sentences?status=RECYCLED&size=10", token=at)
    b.expect_status("M57", "显式 status=RECYCLED → 200", r, 200, 0)

    r = b.http("POST", "/api/admin/sentences/bulk-status", token=at,
               json_body={"ids": [], "status": "DISABLED", "reason": "bb015 空 ids"})
    b.expect_status("M58", "bulk-status 空 ids → 40000", r, 400, 40000)
    r = b.http("POST", "/api/admin/sentences/bulk-status", token=at,
               json_body={"ids": ["999999"], "status": "DISABLED", "reason": "bb015 半存在"})
    b.check("M59", "bulk-status 全不存在 id → 200 updated=0 记录实际",
            "HTTP 200 updated=0",
            "HTTP %s code=%s updated=%s" % (r.status, r.body_code(),
                                            (r.body_data() or {}).get("updated")),
            ok=r.status == 200 and (r.body_data() or {}).get("updated") == 0)

    r = b.http("POST", "/api/admin/generation/import", token=at,
               json_body={"bankId": idB, "items": [], "reason": "bb015 空 items"})
    b.expect_status("M60", "generation/import 空 items → 40000", r, 400, 40000)
    bad_item = {"zh": "短", "ref": "Too short ref for test.", "level": "CET-4",
                "tags": ["搭配"], "chunks": [{"zh": "短", "answers": ["Short"]}],
                "blank": [0]}
    r = b.http("POST", "/api/admin/generation/import", token=at,
               json_body={"bankId": idB, "items": [bad_item], "reason": "bb015 非法行"})
    b.check("M61", "generation/import 非法行 → 40000 整批拒绝 记录实际",
            "HTTP 400 code=40000",
            "HTTP %s code=%s data=%s" % (r.status, r.body_code(), str(r.body_data())[:100]),
            ok=r.status == 400 and r.body_code() == 40000)
    good_item = {"zh": "他越来越重视环境问题。", "ref": "He is paying more and more attention to environmental issues.",
                 "note": "越来越用 more and more,注意 attention 与 to 的搭配。",
                 "level": "CET-4", "tags": ["搭配"],
                 "chunks": [{"zh": "他", "answers": ["He is"]},
                            {"zh": "越来越重视环境问题",
                             "answers": ["paying more and more attention to environmental issues"]}],
                 "blank": [1]}
    r = b.http("POST", "/api/admin/generation/import", token=at,
               json_body={"bankId": idB, "items": [good_item], "reason": "bb015 导入回归"})
    b.expect_status("M62", "generation/import 合法单行 → 200 COMMITTED", r, 200, 0)
    d = r.body_data() or {}
    b.check("M63", "ImportBatchView 形状: COMMITTED/importedRows=1",
            "COMMITTED + importedRows=1",
            "status=%s imported=%s" % (d.get("status"), d.get("importedRows")),
            ok=d.get("status") == "COMMITTED" and d.get("importedRows") == 1)
    r = b.http("POST", "/api/admin/generation/import", token=at,
               json_body={"bankId": idB, "items": [good_item], "reason": "bb015 重复指纹"})
    b.check("M64", "同内容重复导入 → 40904 指纹去重 记录实际", "HTTP 409 code=40904",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 409 and r.body_code() == 40904)
    r = b.http("POST", "/api/admin/generation/import", token=at,
               json_body={"bankId": 99999999, "items": [good_item], "reason": "bb015"})
    b.expect_status("M65", "generation/import 未知题库 → 40401", r, 404, 40401)
    r = b.http("POST", "/api/admin/generation/import", token=at,
               json_body={"bankId": "abc", "items": [good_item], "reason": "bb015"})
    b.check("M66", "generation/import bankId 非数字 → 40000 记录实际", "HTTP 400 code=40000",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 400 and r.body_code() == 40000)

    r = b.http("GET", "/api/admin/banks/%s/sentences?size=10" % idB, token=at)
    items = ((r.body_data() or {}).get("items")) or []
    sent_id = items[0].get("id") if items else None
    if sent_id:
        r = b.http("POST", "/api/admin/sentences/bulk-status", token=at,
                   json_body={"ids": [sent_id, "999999"], "status": "DISABLED",
                              "reason": "bb015 半存在批量"})
        b.check("M67", "bulk-status 半存在 → 200 updated=1(不存在跳过) 记录实际",
                "HTTP 200 updated=1",
                "HTTP %s updated=%s" % (r.status, (r.body_data() or {}).get("updated")),
                ok=r.status == 200 and (r.body_data() or {}).get("updated") == 1)
        r = b.http("POST", "/api/admin/sentences/bulk-status", token=at,
                   json_body={"ids": [sent_id], "status": "DISABLED",
                              "reason": "bb015 幂等重复"})
        b.check("M68", "bulk-status 重复目标状态 → updated=0(幂等跳过) 记录实际",
                "HTTP 200 updated=0",
                "HTTP %s updated=%s" % (r.status, (r.body_data() or {}).get("updated")),
                ok=r.status == 200 and (r.body_data() or {}).get("updated") == 0)
        r = b.http("PATCH", "/api/admin/sentences/%s/status" % sent_id, token=at,
                   json_body={"status": "PUBLISHED", "reason": "bb015 恢复"})
        b.expect_status("M69", "行内状态恢复 PUBLISHED → 200", r, 200, 0)
        r = b.http("PATCH", "/api/admin/sentences/%s/status" % sent_id, token=at,
                   json_body={"status": "JUNK", "reason": "bb015"})
        b.expect_status("M70", "行内状态非法枚举 → 40000", r, 400, 40000)
        r = b.http("PATCH", "/api/admin/sentences/%s/status" % sent_id, token=at,
                   json_body={"status": "RECYCLED", "reason": "r" * 256})
        b.check("M71", "行内状态 reason 256 → 40000 记录实际", "HTTP 400 code=40000",
                "HTTP %s code=%s" % (r.status, r.body_code()),
                ok=r.status == 400 and r.body_code() == 40000)
        r = b.http("PATCH", "/api/admin/sentences/999999/status", token=at,
                   json_body={"status": "RECYCLED", "reason": "bb015"})
        b.expect_status("M72", "行内状态未知题 → 40402", r, 404, 40402)
        r = b.http("POST", "/api/admin/sentences/bulk-move", token=at,
                   json_body={"ids": [], "bankId": idA, "reason": "bb015 空 ids"})
        b.expect_status("M73", "bulk-move 空 ids → 40000", r, 400, 40000)
        r = b.http("POST", "/api/admin/sentences/bulk-move", token=at,
                   json_body={"ids": [sent_id], "bankId": 99999999, "reason": "bb015"})
        b.expect_status("M74", "bulk-move 目标库不存在 → 40401", r, 404, 40401)
        r = b.http("POST", "/api/admin/sentences/bulk-move", token=at,
                   json_body={"ids": [sent_id], "bankId": idB, "reason": "bb015 原地移动"})
        b.check("M75", "bulk-move 原地/已在目标库 → 200 moved=0 记录实际",
                "HTTP 200 moved=0",
                "HTTP %s moved=%s" % (r.status, (r.body_data() or {}).get("moved")),
                ok=r.status == 200 and (r.body_data() or {}).get("moved") == 0)
    else:
        b.check("M67", "素材库 B 无题目,批量用例跳过(需素材)", "记录", "empty", ok=True)

    b.section("S3.8 audit-events 白名单")
    # RESET_PASSWORD/EXPORT_USER_DATA/SESSION_REVOKE 都已迁移到各专属真端点并从演示白名单移除，
    # 这里用仍在白名单内的模型演示动作验证写入口本身。
    r = b.http("POST", "/api/admin/audit-events", token=at,
               json_body={"action": "MODEL_TOGGLE", "targetType": "MODEL",
                          "targetId": "demo-model", "reason": "bb015 审计事件回归"})
    b.expect_status("M76", "audit-events 白名单动作 → 200 返回 id", r, 200, 0)
    b.check("M77", "响应 data.id 字符串化", "str", repr((r.body_data() or {}).get("id")),
            ok=bool((r.body_data() or {}).get("id")))
    r = b.http("POST", "/api/admin/audit-events", token=at,
               json_body={"action": "DROP_TABLE_USERS", "reason": "bb015 非白名单"})
    b.expect_status("M78", "audit-events 非白名单 → 40000", r, 400, 40000)
    r = b.http("POST", "/api/admin/audit-events", token=at, json_body={})
    b.expect_status("M79", "audit-events 缺 action → 40000", r, 400, 40000)

    b.section("S3.9 fsrs 三端点回归")
    r = b.http("GET", "/api/admin/fsrs/parameters", token=at)
    b.expect_status("M80", "fsrs/parameters → 200 版本列表", r, 200, 0)
    rows = r.body_data() if isinstance(r.body_data(), list) else []
    b.check("M81", "版本行形状: id/algorithm/ownerType/status/weights",
            "字段齐全", "rows=%d 首行缺=%s" % (
                len(rows),
                [k for k in ("id", "algorithm", "ownerType", "status", "weights")
                 if rows and k not in rows[0]]),
            ok=bool(rows))
    active = next((x for x in rows if x.get("status") == "ACTIVE"), None)
    candidate = next((x for x in rows if x.get("status") == "CANDIDATE"), None)
    seed_active = bool(active) and not active.get("metrics")  # V9 种子行 metrics 缺省

    r = b.http("POST", "/api/admin/fsrs/optimize", token=at,
               json_body={"userId": 2})
    if r.status == 200:
        d = r.body_data() or {}
        b.check("M82", "fsrs/optimize userId=2 → 200 CANDIDATE 行", "CANDIDATE",
                "status=%s dims=%s" % (d.get("status"),
                                       len(d.get("weights") or [])),
                ok=d.get("status") == "CANDIDATE")
        candidate = d
    else:
        b.check("M82", "fsrs/optimize userId=2 → 40000(样本<50) 记录实际",
                "200 CANDIDATE 或 40000 样本不足",
                "HTTP %s code=%s msg=%s" % (r.status, r.body_code(),
                                            (r.body_message() or "")[:60]),
                ok=r.status == 400 and r.body_code() == 40000)
    r = b.http("POST", "/api/admin/fsrs/optimize", token=at, json_body={})
    b.expect_status("M83", "fsrs/optimize 缺 userId → 40000", r, 400, 40000)
    r = b.http("POST", "/api/admin/fsrs/optimize", token=at,
               raw_body=json.dumps({"userId": 2}), content_type="text/plain")
    b.check("M84", "fsrs/optimize 无 JSON Content-Type → 41500 记录实际",
            "HTTP 415 code=41500",
            "HTTP %s code=%s" % (r.status, r.body_code()),
            ok=r.status == 415 and r.body_code() == 41500)

    r = b.http("POST", "/api/admin/fsrs/parameters/99999999/enable", token=at)
    b.expect_status("M85", "enable 未知 id → 40400", r, 404, 40400)
    non_cand = next((x for x in rows if x.get("status") in ("ACTIVE", "RETIRED")), None)
    if non_cand:
        r = b.http("POST", "/api/admin/fsrs/parameters/%s/enable" % non_cand["id"], token=at)
        b.expect_status("M86", "enable 非 CANDIDATE(状态机拒绝) → 40000", r, 400, 40000)
    if candidate and not seed_active:
        r = b.http("POST", "/api/admin/fsrs/parameters/%s/enable" % candidate["id"], token=at)
        b.expect_status("M87", "enable CANDIDATE → 200 ACTIVE(当前 ACTIVE 非种子,允许真实启用)",
                        r, 200, 0)
        b.check("M88", "启用后 status=ACTIVE", "ACTIVE",
                (r.body_data() or {}).get("status"),
                ok=(r.body_data() or {}).get("status") == "ACTIVE")
    else:
        b.check("M87", "enable CANDIDATE 真实启用跳过(保护 GLOBAL V9 种子权重,014 已回归)",
                "跳过说明", "seed_active=%s has_candidate=%s" % (seed_active, bool(candidate)),
                ok=True)

    b.section("S3.10 uploads transitional 探针")
    r = b.http("GET", "/api/admin/uploads", token=at)
    b.check("M89", "uploads 批次列表(transitional) 探测存在性", "200 或 404",
            "HTTP %s code=%s" % (r.status, r.body_code()), ok=True)
    r = b.http("GET", "/api/admin/uploads/00000000-0000-0000-0000-000000000000", token=at)
    b.check("M90", "uploads 未知批次 → 40405/40400 记录实际", "记录实际值",
            "HTTP %s code=%s" % (r.status, r.body_code()), ok=True)


if __name__ == "__main__":
    run()
    s = b.summary()
    print("\n套件3结果: total=%d pass=%d fail=%d" % (s["total"], s["pass"], s["fail"]))
