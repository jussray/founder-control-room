import os
import re
import sys
from urllib.parse import unquote, urlsplit

def validate(value):
    if not value or re.search(r"[\s\x00-\x1f\x7f<>#]", value):
        return False
    try:
        parsed = urlsplit(value)
        if parsed.scheme not in ("postgres", "postgresql") or parsed.port != 5432 or parsed.path != "/postgres" or parsed.fragment:
            return False
        if parsed.netloc.count("@") != 1 or not parsed.hostname:
            return False
        userinfo, host = parsed.netloc.rsplit("@", 1)
        if not re.fullmatch(r"[A-Za-z0-9.-]+:5432", host):
            return False
        user, sep, password = userinfo.partition(":")
        component = r"(?:[A-Za-z0-9._~-]|%[0-9A-Fa-f]{2})+"
        if not (sep and re.fullmatch(component, user) and re.fullmatch(component, password)):
            return False
        return re.fullmatch(
            r"(?:\[(?:YOUR[-_ ]PASSWORD|PASSWORD)\]|<(?:YOUR[-_ ]PASSWORD|PASSWORD)>)",
            unquote(password),
            flags=re.IGNORECASE,
        ) is None
    except ValueError:
        return False

if __name__ == "__main__":
    if not validate(os.environ.get("SUPABASE_DB_URL", "")):
        print("::error title=Invalid Supabase database URL::Use a real session connection URI on port 5432, with percent-encoded credentials and no placeholders.", file=sys.stderr)
        sys.exit(1)
    print("Supabase deployment configuration is structurally valid; connectivity is not yet verified.")
