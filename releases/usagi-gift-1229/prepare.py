"""Build a verified copy of the desktop source. Requires Python >=3.9 and Git."""
import argparse
import hashlib
import json
import shutil
import subprocess
import tempfile
from pathlib import Path, PurePosixPath

HERE = Path(__file__).resolve().parent
CONFIG = json.loads((HERE / "manifest.json").read_text(encoding="utf-8"))
TEXT = {".vue", ".js", ".mjs", ".cjs", ".css", ".html", ".json", ".ts", ".svg"}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def contents(path):
    data = path.read_bytes()
    if path.suffix in TEXT:
        return data.replace(b"\r\n", b"\n")
    return data


def checked_path(name):
    path = PurePosixPath(name)
    if not (name == "index.html" or name.startswith("src/")):
        raise ValueError(f"Out of scope: {name}")
    if path.is_absolute() or ".." in path.parts or "\\" in name or ":" in name:
        raise ValueError(f"Invalid path: {name}")
    return Path(path)


def source_fingerprint(folder):
    files = [p for p in (folder / "src").rglob("*") if p.is_file()]
    files.append(folder / "index.html")
    lines = []
    for path in sorted(files, key=lambda p: p.relative_to(folder).as_posix()):
        if path.is_symlink() or not path.resolve().is_relative_to(folder):
            raise ValueError("Unexpected link in source")
        name = path.relative_to(folder).as_posix()
        lines.append(f"{sha(contents(path))}  {name}\n")
    return sha("".join(lines).encode("utf-8"))


def check(folder, version):
    expected = CONFIG[version]["sourceSHA256"]
    if source_fingerprint(folder) != expected:
        raise ValueError(f"Source differs from the {version} snapshot. No changes made to the input.")


def rebuild(base, output):
    check(base, "before")
    patch = HERE / "changes.patch"
    if sha(patch.read_bytes()) != CONFIG["patchSHA256"]:
        raise ValueError("Patch integrity check failed")
    if output.exists() or output.is_relative_to(base / "src"):
        raise ValueError("Choose a new output directory outside src")
    with tempfile.TemporaryDirectory(prefix="usagi-desktop-") as temp:
        work = Path(temp).resolve()
        shutil.copytree(base / "src", work / "src")
        shutil.copyfile(base / "index.html", work / "index.html")
        for item in CONFIG["files"]:
            name = checked_path(item["path"])
            dest = work / name
            if item["before"] is None:
                if dest.exists():
                    raise ValueError(f"Already exists: {name}")
                data = contents(HERE / "added" / name)
                dest.parent.mkdir(exist_ok=True, parents=True)
            else:
                data = contents(base / name)
                if sha(data) != item["before"]:
                    raise ValueError(f"Input differs: {name}")
            dest.write_bytes(data)
        # Work entirely outside the caller's checkout. No hooks, staging, network or build.
        git = ["git", "-c", "core.autocrlf=false", "-c", "core.longpaths=true"]
        subprocess.run(git + ["init", "--quiet"], check=True, cwd=work)
        for flags in (["--check"], []):
            subprocess.run(git + ["apply", "--whitespace=nowarn", *flags, str(patch)], check=True, cwd=work)
        for item in CONFIG["files"]:
            name = checked_path(item["path"])
            if sha(contents(work / name)) != item["after"]:
                raise ValueError(f"Output differs: {name}")
            dest = work / name
            if "crlfLines" in item:
                marked = set(item["crlfLines"])
                lines = contents(dest).split(b"\n")
                dest.write_bytes(b"\n".join(line + (b"\r" if i in marked else b"") for i, line in enumerate(lines)))
            elif item.get("crlf"):
                dest.write_bytes(contents(dest).replace(b"\n", b"\r\n"))
            if sha(dest.read_bytes()) != item["rawSHA256"]:
                raise ValueError(f"Line endings or bytes differ: {name}")
        check(work, "after")
        output.mkdir(parents=True)
        shutil.copytree(work / "src", output / "src")
        shutil.copyfile(work / "index.html", output / "index.html")
        check(output, "after")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument("--base", type=Path, help="previous deployed source directory")
    source.add_argument("--verify", type=Path, help="verify an existing release source directory")
    parser.add_argument("--out", type=Path, help="new directory to create with src/ and index.html")
    args = parser.parse_args()
    if args.verify:
        if args.out:
            parser.error("--verify does not write an output directory")
        check(args.verify.resolve(), "after")
    elif args.out:
        rebuild(args.base.resolve(), args.out.resolve())
    else:
        parser.error("--base requires --out")
    print("Verified", CONFIG["name"], CONFIG["after"]["sourceSHA256"])


if __name__ == "__main__":
    main()
