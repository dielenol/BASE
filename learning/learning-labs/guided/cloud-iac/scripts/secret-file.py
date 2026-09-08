"""Write a secret without echoing it or putting its value in shell history/argv."""
import getpass
import os
import sys
value = getpass.getpass("연습용 secret 값 (입력은 표시하지 않음): ")
if not value:
    raise SystemExit("빈 값은 저장하지 않았습니다.")
fd = os.open(sys.argv[1], os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
with os.fdopen(fd, "w") as stream:
    stream.write(value)
