"""Check the project entry points and the simple one-line skill metadata used here."""

import re
import sys
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
SKILLS = ROOT / ".agents/skills"
EXPECTED = {"hackathon-coordinate", "hackathon-prepare", "hackathon-deliver", "hackathon-review"}
LINK = re.compile(r"\]\(([^)\s]+)\)")
errors = []


def read(path):
    if not path.is_file():
        errors.append(f"{path.relative_to(ROOT)} — файл отсутствует")
        return ""
    content = path.read_text(encoding="utf-8").strip()
    if not content:
        errors.append(f"{path.relative_to(ROOT)} — пустой файл")
    return content


def check_links(path, content):
    for ref in LINK.findall(content):
        url = urlsplit(ref)
        if url.scheme or url.netloc or not url.path:
            continue
        target = (path.parent / unquote(url.path)).resolve()
        if not target.is_relative_to(ROOT) or not target.exists():
            errors.append(f"{path.relative_to(ROOT)} — проверь ссылку {ref}")


def check_skill(folder):
    path = folder / "SKILL.md"
    content = read(path)
    check_links(path, content)
    header, separator, body = content.partition("\n---\n")
    if not header.startswith("---\n") or not separator or not body.strip():
        errors.append(f"{folder.name} — нужны заголовок YAML и инструкция")
        return
    for field in ("name", "description"):
        values = re.findall(rf"^{field}:[ \t]*(.*)$", header, re.MULTILINE)
        if len(values) != 1 or not values[0].strip():
            errors.append(f"{folder.name} — проверь поле {field}")
        elif field == "name" and values[0].strip() != folder.name:
            errors.append(f"{folder.name} — name должен совпадать с именем папки")


def main():
    for name in ("README.md", "AGENTS.md", "docs/workflow.md",
                 "docs/cloud.md", "docs/knowledge.md", "docs/wfm.md", ".github/pull_request_template.md"):
        path = ROOT / name
        content = read(path)
        check_links(path, content)
        if name in ("README.md", "AGENTS.md"):
            for skill in sorted(EXPECTED):
                if f"(.agents/skills/{skill}/SKILL.md)" not in content:
                    errors.append(f"{name} — добавь ссылку на {skill}")

    folders = {path.parent.name for path in SKILLS.glob("*/SKILL.md")}
    for name in sorted(EXPECTED | folders):
        check_skill(SKILLS / name)

    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print(f"OK — документы, локальные ссылки и навыки ({len(folders)})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
