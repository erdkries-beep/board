#!/usr/bin/env python3
"""account/index.html의 CSP sha256 해시가 인라인 스크립트/스타일과 일치하는지 검사한다.

해시가 어긋나면 브라우저가 스크립트 전체를 차단해 로그인이 안 되므로,
account/index.html을 수정할 때마다 실행한다. 불일치 시 exit 1.
"""
import base64
import hashlib
import pathlib
import re
import sys

path = pathlib.Path(__file__).resolve().parent.parent / "account" / "index.html"
text = path.read_text(encoding="utf-8")

csp = re.search(r'Content-Security-Policy" content="([^"]+)"', text)
if not csp:
    print("FAIL: CSP 메타를 찾을 수 없음")
    sys.exit(1)
policy = csp.group(1)

ok = True
for tag, directive in (("script", "script-src"), ("style", "style-src")):
    blocks = re.findall(rf"<{tag}[^>]*>(.*?)</{tag}>", text, re.S)
    declared = re.findall(rf"{directive} 'sha256-([^']+)'", policy)
    actual = [
        base64.b64encode(hashlib.sha256(b.encode("utf-8")).digest()).decode()
        for b in blocks
    ]
    if declared != actual:
        ok = False
        print(f"FAIL: {directive} 해시 불일치")
        print(f"  CSP 선언: {declared}")
        print(f"  실제 계산: {actual}")
    else:
        print(f"OK: {directive} 해시 일치 ({len(actual)}개)")

sys.exit(0 if ok else 1)
