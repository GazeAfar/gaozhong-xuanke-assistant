"""
将官方选考科目要求 PDF（表格型，含矢量框线）转换为标准化 JSON。
依赖 PyMuPDF (pymupdf)，复用 import-official-xlsx.py 的 parse_requirement 规则：
- 按每页矢量横/竖框线定位精确单元格（自动合并重叠/双线框线），支持多行换行单元格拼接；
- 自动过滤旋转水印（dir != (1, 0)）与超大字号页眉/标题；
- 记录原始文件 SHA-256 哈希以供来源追溯；
- 任何无法明确识别的表达式标为 UNKNOWN + reviewStatus='unknown'，不静默丢弃或猜错。
"""

import argparse
import bisect
import hashlib
import importlib.util
import json
import os
import re
import sys
from collections import Counter

import pymupdf


def load_parse_requirement():
    xlsx_script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "import-official-xlsx.py")
    spec = importlib.util.spec_from_file_location("import_official_xlsx", xlsx_script)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.parse_requirement


def cluster_coords(vals, tol=2.0):
    if not vals:
        return []
    vals = sorted(vals)
    clusters = [[vals[0]]]
    for v in vals[1:]:
        if v - clusters[-1][-1] <= tol:
            clusters[-1].append(v)
        else:
            clusters.append([v])
    return [sum(c) / len(c) for c in clusters]


def extract_page_rows(page):
    drawings = page.get_drawings()
    vx = []
    hy = []
    for d in drawings:
        rect = d.get("rect")
        if not rect:
            continue
        w, h = rect.width, rect.height
        if w < 2.5 and h > 20:
            vx.append((rect.x0 + rect.x1) / 2.0)
        elif h < 2.5 and w > 100:
            hy.append((rect.y0 + rect.y1) / 2.0)
        elif w > 100 and h > 10:
            # 某些 PDF 用矩形画单元格或表框
            for item in d.get("items", []):
                op = item[0]
                if op == "l":
                    p1, p2 = item[1], item[2]
                    if abs(p1.x - p2.x) < 1.5 and abs(p1.y - p2.y) > 20:
                        vx.append((p1.x + p2.x) / 2.0)
                    elif abs(p1.y - p2.y) < 1.5 and abs(p1.x - p2.x) > 100:
                        hy.append((p1.y + p2.y) / 2.0)
                elif op == "re":
                    r = item[1]
                    if r.width > 10 and r.height > 8:
                        vx.extend([r.x0, r.x1])
                        hy.extend([r.y0, r.y1])

    vlines = cluster_coords(vx, tol=2.5)
    hlines = cluster_coords(hy, tol=2.0)
    if len(vlines) < 3 or len(hlines) < 2:
        return []

    ncols = len(vlines) - 1
    nrows = len(hlines) - 1
    grid = [[[] for _ in range(ncols)] for _ in range(nrows)]

    text_dict = page.get_text("dict")
    for block in text_dict.get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            dx, dy = line.get("dir", (1.0, 0.0))
            if abs(dx - 1.0) > 0.05 or abs(dy) > 0.05:
                continue
            for span in line.get("spans", []):
                if span.get("size", 0) > 16.0:
                    continue
                txt = (span.get("text") or "").strip()
                if not txt:
                    continue
                x0, y0, x1, y1 = span["bbox"]
                cx = (x0 + x1) / 2.0
                cy = (y0 + y1) / 2.0
                ci = bisect.bisect_right(vlines, cx) - 1
                ri = bisect.bisect_right(hlines, cy) - 1
                if 0 <= ri < nrows and 0 <= ci < ncols:
                    grid[ri][ci].append((round(y0, 1), round(x0, 1), txt))

    rows = []
    for r in range(nrows):
        row = []
        has_any = False
        for c in range(ncols):
            parts = grid[r][c]
            if not parts:
                row.append("")
            else:
                parts.sort(key=lambda t: (t[0], t[1]))
                val = "".join(t[2] for t in parts).strip()
                if val:
                    has_any = True
                row.append(val)
        if has_any:
            rows.append(row)
    return rows


def find_col(hdrs, candidates):
    for name in candidates:
        if name in hdrs:
            return hdrs.index(name)
    return -1


def main():
    parser = argparse.ArgumentParser(description="将官方选考科目要求 PDF 转为标准 JSON")
    parser.add_argument("--input", action="append", required=True, help="原始官方 PDF 路径，可重复指定")
    parser.add_argument("--source-id", action="append", required=True, help="来源编号，顺序与 --input 一致")
    parser.add_argument("--default-level", action="append", help="当 PDF 无「层次」列时对应的默认层次（如 本科 / 专科），顺序与 --input 一致")
    parser.add_argument("--output", required=True, help="输出标准化 JSON 路径")
    parser.add_argument("--province", required=True)
    parser.add_argument("--mode", default="3+1+2", choices=["3+1+2", "3+3"], help="高考模式（3+3 模式不设首选科目限制）")
    parser.add_argument("--year", type=int, default=2027)
    parser.add_argument("--version", required=True)
    parser.add_argument("--scope-note", default="")
    args = parser.parse_args()

    inputs = args.input
    source_ids = args.source_id
    default_levels = args.default_level or ["本科"] * len(inputs)
    if len(inputs) != len(source_ids) or len(set(source_ids)) != len(source_ids):
        parser.error("每个输入文件需要一个唯一的 --source-id")
    if len(default_levels) != len(inputs):
        parser.error("--default-level 数量需与 --input 一致")

    parse_requirement = load_parse_requirement()

    raw_sources = []
    for filename, source_id in zip(inputs, source_ids):
        if not os.path.isfile(filename):
            parser.error(f"找不到输入文件: {filename}")
        with open(filename, "rb") as handle:
            sha256 = hashlib.sha256(handle.read()).hexdigest()
        raw_sources.append({"sourceId": source_id, "filename": os.path.basename(filename), "sha256": sha256})

    dataset_id = f"ds-{args.province.lower()}-{args.year}-{re.sub(r'[^a-z0-9]+', '-', args.version.lower()).strip('-')}"

    offerings = []
    seen_keys = set()
    inst_code_map = {}
    dup_count = 0
    unknown_count = 0
    expr_counter = Counter()
    level_counter = Counter()
    row_seq = 0

    for filename, fallback_level in zip(inputs, default_levels):
        doc = pymupdf.open(filename)
        idx_level = idx_inst_code = idx_inst_name = idx_major_code = idx_major_name = idx_req = -1
        req_max_idx = -1

        for page in doc:
            rows = extract_page_rows(page)
            for r in rows:
                c_inst_name = find_col(r, ["院校名称", "学校名称"])
                c_major = find_col(r, ["专业名称", "招生专业名称", "专业（类）", "专业（类）名称", "专业(类)", "专业(类)名称"])
                c_req = find_col(r, ["选考科目要求", "考试科目要求"])
                if c_inst_name >= 0 and c_major >= 0 and c_req >= 0:
                    idx_level = find_col(r, ["层次"])
                    idx_inst_code = find_col(r, ["院校代码", "学校代码"])
                    idx_inst_name = c_inst_name
                    idx_major_code = find_col(r, ["专业代码", "招生专业代码"])
                    idx_major_name = c_major
                    idx_req = c_req
                    req_max_idx = max(
                        c for c in [idx_level, idx_inst_code, idx_inst_name, idx_major_code, idx_major_name, idx_req] if c >= 0
                    )
                    continue

                if req_max_idx < 0 or len(r) <= req_max_idx:
                    continue

                raw_level = r[idx_level].strip() if idx_level >= 0 else fallback_level
                level = "专科" if "专科" in raw_level or "高职" in raw_level else (raw_level or fallback_level)
                inst_name = r[idx_inst_name].strip()
                if not inst_name:
                    continue
                if idx_inst_code >= 0:
                    inst_code = r[idx_inst_code].strip()
                else:
                    if inst_name not in inst_code_map:
                        inst_code_map[inst_name] = f"{args.province.upper()}{len(inst_code_map) + 1:04d}"
                    inst_code = inst_code_map[inst_name]
                major_code = (r[idx_major_code].strip() or None) if idx_major_code >= 0 else None
                major_name = r[idx_major_name].strip()
                req_raw = r[idx_req].strip()

                if not inst_code or not major_name:
                    continue

                biz_key = f"{inst_code}::{major_code or ''}::{major_name}::{level}"
                if biz_key in seen_keys:
                    dup_count += 1
                    continue
                seen_keys.add(biz_key)

                first_subject, req_tree, review_status = parse_requirement(req_raw)
                if args.mode == "3+3" and review_status == "approved":
                    first_subject = "ANY"
                if review_status == "unknown":
                    unknown_count += 1

                expr_counter[req_raw] += 1
                level_counter[level] += 1
                row_seq += 1

                offerings.append(
                    {
                        "id": f"{args.province.lower()}_{args.year}_{row_seq:06d}",
                        "datasetId": dataset_id,
                        "institutionCode": inst_code,
                        "institutionName": inst_name,
                        "majorCode": major_code,
                        "majorName": major_name,
                        "majorId": major_name,
                        "level": level,
                        "firstSubject": first_subject,
                        "requirementTree": req_tree,
                        "requirementRaw": req_raw,
                        "reviewStatus": review_status,
                    }
                )
        doc.close()

    source_names = "、".join(f"《{source['filename']}》" for source in raw_sources)
    scope_note = args.scope_note.strip() or (
        f"依据官方公布的{source_names}整理（共 {len(offerings)} 条）。"
        f"实际招生计划以 {args.year} 年官方公布为准。"
    )

    bundle = {
        "dataset": {
            "id": dataset_id,
            "provinceCode": args.province,
            "dataYear": args.year,
            "applicableYears": [args.year],
            "kind": "subject_requirements",
            "level": "本科/专科（普通高校）",
            "version": args.version,
            "status": "published",
            "sourceIds": source_ids,
            "completeness": "full",
            "scopeNote": scope_note,
            **({"rawSha256": raw_sources[0]["sha256"]} if len(raw_sources) == 1 else {"rawSources": raw_sources}),
        },
        "offerings": offerings,
    }

    os.makedirs(os.path.dirname(os.path.abspath(args.output)), exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as f:
        json.dump(bundle, f, ensure_ascii=False, separators=(",", ":"))

    print(f"[import-official-pdf] 转换成功 -> {args.output}")
    for source in raw_sources:
        print(f"  原始文件 SHA-256 ({source['sourceId']}): {source['sha256']}")
    print(f"  去重后总条目数: {len(offerings)} (跳过重复业务键: {dup_count})")
    print(f"  学历层次分布: {dict(level_counter)}")
    print(f"  不同要求表达式种类: {len(expr_counter)}，待复核 unknown: {unknown_count}")


if __name__ == "__main__":
    main()
