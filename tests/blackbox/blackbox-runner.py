# -*- coding: utf-8 -*-
"""译练黑盒功能套件 runner:按序执行各套件并生成报告。

用法(在仓库根目录或任意位置):
  python -I tests/blackbox/blackbox-runner.py
  python -I tests/blackbox/blackbox-runner.py --captcha=off
  python -I tests/blackbox/blackbox-runner.py --suites 1 --captcha=manual
  python -I tests/blackbox/blackbox-runner.py --base http://localhost:8081

验证码模式(默认 auto):auto 探 GET /api/auth/captcha-image 的 enabled 后
分流 manual/off;manual 走人工读图文件握手;off 要求服务端以
--yilian.security.captcha.enabled=false 启动,login/register 不带验证码字段。

产物(tests/blackbox/artifacts/,gitignored):
  blackbox-results.json   原始用例结果(PASS/SKIP/FAIL/期望/实际/复现请求)
  blackbox-report.md      用例报告(含 SKIP 原因)
  blackbox-defects.md     FAIL 缺陷(复现 curl + 期望 vs 实际 + 严重度)

前置:目标实例健康;server/config/application-local.yml 提供本机开发
JWT secret(脚本运行时读取,不落库不入 git)。
"""
import argparse
import importlib.util
import json
import os
import re
import sys
import time
import traceback

HERE = os.path.dirname(os.path.abspath(__file__))
ARTIFACTS = os.path.join(HERE, "artifacts")
LOGS = os.path.join(HERE, "logs")
os.makedirs(ARTIFACTS, exist_ok=True)
os.makedirs(LOGS, exist_ok=True)

SUITES = [
    ("blackbox-01-auth.py", "套件1 鉴权流"),
    ("blackbox-02-practice.py", "套件2 练习流"),
    ("blackbox-03-admin.py", "套件3 管理端"),
    ("blackbox-04-security.py", "套件4 安全面"),
    ("blackbox-05-envelope.py", "套件5 错误信封"),
    ("blackbox-06-new-endpoints.py", "套件6 新端点"),
]

SELECTED = None  # --suites 过滤后的套件序号集合(1 起)
BASE = os.environ.get("YILIAN_BLACKBOX_BASE", "http://localhost:8080").rstrip("/")
SENSITIVE_KEYS = {"password", "currentPassword", "newPassword",
                  "captchaCode", "totpCode", "recoveryCode"}


def load(fname):
    spec = importlib.util.spec_from_file_location(fname[:-3], os.path.join(HERE, fname))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _counts(rows):
    skipped = sum(1 for r in rows if r.get("skipped"))
    passed = sum(1 for r in rows if r["ok"] and not r.get("skipped"))
    return len(rows), passed, skipped, len(rows) - passed - skipped


def dump_aggregated(all_results, all_defects, all_violations, path):
    """聚合各套件的结果落盘(各套件持有独立 lib 实例,必须在 runner 侧汇总)。"""
    total, passed, skipped, failed = _counts(all_results)
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"total": total, "pass": passed, "skip": skipped, "fail": failed,
                   "results": all_results, "defects": all_defects,
                   "envelope_violations": all_violations},
                  f, ensure_ascii=False, indent=1)


def _redact_body(text):
    """缺陷复现串落盘前再做一次凭据脱敏(快照层已脱敏,这里防御历史数据)。"""
    if not text:
        return text
    try:
        def mask(node):
            if isinstance(node, dict):
                return {k: ("***" if k in SENSITIVE_KEYS else mask(v)) for k, v in node.items()}
            if isinstance(node, list):
                return [mask(v) for v in node]
            return node
        return json.dumps(mask(json.loads(text)), ensure_ascii=False)
    except Exception:
        return re.sub(r'("(?:' + "|".join(sorted(SENSITIVE_KEYS)) + r')"\s*:\s*)"[^"]*"',
                      r'\1"***"', text)


def _curl(row):
    """由用例捕获的请求快照生成可复现 curl(token 以占位符表示)。"""
    req = row.get("req") or {}
    if not req:
        return "(无请求快照)"
    parts = ["curl -s -X %s '%s%s'" % (req.get("method"), BASE, req.get("path"))]
    if req.get("token"):
        parts.append("  -H 'Authorization: Bearer $TOKEN'")
    if req.get("body"):
        parts.append("  -H 'Content-Type: %s'" % (req.get("content_type") or "application/json"))
        parts.append("  -d '%s'" % _redact_body(req.get("body") or "").replace("'", "'\\''"))
    parts.append("  # 先 GET /api/auth/csrf 取 XSRF-TOKEN,再带 -H 'X-XSRF-TOKEN: ...' -H 'Cookie: XSRF-TOKEN=...'")
    return " \\\n".join(parts)


def _sev(row):
    """按用例语义给缺陷定级:幂等/鉴权/信封一类为主链路,定高;其余中低。"""
    cid = row["id"]
    if cid.startswith(("P24", "P25", "P26", "P27", "P37", "S01", "S02", "S08", "S09", "S10",
                       "N0", "N1", "N2", "N3")):
        return "高"
    if cid.startswith(("A3", "A4", "M8", "E0")) or "40401" in str(row["expect"]):
        return "中"
    return "低"


def write_report(all_results, suite_lines, started, finished, base, captcha):
    total, passed, skipped, failed = _counts(all_results)
    lines = []
    lines.append("# 译练黑盒 API 功能套件报告\n")
    lines.append("| 项 | 内容 |")
    lines.append("|---|---|")
    lines.append("| 执行时间 | %s → %s |" % (started, finished))
    lines.append("| 目标 | %s(local 配置) |" % base)
    lines.append("| 验证码模式 | %s |" % captcha)
    lines.append("| 用例 | %d, PASS %d, SKIP %d, FAIL %d |"
                 % (total, passed, skipped, failed))
    lines.append("| 方式 | 纯黑盒 HTTP(自签 JWT 走 local dev secret;断言形状/状态码/错误码/边界) |")
    lines.append("| 契约 | docs/API.md(§1 全局约定/§4 Account/§6 Practice/§8 Admin) |")
    lines.append("")
    lines.append("## 各套件汇总\n")
    lines.append("| 套件 | 用例 | PASS | SKIP | FAIL |")
    lines.append("|---|---|---|---|---|")
    for name, cnt, p, s, f in suite_lines:
        lines.append("| %s | %d | %d | %d | %d |" % (name, cnt, p, s, f))
    lines.append("")
    lines.append("## 环境与账号\n")
    lines.append("- admin:自签 ADMIN token(sub=1,密钥取自 server/config/application-local.yml 的 local dev secret)")
    lines.append("- smoketest01:自签 USER token(sub=2;密码改动已在本套件内改后还原)")
    lines.append("- 套件6 一次性账号:注册→答题→2FA→导出/删号,结束态软删")
    lines.append("- 验证码口径:auto 探服务端 enabled 分流;off 模式服务端需以 "
                 "`--yilian.security.captcha.enabled=false` 启动,依赖图形码的负例标记 SKIP(原因 captcha_off)")
    lines.append("- 服务启动(读图模式):`cd server && ./mvnw.cmd spring-boot:run "
                 "\"-Dspring-boot.run.profiles=local\" "
                 "\"-Dspring-boot.run.arguments=--spring.config.additional-location=optional:file:./config/\"`")
    lines.append("- 服务启动(免验证码模式):上条命令的 arguments 追加 "
                 "`--yilian.security.captcha.enabled=false`")
    lines.append("- 限流防护:login/register/password 请求 ≥13s 间隔,attempt ≥1.7s,invite 单次")
    lines.append("- 数据副作用:新增测试用户/答题/审计/FSRS 候选行;无硬删,测试账号结束态软删")
    lines.append("")
    lines.append("## 用例明细\n")
    lines.append("| 用例 | 套件 | 名称 | 期望 | 实际 | 结果 |")
    lines.append("|---|---|---|---|---|---|")
    for r in all_results:
        if r.get("skipped"):
            verdict = "SKIP(%s)" % (r.get("skip_reason") or "skipped")
        else:
            verdict = "PASS" if r["ok"] else "**FAIL**"
        lines.append("| %s | %s | %s | %s | %s | %s |" % (
            r["id"], r["suite"], r["name"].replace("|", "\\|"),
            str(r["expect"]).replace("|", "\\|")[:80],
            str(r["actual"]).replace("|", "\\|")[:100],
            verdict))
    lines.append("")
    lines.append("## 重跑说明\n")
    lines.append("```")
    lines.append("python -I tests/blackbox/blackbox-runner.py --captcha=auto")
    lines.append("# 单套件: python -I tests/blackbox/blackbox-runner.py --suites 1 --captcha=manual")
    lines.append("```")
    lines.append("")
    with open(os.path.join(ARTIFACTS, "blackbox-report.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


def write_defects(defects, violations):
    lines = []
    lines.append("# 译练黑盒套件缺陷登记\n")
    if not defects and not violations:
        lines.append("本次执行无 FAIL 用例。\n")
    else:
        seen = set()
        n = 0
        for d in defects:
            key = (d["id"], str(d["actual"])[:60])
            if key in seen:
                continue
            seen.add(key)
            n += 1
            lines.append("## D-%d %s %s\n" % (n, d["id"], d["name"]))
            lines.append("- 套件:%s | 严重度:%s" % (d["suite"], _sev(d)))
            lines.append("- 期望:%s" % d["expect"])
            lines.append("- 实际:%s" % str(d["actual"]).replace("\n", " ")[:300])
            if d.get("note"):
                lines.append("- 响应样例:`%s`" % str(d["note"]).replace("\n", " ")[:220])
            lines.append("- 复现:\n```bash\n%s\n```\n" % _curl(d))
        if violations:
            lines.append("## 附:错误信封形状违例(非断言失败,自动收集)\n")
            for v in violations[:20]:
                lines.append("- %s @ %s: %s | body: `%s`" % (
                    v["case"], v.get("path"), "; ".join(v["problems"]), v["body"][:140]))
            lines.append("")
    with open(os.path.join(ARTIFACTS, "blackbox-defects.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


def parse_args(argv):
    parser = argparse.ArgumentParser(description="译练黑盒 API 功能套件")
    parser.add_argument("--captcha", choices=("auto", "manual", "off"), default="auto",
                        help="验证码模式:auto 探服务端开关后分流(默认)")
    parser.add_argument("--base",
                        default=os.environ.get("YILIAN_BLACKBOX_BASE", "http://localhost:8080"),
                        help="目标 base URL(默认 http://localhost:8080)")
    parser.add_argument("--suites", default="",
                        help="只跑指定套件序号,逗号分隔(如 1 或 1,6);默认全部")
    return parser.parse_args(argv)


def main(argv=None):
    args = parse_args(argv)
    sys.stdout.reconfigure(encoding="utf-8")
    os.environ["YILIAN_BLACKBOX_BASE"] = args.base
    os.environ["YILIAN_BLACKBOX_CAPTCHA"] = args.captcha

    global SELECTED, BASE
    BASE = args.base.rstrip("/")
    if args.suites.strip():
        SELECTED = {int(x) for x in args.suites.replace("，", ",").split(",") if x.strip()}

    started = time.strftime("%Y-%m-%d %H:%M:%S")
    # 预热:探活并确定验证码模式(与被测套件同源参数)
    probe = load(SUITES[0][0])
    probe.b.set_captcha_mode(args.captcha)
    r = probe.b.http("GET", "/api/auth/csrf")
    print("探活 %s/api/auth/csrf → HTTP %s" % (args.base, r.status))
    if r.status != 200:
        print("目标实例不健康,终止。")
        return 2
    mode = probe.b.captcha_mode()
    print("验证码模式(请求 %s → 生效 %s)" % (args.captcha, mode))

    suite_lines = []
    errors = []
    all_results = []   # 聚合(各套件 lib 实例独立,不能只看最后一个 bb)
    all_defects = []
    all_violations = []
    for idx, (fname, label) in enumerate(SUITES, start=1):
        if SELECTED is not None and idx not in SELECTED:
            continue
        bb = None
        try:
            mod = load(fname)
            bb = mod.b
            bb.set_captcha_mode(args.captcha)
            if label.startswith("套件5"):
                # 套件5 的 E09 汇总依赖同一 lib 实例,把套件1-4 的违例注入
                bb.envelope_violations.extend(all_violations)
            before = len(bb._results)
            mod.run()
            rows = bb._results[before:]
            all_results.extend(rows)
            all_defects.extend(bb._defects)
            all_violations.extend(bb.envelope_violations)
            cnt, p, s, f = _counts(rows)
            suite_lines.append((label, cnt, p, s, f))
            print(">>> %s: %d 用例, PASS %d, SKIP %d, FAIL %d" % (label, cnt, p, s, f))
        except Exception as e:
            errors.append((label, "%s: %s" % (type(e).__name__, e)))
            traceback.print_exc()
            row = {"id": "RUNTIME", "suite": label, "name": "套件执行异常",
                   "expect": "正常执行完", "actual": str(e), "ok": False,
                   "skipped": False, "skip_reason": None,
                   "note": traceback.format_exc()[-400:], "req": None}
            all_defects.append(row)
            if bb is not None:
                bb._defects.append(row)

    finished = time.strftime("%Y-%m-%d %H:%M:%S")
    total, passed, skipped, failed = _counts(all_results)
    dump_aggregated(all_results, all_defects, all_violations,
                    os.path.join(ARTIFACTS, "blackbox-results.json"))
    write_report(all_results, suite_lines, started, finished, args.base, mode)
    write_defects(all_defects, all_violations)

    print("\n===== 总计: %d 用例, PASS %d, SKIP %d, FAIL %d ====="
          % (total, passed, skipped, failed))
    for label, err in errors:
        print("套件异常: %s → %s" % (label, err))
    print("报告: %s" % os.path.join(ARTIFACTS, "blackbox-report.md"))
    print("缺陷: %s" % os.path.join(ARTIFACTS, "blackbox-defects.md"))
    return 0 if failed == 0 and not errors else 1


if __name__ == "__main__":
    sys.exit(main())
