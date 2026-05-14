#!/usr/bin/env python3
"""Validate Locode generated definition files."""

from __future__ import annotations

import argparse
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path


ALLOWED_DIRS = {"数据库", "元数据", "接口", "页面", "菜单"}
ID_RE = re.compile(r"^[A-Za-z0-9]{8}$")
XML_BLOCK_RE = re.compile(r"```(?:xml)?\s*(.*?)```", re.IGNORECASE | re.DOTALL)
START_TAG_RE = re.compile(r"<(?![!?/])\s*([A-Za-z_][\w:.-]*)([^<>]*)>", re.DOTALL)
API_CALL_RE = re.compile(r"\b(get|post|put|remove)\s*\(\s*([\"'])(.*?)\2")
BUSINESS_REF_RE = re.compile(r"([\"'])([A-Z][A-Z0-9]*_[A-Z0-9_]+)\1")


FORBIDDEN_PATTERNS = [
    (re.compile(r"\bmoduleId\s*="), "Use module pageId + ref; moduleId is forbidden."),
    (re.compile(r"\bfetch\s*\("), "Use get/post/put/remove; fetch(...) is forbidden."),
    (re.compile(r"\bdelete\s*\("), "Use remove(...) for delete APIs; delete(...) is forbidden."),
    (
        re.compile(r"(?<!data)\bsource\s*="),
        "Use datasource=\"...\"; standalone source= is forbidden.",
    ),
]


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if hasattr(sys.stderr, "reconfigure"):
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")

    parser = argparse.ArgumentParser(
        description="Validate Locode generated Markdown/XML definition files."
    )
    parser.add_argument("root", type=Path, help="Generated output root directory")
    args = parser.parse_args()

    errors = validate_root(args.root)
    if errors:
        print("Locode validation failed:")
        for error in errors:
            print(f"- {error}")
        return 1

    print("Locode validation passed.")
    return 0


def validate_root(root: Path) -> list[str]:
    errors: list[str] = []
    if not root.exists():
        return [f"Output root does not exist: {root}"]
    if not root.is_dir():
        return [f"Output root is not a directory: {root}"]

    for child in sorted(root.iterdir(), key=lambda item: item.name):
        if child.is_dir():
            if child.name not in ALLOWED_DIRS:
                errors.append(
                    f"{display(child)}: directory is not allowed; expected one of {sorted(ALLOWED_DIRS)}"
                )
        else:
            errors.append(f"{display(child)}: files must be inside an allowed root directory")

    markdown_files: list[tuple[str, Path]] = []
    for dirname in sorted(ALLOWED_DIRS):
        directory = root / dirname
        if not directory.exists():
            continue
        for path in sorted(directory.rglob("*"), key=lambda item: str(item)):
            if path.is_dir():
                if path != directory:
                    errors.append(f"{display(path)}: nested directories are not supported")
                continue
            if path.suffix.lower() != ".md":
                errors.append(f"{display(path)}: generated definition files must use .md")
                continue
            markdown_files.append((dirname, path))

    for category, path in markdown_files:
        errors.extend(validate_file(category, path))

    return errors


def validate_file(category: str, path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    errors: list[str] = []

    for pattern, message in FORBIDDEN_PATTERNS:
        if pattern.search(text):
            errors.append(f"{display(path)}: {message}")

    for match in BUSINESS_REF_RE.finditer(text):
        value = match.group(2)
        errors.append(
            f"{display(path)}: quoted business reference {value!r} is forbidden; use an 8-character id"
        )

    for call, _, api_id in API_CALL_RE.findall(text):
        if not ID_RE.match(api_id):
            errors.append(
                f"{display(path)}: {call}(...) first argument must be an 8-character api id, got {api_id!r}"
            )

    blocks = extract_xml_blocks(text)
    if not blocks:
        errors.append(f"{display(path)}: no XML content found")
        return errors

    for index, block in enumerate(blocks, start=1):
        label = f"{display(path)} block {index}"
        errors.extend(validate_xml_attributes(label, block))
        root, parse_error = parse_xml(block)
        if parse_error:
            errors.append(f"{label}: XML parse error: {parse_error}")
            continue
        errors.extend(validate_ids(label, root))
        errors.extend(validate_category(category, label, root))

    return errors


def extract_xml_blocks(text: str) -> list[str]:
    blocks = [match.strip() for match in XML_BLOCK_RE.findall(text) if match.strip()]
    if blocks:
        return blocks
    stripped = text.strip()
    return [stripped] if stripped else []


def parse_xml(block: str) -> tuple[ET.Element | None, str | None]:
    try:
        return ET.fromstring(block), None
    except ET.ParseError as exc:
        return None, str(exc)


def validate_xml_attributes(label: str, block: str) -> list[str]:
    errors: list[str] = []
    for match in START_TAG_RE.finditer(remove_script_bodies(block)):
        tag = match.group(1)
        attr_text = match.group(2)
        errors.extend(scan_attr_text(label, tag, attr_text))
    return errors


def remove_script_bodies(block: str) -> str:
    return re.sub(r"<script\b[^>]*>.*?</script>", "<script></script>", block, flags=re.DOTALL)


def scan_attr_text(label: str, tag: str, attr_text: str) -> list[str]:
    errors: list[str] = []
    index = 0
    length = len(attr_text)
    while index < length:
        while index < length and attr_text[index].isspace():
            index += 1
        if index >= length or attr_text[index] == "/":
            break

        name_start = index
        while index < length and re.match(r"[\w:.-]", attr_text[index]):
            index += 1
        name = attr_text[name_start:index]
        if not name:
            index += 1
            continue

        while index < length and attr_text[index].isspace():
            index += 1
        if index >= length or attr_text[index] != "=":
            errors.append(f"{label}: <{tag}> attribute {name!r} must have a quoted value")
            continue

        index += 1
        while index < length and attr_text[index].isspace():
            index += 1
        if index >= length or attr_text[index] not in ("\"", "'"):
            errors.append(f"{label}: <{tag}> attribute {name!r} value must be quoted")
            while index < length and not attr_text[index].isspace() and attr_text[index] != "/":
                index += 1
            continue

        quote = attr_text[index]
        index += 1
        while index < length and attr_text[index] != quote:
            index += 1
        if index >= length:
            errors.append(f"{label}: <{tag}> attribute {name!r} has an unterminated quoted value")
            break
        index += 1

    return errors


def validate_ids(label: str, root: ET.Element) -> list[str]:
    errors: list[str] = []
    for element in root.iter():
        for attr, value in element.attrib.items():
            if attr == "id" and not ID_RE.match(value):
                errors.append(f"{label}: <{element.tag}> id must be 8 characters, got {value!r}")
            if attr in {"db", "table", "result", "pageId"} and not ID_RE.match(value):
                errors.append(
                    f"{label}: <{element.tag}> {attr} must reference an 8-character id, got {value!r}"
                )
    return errors


def validate_category(category: str, label: str, root: ET.Element) -> list[str]:
    if category == "数据库":
        return require_root(label, root, "db")
    if category == "元数据":
        return validate_metadata(label, root)
    if category == "接口":
        return validate_api(label, root)
    if category == "页面":
        return validate_page(label, root)
    if category == "菜单":
        return validate_menu(label, root)
    return []


def require_root(label: str, root: ET.Element, expected: str) -> list[str]:
    if root.tag != expected:
        return [f"{label}: expected root <{expected}>, got <{root.tag}>"]
    return []


def validate_metadata(label: str, root: ET.Element) -> list[str]:
    errors = require_root(label, root, "table")
    if root.tag == "table" and "db" not in root.attrib:
        errors.append(f"{label}: <table> must reference database id with db=\"...\"")
    return errors


def validate_api(label: str, root: ET.Element) -> list[str]:
    errors = require_root(label, root, "api")
    if root.tag != "api":
        return errors
    method = root.attrib.get("method")
    if method not in {"get", "post", "put", "delete"}:
        errors.append(f"{label}: <api> method must be get, post, put, or delete")
    for meta in root.iter("meta"):
        meta_type = meta.attrib.get("type")
        if meta_type not in {"query", "get", "insert", "update", "delete"}:
            errors.append(f"{label}: <meta> type must be query, get, insert, update, or delete")
    return errors


def validate_page(label: str, root: ET.Element) -> list[str]:
    errors = require_root(label, root, "page")
    if root.tag != "page":
        return errors

    for module in root.iter("module"):
        if "moduleId" in module.attrib:
            errors.append(f"{label}: <module> must not use moduleId")
        if "pageId" not in module.attrib:
            errors.append(f"{label}: <module> must include pageId")
        if "ref" not in module.attrib:
            errors.append(f"{label}: <module> must include ref")
        if "params" not in module.attrib:
            errors.append(f"{label}: <module> must include params")

    for modal in root.iter("modal"):
        if "ref" not in modal.attrib:
            errors.append(f"{label}: <modal> must include ref")

    for button in root.iter("button"):
        if "onClick" not in button.attrib:
            errors.append(f"{label}: <button name={button.attrib.get('name', '<unnamed>')!r}> must include onClick")

    return errors


def validate_menu(label: str, root: ET.Element) -> list[str]:
    errors = require_root(label, root, "menu")
    if root.tag == "menu" and "pageId" not in root.attrib:
        errors.append(f"{label}: <menu> must include pageId")
    return errors


def display(path: Path) -> str:
    return str(path)


if __name__ == "__main__":
    sys.exit(main())
