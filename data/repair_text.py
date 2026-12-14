"""Repair Azure help text damaged in the original scrape.

What happened: in data/source/az.json.gz every "<space><letter>" was deleted wherever the letter was one of
d, e, i, q, r, u (lowercase) or R (capital). Those letters never start a word anywhere in the Azure text, while
other clouds have them at normal rates. Examples:

    "Manage Azure subscriptionnformation."  ->  "Manage Azure subscription information."
    "Show this help message andxit."         ->  "Show this help message and exit."
    "Azureole-based access control (AzureBAC)" -> "Azure role-based access control (Azure RBAC)"

Because the deleted letter can only be one of seven, the damage can be undone with a dictionary: for each word the
text does not recognise, try splitting it into a real word followed by fragments that become real words once
" <letter>" is put back, and keep the most likely split. Real words come from the other six clouds' text, which is
undamaged.

Usage:
    fixer = AzureTextFixer.from_sources(Path("data/source"))
    fixer("Show this help message andxit.")   # -> "Show this help message and exit."
"""
from __future__ import annotations

import collections
import gzip
import json
import math
import re
from functools import lru_cache
from pathlib import Path

DELETED = "deiqruR"          # letters that followed the deleted space
WORD = re.compile(r"[A-Za-z]+")
CORPUS_WORD = re.compile(r"(?<![A-Za-z'])[A-Za-z]+(?![A-Za-z']|\\w)")   # skip contractions like isn't
REPAIR_PENALTY = 3.0          # each repair has to be clearly better than leaving the text alone
UNKNOWN_PER_CHAR = 4.5        # unexplained letters are expensive, so a split into real words wins
CONCAT_PENALTY = 4.0
RESOURCED = re.compile(r"\\bresourced\\b")
URL = re.compile(r"https?://\S+")
LEAD_AFTER = set(")]}\"'`,:;.")   # a fragment right after one of these lost its leading space too

# Words the other clouds do not use but that Azure text does (the "R" of RBAC is one of the deleted letters).
EXTRA_WORDS = ["RBAC", "Red", "Entra", "JMESPath", "OpenShift", "Bicep", "Kusto", "dotnet", "jsonc", "yamlc", "tsv", "nodejs", "contoso", "azurecr", "seq"]


def _strings(node, out: list[str]) -> None:
    if isinstance(node, dict):
        for k, v in node.items():
            if isinstance(v, str):
                out.append(v)
            else:
                _strings(v, out)
    elif isinstance(node, list):
        for v in node:
            _strings(v, out)


def _names(node, out: set[str]) -> None:
    """Collect word tokens from command/group/option names (not from help text)."""
    if isinstance(node, dict):
        for k, v in node.items():
            if isinstance(v, str) and k in ("command", "name"):
                out.update(w.lower() for w in WORD.findall(v))
            elif isinstance(v, (dict, list)):
                _names(v, out)
            if isinstance(node, dict) and k not in ("command", "name") and isinstance(k, str) and not isinstance(v, str):
                out.update(w.lower() for w in WORD.findall(k))
    elif isinstance(node, list):
        for v in node:
            _names(v, out)


class AzureTextFixer:
    def __init__(self, words: collections.Counter, protected: set[str] = frozenset(), dictionary: set[str] = frozenset()):
        self.protected = {w.lower() for w in protected}
        self.dictionary = dictionary
        self.exact = words
        self.lower: collections.Counter = collections.Counter()
        for w, n in words.items():
            self.lower[w.lower()] += n
        for w in EXTRA_WORDS:
            self.exact[w] += 5
            self.lower[w.lower()] += 5
        self.total = sum(self.lower.values()) or 1
        self._fix_token = lru_cache(maxsize=200_000)(self._fix_token_uncached)

    @classmethod
    def from_sources(cls, src: Path, skip: str = "az") -> "AzureTextFixer":
        counts: collections.Counter = collections.Counter()
        for path in sorted(src.glob("*.json*")):
            name = path.name.split(".")[0]
            if name == skip or name.endswith("_command_to_controls") or path.suffix == ".jsonz" or "catalog" in name.lower():
                continue
            opener = gzip.open if path.suffix == ".gz" else open
            with opener(path, "rt", encoding="utf-8") as f:
                data = json.load(f)
            strings: list[str] = []
            _strings(data, strings)
            for s in set(strings):
                counts.update(WORD.findall(s))
        # Azure's own command, group and option names are real words here ("aks", "acr", "signalr").
        names: set[str] = set()
        for path in (src / "az.json.gz", src / "az.json"):
            if path.exists():
                opener = gzip.open if path.suffix == ".gz" else open
                with opener(path, "rt", encoding="utf-8") as f:
                    _names(json.load(f), names)
                break
        words_path = src / "english_words.txt.gz"
        dictionary: set[str] = set()
        if words_path.exists():
            with gzip.open(words_path, "rt", encoding="utf-8") as f:
                dictionary = {line.strip() for line in f if line.strip()}
        return cls(counts, names, dictionary)

    # --- scoring -------------------------------------------------------------------------------------------------

    @staticmethod
    def _is_identifier(token: str) -> bool:
        """camelCase names (ContentAwareEncodingExperimental) are not prose. A trailing acronym (AzureBAC) still counts as prose."""
        for m in re.finditer(r"[a-z][A-Z]", token):
            rest = token[m.start() + 1:]
            if not (rest.isupper() and len(rest) >= 2):
                return True
        return False

    def _in_dictionary(self, w: str) -> bool:
        d = self.dictionary
        if w in d:
            return True
        for suf, rep in (("ies", "y"), ("es", ""), ("s", ""), ("ed", ""), ("d", ""), ("ing", ""), ("ing", "e")):
            stem = w[: -len(suf)] + rep
            if w.endswith(suf) and len(w) - len(suf) >= 3 and stem in d:
                if suf == "s" and stem.endswith("s"):
                    continue                    # "accesss" is not the plural of "access"
                return True
        return False

    def _count(self, w: str) -> int:
        """How common a word is: counts from the other clouds, with dictionary words given a small floor."""
        w = w.lower()
        n = self.lower[w]
        if w in self.protected or self._in_dictionary(w):
            return max(n, 2)
        return n

    def _logp(self, count: int) -> float:
        return math.log((count + 0.5) / self.total)

    def _known(self, w: str) -> bool:
        return self._count(w) >= 2

    def _restorations(self, piece: str, lead: bool = False, sentence: bool = False):
        """Words that `piece` becomes when a deleted letter is put back in front of it: (letter, count)."""
        out = []
        for c in DELETED:
            if c == "R":
                if piece.isupper() and len(piece) >= 2:
                    n = self.exact["R" + piece]            # RBAC
                elif piece.islower() and sentence:
                    n = self._count("r" + piece)           # sentence start: "Reference", "Resource"
                else:
                    continue
            else:
                if piece[0].isupper() or sentence:
                    continue                                # a sentence can only start with a capital R here
                n = self._count(c + piece)
            if n >= (3 if lead else 1):
                out.append((c, n))
        return out

    # --- one word ------------------------------------------------------------------------------------------------

    def _fix_token_uncached(self, token: str, after_punct: bool, sentence: bool) -> str:
        if token.lower() in self.WORD_FIXES:
            return self.WORD_FIXES[token.lower()]
        if self._known(token) or len(token) < 2:
            # ",se:" is really ", use:": a short real word glued to punctuation whose restored form is far more common
            if after_punct and len(token) <= 4 and not sentence:
                own = max(self.lower[token.lower()], 1)
                best = max(self._restorations(token, lead=True), key=lambda x: x[1], default=None)
                if best and best[1] >= 50 * own:
                    return f" {best[0]}{token}"
            return token
        if self._is_identifier(token):
            return token
        n = len(token)
        NEG = -1e18
        # best[j] = (score, pieces) for token[:j]; a piece is (text, letter-or-None)
        best: list = [None] * (n + 1)
        best[0] = (0.0, [])
        # Optional leading fragment (its own space was deleted too)
        if after_punct:
            for j in range(1, n + 1):
                for c, cnt in self._restorations(token[:j], lead=True, sentence=sentence):
                    s = self._logp(cnt) - REPAIR_PENALTY
                    if best[j] is None or s > best[j][0]:
                        best[j] = (s, [(token[:j], c)])
        for j in range(1, n + 1):                      # first piece: any text, preferably a known word
            if j == 1 and token[0] not in "aI":
                continue
            p = token[:j]
            cnt = self._count(p)
            if cnt >= 2:
                s = self._logp(cnt)
            else:
                s = self._logp(0) - UNKNOWN_PER_CHAR * j
            if best[j] is None or s > best[j][0]:
                best[j] = (s, [(p, None)])
        for i in range(1, n):
            if best[i] is None:
                continue
            base, pieces = best[i]
            for j in range(i + 1, n + 1):
                p = token[i:j]
                cands = []
                for c, cnt in self._restorations(p, sentence=False):
                    cands.append((base + self._logp(cnt) - REPAIR_PENALTY, c))
                cnt = self._count(p)
                if cnt >= 2 and len(p) >= 3:             # an ordinary second word: "keyvault"
                    cands.append((base + self._logp(cnt) - CONCAT_PENALTY, None))
                for s, c in cands:
                    if best[j] is None or s > best[j][0]:
                        best[j] = (s, pieces + [(p, c)])
        if best[n] is None:
            return token
        pieces = best[n][1]
        if not any(c for _, c in pieces):
            return token
        out = []
        for text, c in pieces:
            out.append(f" {c}{text}" if c else text)
        fixed = "".join(out)
        # a leading fragment keeps the punctuation in front of it, so the space goes between them
        return fixed

    # "resource id" lost its " i" and became the real-looking word "resourced"
    WORD_FIXES = {"resourced": "resource id"}
    PHRASES = {"Azureed Hat": "Azure Red Hat", "Azureed hat": "Azure Red Hat"}

    def __call__(self, text: str) -> str:
        if not text:
            return text
        text = self._call(text)
        for bad, good in self.PHRASES.items():
            if bad in text:
                text = text.replace(bad, good)
        return RESOURCED.sub("resource id", text)

    def _call(self, text: str) -> str:
        parts = []
        last = 0
        urls = [m.span() for m in URL.finditer(text)]
        for m in WORD.finditer(text):
            if any(a <= m.start() < b for a, b in urls):
                continue
            tok = m.group(0)
            prev = text[m.start() - 1] if m.start() else ""
            fixed = self._fix_token(tok, prev in LEAD_AFTER, prev in ".!?")
            if fixed != tok:
                parts.append(text[last:m.start()])
                parts.append(fixed)
                last = m.end()
        parts.append(text[last:])
        return "".join(parts)
