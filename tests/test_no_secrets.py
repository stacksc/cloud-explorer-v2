"""Fail the build if anything that looks like a credential is committed to the source tree."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP_DIRS = {".venv", "node_modules", "dist", ".git", "__pycache__"}
SKIP_SUFFIXES = {".db", ".tmp", ".png", ".jpg", ".svg", ".woff2", ".ico"}
SKIP_FILES = {"package-lock.json", "test_no_secrets.py"}

PATTERNS = {
    "assignment of a literal secret": re.compile(
        r"""(?i)\b(password|passwd|pwd|secret|api[_-]?key|access[_-]?key|client[_-]?secret|auth[_-]?token)\b"""
        r"""\s*[:=]\s*["'][^"'\s]{6,}["']"""
    ),
    "literal password hashed in code": re.compile(r"""password_hash\(\s*["']"""),
    "private key": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    "AWS access key id": re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    "OpenAI/Anthropic key": re.compile(r"\bsk-(ant-)?[A-Za-z0-9_-]{20,}"),
    "Azure SAS signature": re.compile(r"[?&]sig=[A-Za-z0-9%]{20,}"),
    "connection string with password": re.compile(r"(?i)(PWD|Password)=[^;\s]{4,}"),
}


def _files():
    for p in ROOT.rglob("*"):
        if p.is_file() and not (SKIP_DIRS & set(p.relative_to(ROOT).parts)) \
                and p.suffix not in SKIP_SUFFIXES and p.name not in SKIP_FILES:
            yield p


def test_no_hardcoded_credentials():
    hits = []
    for p in _files():
        try:
            text = p.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        for lineno, line in enumerate(text.splitlines(), 1):
            for name, rx in PATTERNS.items():
                if rx.search(line):
                    hits.append(f"{p.relative_to(ROOT)}:{lineno}: {name}")
    assert not hits, "Possible hardcoded credentials (use environment variables):\n" + "\n".join(hits)
