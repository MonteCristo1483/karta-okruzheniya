#!/usr/bin/env python3
"""Сборка data.zip для GitHub Release (гигиена дистрибутива).

CLI:
  pipeline/.venv/Scripts/python.exe pipeline/pack_data.py
  pipeline/.venv/Scripts/python.exe pipeline/pack_data.py --dry-run
  pipeline/.venv/Scripts/python.exe pipeline/pack_data.py --data-dir web/public/data --out data.zip

Что делает:
  * упаковывает `web/public/data` в `data.zip` (Python zipfile, ZIP_DEFLATED),
    пути в архиве — относительно корня каталога (`districts/...`, `routes/...`);
  * не включает рабочие копии `districts/*_fix` и `districts/*_check`, а также
    служебный мусор (`__MACOSX`, `.DS_Store`, `Thumbs.db`, `desktop.ini`,
    `*.tmp`, `*.bak`, `*.orig`, `*.rej`, `*.part`);
  * проверяет, что все файлы из `districts/manifest.json` присутствуют;
  * кладёт в архив `districts/manifest.json.gz` (обратная совместимость:
    клиент, деплой и валидатор по-прежнему читают несжатый `manifest.json`).
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_DATA_DIR = ROOT / "web" / "public" / "data"
DEFAULT_OUT = ROOT / "data.zip"

SCRATCH_DIR_RE = re.compile(r".*_(fix|check)$")
JUNK_NAMES = {".DS_Store", "Thumbs.db", "desktop.ini"}
JUNK_SUFFIXES = (".tmp", ".bak", ".orig", ".rej", ".part")
MANIFEST_GZ = "districts/manifest.json.gz"


def is_excluded(rel: Path) -> bool:
    """Рабочие каталоги *_fix/*_check и служебный мусор в архив не попадают."""
    parts = rel.parts
    if not parts:
        return False
    if parts[0] == "__MACOSX":
        return True
    for part in parts:
        if SCRATCH_DIR_RE.match(part):
            return True
    # В districts/<id>/ лежат только числовые osm_id; прочие подпапки — рабочие копии.
    if len(parts) >= 3 and parts[0] == "districts" and not parts[1].isdigit():
        return True
    name = parts[-1]
    if name in JUNK_NAMES or name.startswith("._"):
        return True
    return name.lower().endswith(JUNK_SUFFIXES)


def collect_files(data_dir: Path) -> tuple[list[Path], list[Path]]:
    included: list[Path] = []
    excluded: list[Path] = []
    for path in sorted(data_dir.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(data_dir)
        if is_excluded(rel):
            excluded.append(rel)
        else:
            included.append(rel)
    return included, excluded


def manifest_files(data_dir: Path) -> list[Path]:
    """Пути из districts/manifest.json, приведённые к data_dir."""
    manifest_path = data_dir / "districts" / "manifest.json"
    if not manifest_path.is_file():
        return []
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001
        raise SystemExit(f"Битый {manifest_path}: {exc}") from exc

    raw_paths: list[str] = []
    index = manifest.get("index")
    if isinstance(index, dict) and isinstance(index.get("path"), str):
        raw_paths.append(index["path"])
    for district in manifest.get("districts") or []:
        for item in district.get("files") or []:
            if isinstance(item.get("path"), str):
                raw_paths.append(item["path"])

    resolved: list[Path] = []
    for raw in raw_paths:
        text = raw.replace("\\", "/")
        for prefix in ("web/public/data/", "data/"):
            if text.startswith(prefix):
                text = text[len(prefix):]
                break
        resolved.append(Path(text))
    return resolved


def missing_manifest_files(data_dir: Path, files: list[Path]) -> list[str]:
    return sorted(
        {rel.as_posix() for rel in files if not (data_dir / rel).is_file()}
    )


def build_zip(data_dir: Path, out_path: Path) -> dict:
    included, excluded = collect_files(data_dir)
    manifest = manifest_files(data_dir)
    missing = missing_manifest_files(data_dir, manifest)
    if missing:
        raise SystemExit(
            f"В {data_dir} нет {len(missing)} файлов из manifest.json: "
            f"{', '.join(missing[:5])}"
        )

    names = {rel.as_posix() for rel in included}
    manifest_src = data_dir / "districts" / "manifest.json"
    add_manifest_gz = manifest_src.is_file() and MANIFEST_GZ not in names
    manifest_gz_bytes = 0
    if add_manifest_gz:
        manifest_gz_bytes = len(
            gzip.compress(manifest_src.read_bytes(), compresslevel=9, mtime=0)
        )

    tmp_path = out_path.with_name(out_path.name + ".tmp")
    with zipfile.ZipFile(tmp_path, "w", zipfile.ZIP_DEFLATED) as archive:
        for rel in included:
            archive.write(data_dir / rel, rel.as_posix())
        if add_manifest_gz:
            archive.writestr(
                MANIFEST_GZ,
                gzip.compress(manifest_src.read_bytes(), compresslevel=9, mtime=0),
            )
    os.replace(tmp_path, out_path)

    return {
        "files": len(included) + int(add_manifest_gz),
        "excluded": len(excluded),
        "excluded_examples": [rel.as_posix() for rel in excluded[:10]],
        "manifest_checked": len(manifest),
        "manifest_gz": add_manifest_gz,
        "manifest_gz_bytes": manifest_gz_bytes,
        "bytes": out_path.stat().st_size,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument(
        "--dry-run", action="store_true", help="только посчитать файлы, zip не писать"
    )
    args = parser.parse_args()

    data_dir = args.data_dir.resolve()
    if not data_dir.is_dir():
        print(f"Нет каталога данных: {data_dir}", file=sys.stderr)
        return 1

    if args.dry_run:
        included, excluded = collect_files(data_dir)
        manifest = manifest_files(data_dir)
        missing = missing_manifest_files(data_dir, manifest)
        print(f"Каталог: {data_dir}")
        print(f"  файлов в архив: {len(included)} (+ manifest.json.gz: "
              f"{int((data_dir / 'districts' / 'manifest.json').is_file())})")
        print(f"  исключено: {len(excluded)}")
        for rel in excluded[:10]:
            print(f"    - {rel.as_posix()}")
        if len(excluded) > 10:
            print(f"    ... ещё {len(excluded) - 10}")
        print(f"  файлов в manifest.json: {len(manifest)}, не найдено: {len(missing)}")
        if missing:
            for rel in missing[:10]:
                print(f"    НЕТ {rel}")
            return 1
        return 0

    out_path = args.out.resolve()
    stats = build_zip(data_dir, out_path)
    print(f"Архив: {out_path}")
    print(
        f"  файлов: {stats['files']}, размер: {stats['bytes']} Б "
        f"({stats['bytes'] / (1 << 20):.1f} МиБ)"
    )
    print(
        f"  исключено: {stats['excluded']} (рабочие *_fix/*_check и мусор); "
        f"проверено по manifest.json: {stats['manifest_checked']}"
    )
    for rel in stats["excluded_examples"]:
        print(f"    - {rel}")
    if stats["manifest_gz"]:
        print(f"  + {MANIFEST_GZ} ({stats['manifest_gz_bytes']} Б)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
