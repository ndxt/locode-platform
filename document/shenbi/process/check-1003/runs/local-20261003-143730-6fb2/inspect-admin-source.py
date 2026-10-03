"""Report only credential availability/format, never credential values."""
import json
import re
from pathlib import Path
text = Path('C:/develop/MySql.md').read_text(encoding='utf-8-sig')
patterns = {
    'password-command-option': r'--password(?:=|\s+)([^\s]+)',
    'password-short-option': r'(?<![\w])-p([^\s]+)',
    'password-assignment': r'(?:password|rootPassword|MYSQL_PWD)\s*[:=]\s*[\x27\"]?([^\s\x27\"]+)',
}
report = []
for kind, pattern in patterns.items():
    for match in re.finditer(pattern, text, re.I):
        value = match.group(1)
        report.append({'kind':kind,'line':text[:match.start()].count('\n')+1,
            'placeholder': bool(re.search(r'[<>]|your|root.?password|\$|填写|安装|密码',value,re.I)),
            'containsNonAscii': any(ord(c)>127 for c in value)})
print(json.dumps({'matches':report},ensure_ascii=True))
