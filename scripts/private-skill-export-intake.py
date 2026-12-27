#!/usr/bin/env python3
"""Owner-local intake of an explicitly downloaded skill ZIP or SKILL.md. No network."""
import argparse
import hashlib
import io
import json
import os
from pathlib import Path
import re
import stat
import unicodedata
import zipfile
import shutil
import subprocess
import tempfile
import time
from decimal import Decimal

MAX_FILES = 512
MAX_FILE = 8 * 1024 * 1024
MAX_TOTAL = 64 * 1024 * 1024
MAX_SIMILARITY_BYTES = 262144
MAX_BRIDGE_INPUT = 64 * 1024 * 1024
MAX_BRIDGE_OUTPUT = 65536
BRIDGE = Path(__file__).resolve().with_name('private-skill-similarity-bridge.mjs')
MAX_SKILLS = 64
MAX_SOURCES = 128
MAX_CANDIDATES = 32
HEX64 = re.compile(r"[a-f0-9]{64}\Z")
HEX40 = re.compile(r"[a-f0-9]{40}\Z")
REPO = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,99}/[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\Z")


def checked_path(value):
    if (not isinstance(value, str) or not 1 <= len(value) <= 512
            or value != unicodedata.normalize("NFC", value)
            or any(c in "\\:%" or unicodedata.category(c) in {"Cc", "Cf"} for c in value)
            or value.startswith("/") or value.endswith("/")):
        raise ValueError("invalid_relative_path")
    parts = value.split("/")
    if len(parts) > 32 or any(not p or p in {".", ".."} or p.strip() != p
                             or p.endswith(".") or len(p) > 255 for p in parts):
        raise ValueError("invalid_relative_path")
    return parts


def read_regular(path, limit):
    # No symlink follow for the final explicitly selected file.
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as f:
        info = os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_size > limit:
            raise ValueError("nonregular_or_oversized_input")
        data = f.read(limit + 1)
        if len(data) > limit:
            raise ValueError("oversized_input")
        return data


def read_under_root(root_fd, parts, limit):
    # Walk only explicit baseline paths, descriptor-relative, refusing symlinks.
    fd = os.dup(root_fd)
    try:
        for part in parts[:-1]:
            child = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=fd)
            os.close(fd)
            fd = child
        file_fd = os.open(parts[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
    finally:
        os.close(fd)
    with os.fdopen(file_fd, "rb") as f:
        info = os.fstat(f.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_size > limit:
            raise ValueError("nonregular_or_oversized_source")
        data = f.read(limit + 1)
        if len(data) > limit:
            raise ValueError("oversized_source")
        return data


def fingerprint(raw):
    return {"sha256": hashlib.sha256(raw).hexdigest(),
            "gitBlob": hashlib.sha1(b"blob " + str(len(raw)).encode("ascii") + b"\0" + raw).hexdigest()}


def intake(path, input_name=None):
    name = input_name if input_name is not None else Path(path).name
    if len(checked_path(name)) != 1:
        raise ValueError("invalid_download_name")
    if name.lower() == "skill.md":
        return [(name, read_regular(path, MAX_FILE))]
    if not name.lower().endswith(".zip"):
        raise ValueError("expected_zip_or_skill_md")
    raw = read_regular(path, MAX_TOTAL)
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        infos = archive.infolist()
        if len(infos) > MAX_FILES:
            raise ValueError("archive_entry_bound")
        seen = set()
        files = []
        total = 0
        for info in infos:
            if info.filename != info.orig_filename or "\0" in info.orig_filename:
                raise ValueError("archive_filename_alias")
            isdir = info.is_dir()
            name = info.filename[:-1] if isdir else info.filename
            checked_path(name)
            key = name.casefold()
            if key in seen:
                raise ValueError("duplicate_archive_path")
            seen.add(key)
            mode = stat.S_IFMT(info.external_attr >> 16)
            if mode not in (0, stat.S_IFREG, stat.S_IFDIR) or (mode == stat.S_IFDIR) != isdir and mode != 0:
                raise ValueError("archive_nonregular_entry")
            if info.flag_bits & 1:
                raise ValueError("archive_encrypted_entry")
            if info.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
                raise ValueError("unsupported_archive_compression")
            if isdir:
                if info.file_size:
                    raise ValueError("nonempty_directory_entry")
                continue
            total += info.file_size
            if info.file_size > MAX_FILE or total > MAX_TOTAL:
                raise ValueError("archive_byte_bound")
            with archive.open(info, "r") as entry:
                content = entry.read(MAX_FILE + 1)
            if len(content) != info.file_size or len(content) > MAX_FILE:
                raise ValueError("archive_size_mismatch")
            files.append((name, content))
        file_names = {name.casefold() for name, _ in files}
        if any("/".join(name.split("/")[:i]) in file_names
               for name in seen for i in range(1, len(name.split("/")))):
            raise ValueError("archive_file_directory_alias")
        if not any(name.split("/")[-1].lower() == "skill.md" for name, _ in files):
            raise ValueError("no_skill_md_in_archive")
        return files


def read_owner_sources(baseline_path, root):
    # The baseline attests acquisition; this tool does not independently prove its commits.
    raw = read_regular(baseline_path, MAX_FILE)
    manifest = json.loads(raw)
    if not isinstance(manifest, dict) or not isinstance(manifest.get("sourceEntries"), list):
        raise ValueError("invalid_owner_baseline")
    entries = manifest["sourceEntries"]
    if len(entries) > MAX_FILES:
        raise ValueError("owner_baseline_entry_bound")
    root_fd = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        result = []
        seen = set()
        total = 0
        for record in entries:
            if not isinstance(record, dict):
                raise ValueError("invalid_source_record")
            path = record.get("path")
            parts = checked_path(path)
            if parts[-1].lower() != "skill.md":
                continue
            repo = record.get("repository")
            commit = record.get("commit")
            fp = record.get("fingerprint")
            if (not isinstance(repo, str) or not REPO.fullmatch(repo)
                    or not isinstance(commit, str) or not HEX40.fullmatch(commit)
                    or record.get("exactCommitVerified") is not True
                    or not isinstance(fp, dict) or not isinstance(fp.get("sha256"), str)
                    or not HEX64.fullmatch(fp["sha256"])
                    or not isinstance(fp.get("gitBlob"), str) or not HEX40.fullmatch(fp["gitBlob"])):
                raise ValueError("unverified_owner_source")
            key = (repo.casefold(), commit, path.casefold())
            if key in seen or len(result) >= MAX_SOURCES:
                raise ValueError("duplicate_or_oversized_owner_inventory")
            seen.add(key)
            content = read_under_root(root_fd, checked_path(repo) + [commit] + parts, min(MAX_FILE, MAX_TOTAL - total))
            total += len(content)
            if fingerprint(content) != {"sha256": fp["sha256"], "gitBlob": fp["gitBlob"]}:
                raise ValueError("owner_source_digest_mismatch")
            result.append((record, content))
        return result, hashlib.sha256(raw).hexdigest()
    finally:
        os.close(root_fd)


def checked_threshold(value):
    if not re.fullmatch(r"(?:0\.[0-9]{1,6}|1(?:\.0{1,6})?)", str(value)):
        raise ValueError("invalid_similarity_threshold")
    value = Decimal(str(value))
    if value < Decimal("0.95") or value > Decimal("1"):
        raise ValueError("invalid_similarity_threshold")
    return value


def similarity_text(raw):
    if len(raw) > MAX_SIMILARITY_BYTES:
        return None
    try:
        value = raw.decode("utf-8", errors="strict")
    except UnicodeError:
        return None
    # Strict TS helper enforces its exact UTF-16/line/token bounds independently.
    if len(value.encode("utf-16-le")) // 2 > 65536:
        return None
    return value


def run_similarity_bridge(originals, candidate, timeout):
    """Fixed local single authority; bytes only via stdin, never argv or logs."""
    binary = shutil.which("node")
    if not binary or timeout <= 0 or not BRIDGE.is_file():
        return None
    try:
        body = json.dumps({"schema": "fcr.private-skill-similarity-bridge.v1",
                           "originals": originals, "candidate": candidate},
                          ensure_ascii=False).encode("utf-8")
        if len(body) > MAX_BRIDGE_INPUT:
            return None
        # Parent-controlled temporary directory (0700); bridge creates a new
        # single private result file, not a stdout log or caller-chosen path.
        with tempfile.TemporaryDirectory(prefix="fcr-private-bridge-") as private_dir:
            result_path = Path(private_dir) / "result.json"
            subprocess.run([binary, str(BRIDGE), "--output", str(result_path)], input=body,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, shell=False,
                           check=True, timeout=min(30, timeout),
                           env={"PATH": os.defpath, "LANG": "C.UTF-8"})
            with result_path.open("rb") as stream:
                output = stream.read(MAX_BRIDGE_OUTPUT + 1)
            if len(output) > MAX_BRIDGE_OUTPUT:
                return None
            decoded = json.loads(output)
        if (not isinstance(decoded, dict) or set(decoded) != {"schema", "results"}
                or decoded["schema"] != "fcr.private-skill-similarity-bridge.v1"
                or not isinstance(decoded["results"], list) or len(decoded["results"]) != len(originals)):
            return None
        status_names = {"candidate_for_human_review", "insufficient_distinctive_overlap",
                        "insufficient_distinctive_content", "invalid_or_unapproved_input"}
        metrics = {"originalContainmentBps", "candidateContainmentBps", "jaccardBps"}
        for item in decoded["results"]:
            if (not isinstance(item, dict) or set(item) != metrics | {"status"}
                    or item["status"] not in status_names
                    or any(type(item[key]) is not int or not 0 <= item[key] <= 10000 for key in metrics)):
                return None
        return decoded["results"]
    except (OSError, subprocess.SubprocessError, ValueError, TypeError):
        return None


def compare(files, sources, threshold="0.95"):
    threshold = checked_threshold(threshold)
    exports = [(path, content) for path, content in files if path.split("/")[-1].lower() == "skill.md"]
    if not exports or len(exports) > MAX_SKILLS or len(sources) > MAX_SOURCES:
        raise ValueError("skill_comparison_bound")
    # Limit total runtime; timed-out, missing, or unsupported nonexact evidence is unknown, never a positive.
    deadline = time.monotonic() + 120
    source_texts = [similarity_text(content) for _, content in sources]
    out = []
    for path, content in exports:
        candidates = []
        nonexact = []
        unknown = 0
        distinctive_rejected = 0
        for index, (record, source) in enumerate(sources):
            fingerprint_pair = fingerprint(source)
            if content == source:
                candidates.append({"repository": record["repository"], "commit": record["commit"],
                                   "sourcePath": record["path"], "sourceFingerprint": fingerprint_pair,
                                   "status": "exact_bytes_observed", "similarity": None})
            else:
                nonexact.append((index, record, fingerprint_pair))
        text = similarity_text(content)
        to_compare = [x for x in nonexact if text is not None and source_texts[x[0]] is not None]
        unknown += len(nonexact) - len(to_compare)
        if to_compare:
            result = run_similarity_bridge([source_texts[x[0]] for x in to_compare], text, deadline - time.monotonic())
            if result is None:
                unknown += len(to_compare)
            else:
                for (_, record, fp), evidence in zip(to_compare, result):
                    if evidence["status"] == "invalid_or_unapproved_input":
                        unknown += 1
                        continue
                    bps = min(evidence[k] for k in ("originalContainmentBps", "candidateContainmentBps", "jaccardBps"))
                    # All three strict ratios must meet the configured threshold; the strict helper already enforces 95%.
                    if evidence["status"] == "candidate_for_human_review" and Decimal(bps) >= threshold * 10000:
                        candidates.append({"repository": record["repository"], "commit": record["commit"],
                                           "sourcePath": record["path"], "sourceFingerprint": fp,
                                           "status": "similarity_review_candidate", "similarity": bps / 10000,
                                           "strictEvidence": evidence})
                    else:
                        distinctive_rejected += 1
        candidates.sort(key=lambda x: (x["status"] != "exact_bytes_observed", -(x["similarity"] or 0),
                                       x["repository"], x["commit"], x["sourcePath"]))
        out.append({"exportPath": path, "candidateCount": len(candidates),
                    "unverifiedNonexactCount": unknown, "rejectedNonexactCount": distinctive_rejected,
                    "status": "ambiguous_candidates" if len(candidates) > MAX_CANDIDATES else "review_candidates" if candidates else "similarity_unverified" if unknown else "no_candidate_observed",
                    "candidates": [] if len(candidates) > MAX_CANDIDATES else candidates})
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", required=True)
    parser.add_argument("--input-name")
    parser.add_argument("--output", required=True, help="new private JSON file; never overwritten")
    parser.add_argument("--threshold", default="0.95", help="review threshold from 0.95 to 1.00")
    parser.add_argument("--owner-baseline")
    parser.add_argument("--owner-source-root")
    args = parser.parse_args()
    if bool(args.owner_baseline) != bool(args.owner_source_root):
        parser.error("owner baseline and explicit source root must be supplied together")
    threshold = checked_threshold(args.threshold)
    files = intake(args.input, args.input_name)
    sources, baseline_hash = read_owner_sources(args.owner_baseline, args.owner_source_root) if args.owner_baseline else ([], None)
    result = {"schema": "fcr.private-skill-export-intake.v1", "visibility": "owner-private",
              "inventoryComplete": False,
              "exportFiles": [{"path": path, "fingerprint": fingerprint(content), "byteLength": len(content)}
                              for path, content in files],
              "ownerBaselineSha256": baseline_hash, "sourceRecordsCompared": len(sources),
              "similarityMethod": "FCR private-content-similarity strict helper; distinctive-content gates and set 5-shingle Jaccard AND bidirectional containment; no fallback; review candidate only",
              "similarityThreshold": str(threshold),
              "comparisonStatus": "bounded_owner_source_comparison" if args.owner_baseline else "manifest_only",
              "similarityCandidates": compare(files, sources, threshold) if args.owner_baseline else [],
              "usageVerified": False, "ownershipVerified": False, "licenseVerified": False,
              "authorizesExecution": False, "revocationPerformed": False}
    out = os.open(args.output, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    with os.fdopen(out, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2, ensure_ascii=False)
        f.write("\n")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, zipfile.BadZipFile, RuntimeError, UnicodeError) as error:
        # Never echo archive paths, raw content or arbitrary upstream error strings.
        if isinstance(error, ValueError) and re.fullmatch(r"[a-z_]+", str(error)):
            raise SystemExit(str(error))
        raise SystemExit("private_intake_failed") from None
