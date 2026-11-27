import csv
import io
import math
import os
import re
import time
from datetime import date, datetime, timezone
from typing import Any, Dict, List, Optional, Tuple
from uuid import uuid4

from openpyxl import load_workbook

from app.models import (
    CleaningOptions,
    CleaningPreview,
    ColumnProfile,
    ComputedMetricsSummary,
    DataProfile,
    DataRow,
    EvaluationCheck,
    Finding,
    MLModelResult,
    SQLQueryResult,
    Visualization,
)


def parse_csv_line(line: str) -> List[str]:
    fields: List[str] = []
    current = ""
    in_quotes = False
    i = 0
    while i < len(line):
        ch = line[i]
        if in_quotes:
            if ch == '"':
                if i + 1 < len(line) and line[i + 1] == '"':
                    current += '"'
                    i += 1
                else:
                    in_quotes = False
            else:
                current += ch
        elif ch == '"':
            in_quotes = True
        elif ch == ',':
            fields.append(current.strip())
            current = ""
        else:
            current += ch
        i += 1
    fields.append(current.strip())
    return fields


def parse_csv_text(csv_text: str) -> Tuple[List[DataRow], List[str]]:
    text = csv_text.replace("\ufeff", "")
    lines = [l for l in re.split(r"\r?\n", text) if l.strip()]
    if len(lines) < 2:
        raise ValueError("CSV dataset must contain a header row and at least one data row.")
    columns = [c or f"column_{idx + 1}" for idx, c in enumerate(parse_csv_line(lines[0]))]
    rows: List[DataRow] = []
    for i in range(1, min(len(lines), 25001)):
        values = parse_csv_line(lines[i])
        row: DataRow = {}
        for c_idx, col in enumerate(columns):
            val = values[c_idx] if c_idx < len(values) else None
            row[col] = None if (val is None or val == "") else val
        rows.append(row)
    return rows, columns


def parse_dataset_buffer(buffer: bytes, filename: str) -> Dict[str, Any]:
    lower = filename.lower()
    if lower.endswith(".json"):
        import json as _json
        parsed = _json.loads(buffer.decode("utf-8"))
        if isinstance(parsed, list):
            arr: List[DataRow] = parsed
        elif isinstance(parsed, dict) and isinstance(parsed.get("data"), list):
            arr = parsed["data"]
        else:
            arr = []
        if len(arr) == 0:
            raise ValueError("JSON dataset must contain a non-empty array of objects.")
        col_set: set = set()
        for row in arr[:100]:
            if row and isinstance(row, dict):
                for k in row.keys():
                    col_set.add(str(k).strip())
        columns = list(col_set)
        return {"rows": arr[:25000], "columns": columns, "format": "json"}

    if lower.endswith(".csv"):
        rows, columns = parse_csv_text(buffer.decode("utf-8"))
        return {"rows": rows, "columns": columns, "format": "csv"}

    if lower.endswith(".xls"):
        raise ValueError("Legacy .xls format is not supported. Please save the file as .xlsx or .csv.")

    # Excel (.xlsx) parsing via openpyxl
    workbook = load_workbook(filename=io.BytesIO(buffer), data_only=True)
    if len(workbook.worksheets) == 0:
        raise ValueError("Uploaded Excel workbook contains no data rows.")
    worksheet = workbook.worksheets[0]
    if worksheet.max_row < 2:
        raise ValueError("Uploaded Excel workbook contains no data rows.")

    header_row = worksheet[1]
    columns: List[str] = []
    for col_number, cell in enumerate(header_row, start=1):
        text = str(cell.value).strip() if cell.value is not None else ""
        columns.append(text or f"column_{col_number}")
    clean_columns = [c for c in columns if c]
    if len(clean_columns) == 0:
        raise ValueError("Excel sheet header row is empty.")

    rows: List[DataRow] = []
    for row_number, row in enumerate(worksheet.iter_rows(min_row=2), start=2):
        if len(rows) >= 25000:
            break
        obj: DataRow = {}
        for idx, col in enumerate(clean_columns):
            raw_val = row[idx].value if idx < len(row) else None
            if raw_val is None or raw_val == "":
                obj[col] = None
            elif isinstance(raw_val, (datetime, date)):
                obj[col] = raw_val.isoformat()[:10]
            elif isinstance(raw_val, float) and (math.isnan(raw_val) or math.isinf(raw_val)):
                obj[col] = None
            elif isinstance(raw_val, dict) and "result" in raw_val:
                obj[col] = raw_val.get("result") or None
            elif isinstance(raw_val, dict) and "text" in raw_val:
                obj[col] = str(raw_val.get("text") or "").strip() or None
            else:
                s = str(raw_val).strip()
                obj[col] = None if s == "" else raw_val
        rows.append(obj)

    if len(rows) == 0:
        raise ValueError("Dataset appears to be empty (0 data rows found).")

    return {"rows": rows, "columns": clean_columns, "format": "xlsx"}


def is_missing(val: Any) -> bool:
    if val is None:
        return True
    if isinstance(val, str):
        s = val.strip().lower()
        return s in ("", "null", "na", "n/a", "nan", "none")
    if isinstance(val, float) and math.isnan(val):
        return True
    return False


def parse_numeric(val: Any) -> Optional[float]:
    if is_missing(val):
        return None
    if isinstance(val, bool):
        return None
    if isinstance(val, (int, float)):
        return float(val) if math.isfinite(val) else None
    cleaned = re.sub(r"[$,%\s,]", "", str(val)).strip()
    if not cleaned:
        return None
    try:
        num = float(cleaned)
    except ValueError:
        return None
    return num if math.isfinite(num) else None


def parse_date_iso(val: Any) -> Optional[str]:
    if is_missing(val):
        return None
    s = str(val).strip()
    iso_match = re.match(r"^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$", s)
    if iso_match:
        y = int(iso_match.group(1))
        m = int(iso_match.group(2))
        d = int(iso_match.group(3))
        if 1990 <= y <= 2100 and 1 <= m <= 12 and 1 <= d <= 31:
            return f"{y}-{m:02d}-{d:02d}"
    us_match = re.match(r"^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$", s)
    if us_match:
        m = int(us_match.group(1))
        d = int(us_match.group(2))
        y = int(us_match.group(3))
        if 1990 <= y <= 2100 and 1 <= m <= 12 and 1 <= d <= 31:
            return f"{y}-{m:02d}-{d:02d}"
    if re.search(r"[a-zA-Z]", s):
        try:
            parsed = datetime.fromisoformat(s.replace("Z", "+00:00"))
        except ValueError:
            parsed = None
        if parsed is None:
            try:
                parsed = datetime.strptime(s, "%Y-%m-%d")
            except ValueError:
                parsed = None
        if parsed is not None and 1990 <= parsed.year <= 2100:
            return parsed.strftime("%Y-%m-%d")
    return None


def quantile(sorted_vals: List[float], q: float) -> float:
    if not sorted_vals:
        return 0.0
    pos = (len(sorted_vals) - 1) * q
    base = math.floor(pos)
    rest = pos - base
    if base + 1 < len(sorted_vals):
        return sorted_vals[base] + rest * (sorted_vals[base + 1] - sorted_vals[base])
    return sorted_vals[base]


def round2(n: float) -> float:
    return round(n + 1e-12, 2)


REGION_TYPO_MAP = {
    "noth": "North",
    "nrth": "North",
    "nroth": "North",
    "soth": "South",
    "sout": "South",
    "esat": "East",
    "est": "East",
    "wset": "West",
    "wst": "West",
    "centrl": "Central",
    "cntral": "Central",
}


def canonical_label(val: Any) -> str:
    cleaned = " ".join(str(val).strip().split())
    lower = cleaned.lower()
    if lower in REGION_TYPO_MAP:
        return REGION_TYPO_MAP[lower]
    return cleaned.title()


def detect_currency_symbol(columns: List[str], rows: List[DataRow]) -> str:
    col_blob = " ".join(c.lower() for c in columns)
    if "inr" in col_blob or "₹" in col_blob or "rupee" in col_blob:
        return "₹"
    if "eur" in col_blob or "€" in col_blob:
        return "€"
    if "gbp" in col_blob or "£" in col_blob:
        return "£"
    for r in rows[:50]:
        for v in r.values():
            if isinstance(v, str):
                if "₹" in v or "INR" in v.upper():
                    return "₹"
                if "€" in v:
                    return "€"
                if "£" in v:
                    return "£"
    return "$"


def detect_semantic_column(
    columns: List[ColumnProfile],
    preferred_type: str,
    patterns: List[re.Pattern],
    exclude: List[str] = [],
) -> Optional[str]:
    candidates = [c for c in columns if c.name not in exclude and (preferred_type == "any" or c.inferredType == preferred_type)]
    for regex in patterns:
        for c in candidates:
            if regex.search(c.name.lower()):
                return c.name
    return None


def profile_dataset(dataset_id: str, rows: List[DataRow], columns: List[str]) -> DataProfile:
    row_count = len(rows)
    column_count = len(columns)
    total_missing_cells = 0

    seen_rows: set = set()
    duplicate_row_count = 0
    for row in rows:
        sig = "||".join("" if is_missing(row.get(c)) else str(row.get(c)).strip() for c in columns)
        if sig in seen_rows:
            duplicate_row_count += 1
        else:
            seen_rows.add(sig)

    col_profiles: List[ColumnProfile] = []
    for col in columns:
        missing_count = 0
        numeric_hits = 0
        date_hits = 0
        bool_hits = 0
        non_null_values: List[Any] = []
        numeric_values: List[float] = []
        freq: Dict[str, int] = {}

        for row in rows:
            val = row.get(col)
            if is_missing(val):
                missing_count += 1
                continue
            non_null_values.append(val)
            str_val = str(val).strip()
            freq[str_val] = freq.get(str_val, 0) + 1

            lower = str_val.lower()
            if lower in ("true", "false"):
                bool_hits += 1
            if parse_date_iso(val) is not None:
                date_hits += 1
            num = parse_numeric(val)
            if num is not None and parse_date_iso(val) is None:
                numeric_hits += 1
                numeric_values.append(num)

        total_missing_cells += missing_count
        valid_count = len(non_null_values)
        inferred_type: str = "string"
        if valid_count > 0:
            if date_hits / valid_count >= 0.75:
                inferred_type = "date"
            elif numeric_hits / valid_count >= 0.85:
                inferred_type = "number"
            elif bool_hits / valid_count >= 0.9:
                inferred_type = "boolean"

        base = ColumnProfile(
            name=col,
            inferredType=inferred_type,
            missingCount=missing_count,
            missingPct=round2((missing_count / row_count) * 100) if row_count > 0 else 0,
            uniqueCount=len(freq),
            sampleValues=list(freq.keys())[:4],
        )

        if inferred_type == "number" and len(numeric_values) > 0:
            sorted_vals = sorted(numeric_values)
            total = sum(sorted_vals)
            mean = total / len(sorted_vals)
            variance = sum((v - mean) ** 2 for v in sorted_vals) / max(len(sorted_vals), 1)
            base.min = round2(sorted_vals[0])
            base.max = round2(sorted_vals[-1])
            base.mean = round2(mean)
            base.median = round2(quantile(sorted_vals, 0.5))
            base.std = round2(math.sqrt(variance))
            base.p25 = round2(quantile(sorted_vals, 0.25))
            base.p75 = round2(quantile(sorted_vals, 0.75))
        else:
            base.topValues = [
                {"value": v, "count": c}
                for v, c in sorted(freq.items(), key=lambda x: x[1], reverse=True)[:5]
            ]

        col_profiles.append(base)

    total_cells = max(row_count * column_count, 1)
    missing_cell_pct = round2((total_missing_cells / total_cells) * 100)
    duplicate_penalty = (duplicate_row_count / row_count) * 40 if row_count > 0 else 0
    quality_score = max(0, min(100, round2(100 - missing_cell_pct * 2.5 - duplicate_penalty)))

    def _find(patterns: List[re.Pattern], col_type: str, exclude: List[str] = []) -> Optional[str]:
        return detect_semantic_column(col_profiles, col_type, patterns, exclude)

    date_column = (
        _find([re.compile(p) for p in [r"date", r"month", r"time", r"period", r"order_date"]], "date")
        or next((c.name for c in col_profiles if c.inferredType == "date"), None)
        or None
    )

    non_price_numeric = [c.name for c in col_profiles if c.inferredType == "number" and "price" not in c.name.lower()]
    units_column = (
        _find(
            [re.compile(p) for p in [r"\bqty\b", r"\bquantity\b", r"\bunits?\b", r"\bvolume\b", r"\bcount\b", r"\borders?\b"]],
            "number",
            [c.name for c in col_profiles if c.inferredType == "number" and c.name not in non_price_numeric],
        )
        or None
    )

    price_column = (
        _find([re.compile(p) for p in [r"unit[_\s]*price", r"\bprice\b", r"\brate\b"]], "number", [units_column] if units_column else [])
        or None
    )

    discount_column = (
        _find([re.compile(p) for p in [r"discount"]], "number", [c for c in [units_column, price_column] if c])
        or None
    )

    profit_column = (
        _find([re.compile(p) for p in [r"profit", r"net_income", r"margin", r"ebitda", r"earnings"]], "number", [c for c in [units_column, price_column, discount_column] if c])
        or None
    )

    cost_column = (
        _find([re.compile(p) for p in [r"cost", r"cogs", r"expense", r"spend"]], "number", [c for c in [units_column, price_column, discount_column, profit_column] if c])
        or None
    )

    excluded_from_rev = {c for c in [units_column, price_column, discount_column, profit_column, cost_column] if c}
    revenue_column = (
        _find(
            [re.compile(p) for p in [r"net[_\s]*(sales|revenue)", r"revenue", r"sales", r"amount", r"turnover", r"gmv", r"total"]],
            "number",
            list(excluded_from_rev),
        )
        or (
            None
            if price_column
            else next(
                (
                    c.name
                    for c in col_profiles
                    if c.inferredType == "number"
                    and c.name not in excluded_from_rev
                    and "id" not in c.name.lower()
                ),
                None,
            )
        )
        or None
    )

    product_column = (
        _find([re.compile(p) for p in [r"product", r"item", r"sku", r"service", r"category", r"plan"]], "string")
        or next(
            (
                c.name
                for c in col_profiles
                if c.inferredType == "string" and c.uniqueCount > 1 and c.uniqueCount <= row_count * 0.8
            ),
            None,
        )
        or None
    )

    region_column = (
        _find(
            [re.compile(p) for p in [r"region", r"territory", r"country", r"market", r"state", r"city", r"area", r"segment", r"channel"]],
            "string",
            [product_column] if product_column else [],
        )
        or next(
            (
                c.name
                for c in col_profiles
                if c.inferredType == "string"
                and c.name != product_column
                and c.uniqueCount >= 2
                and c.uniqueCount <= 25
            ),
            None,
        )
        or None
    )

    currency_symbol = detect_currency_symbol(columns, rows)

    return DataProfile(
        id=str(uuid4()),
        datasetId=dataset_id,
        rowCount=row_count,
        columnCount=column_count,
        totalMissingCells=total_missing_cells,
        missingCellPct=missing_cell_pct,
        duplicateRowCount=duplicate_row_count,
        qualityScore=quality_score,
        columns=col_profiles,
        detectedSemanticColumns={
            "dateColumn": date_column,
            "productColumn": product_column,
            "regionColumn": region_column,
            "revenueColumn": revenue_column,
            "profitColumn": profit_column,
            "costColumn": cost_column,
            "unitsColumn": units_column,
            "priceColumn": price_column,
            "discountColumn": discount_column,
            "currencySymbol": currency_symbol,
        },
        generatedAt=datetime.now(timezone.utc).isoformat(),
    )


def run_cleaning_pipeline(
    dataset_id: str,
    rows: List[DataRow],
    columns: List[str],
    profile: DataProfile,
    options: CleaningOptions,
) -> Dict[str, Any]:
    sample_changes: List[dict] = []
    duplicates_removed = 0
    nulls_imputed = 0
    dates_standardized = 0
    whitespace_trimmed = 0

    col_map = {c.name: c for c in profile.columns}
    seen: set = set()
    cleaned_rows: List[DataRow] = []

    for idx, raw_row in enumerate(rows):
        sig = "||".join(
            "" if is_missing(raw_row.get(c)) else " ".join(str(raw_row.get(c)).strip().lower().split())
            for c in columns
        )
        if options.dropDuplicates and sig in seen:
            duplicates_removed += 1
            if len(sample_changes) < 15:
                sample_changes.append({
                    "rowIndex": idx + 1,
                    "column": "*",
                    "before": "Exact duplicate row",
                    "after": "Removed",
                    "reason": "Duplicate detection",
                })
            continue
        seen.add(sig)

        next_row: DataRow = {}
        for col in columns:
            val = raw_row.get(col)
            col_info = col_map.get(col)

            if options.trimWhitespace and isinstance(val, str) and val != val.strip():
                trimmed = val.strip()
                whitespace_trimmed += 1
                if len(sample_changes) < 15:
                    sample_changes.append({
                        "rowIndex": idx + 1,
                        "column": col,
                        "before": f'"{val}"',
                        "after": f'"{trimmed}"',
                        "reason": "Whitespace trimmed",
                    })
                val = trimmed

            if is_missing(val):
                if col_info and col_info.inferredType == "number" and options.fillNumericNulls != "none":
                    if options.fillNumericNulls == "median":
                        replacement = col_info.median if col_info.median is not None else 0
                    elif options.fillNumericNulls == "mean":
                        replacement = col_info.mean if col_info.mean is not None else 0
                    else:
                        replacement = 0
                    nulls_imputed += 1
                    if len(sample_changes) < 15:
                        sample_changes.append({
                            "rowIndex": idx + 1,
                            "column": col,
                            "before": "NULL",
                            "after": str(replacement),
                            "reason": f"Imputed with column {options.fillNumericNulls}",
                        })
                    val = replacement
                elif col_info and col_info.inferredType == "string" and options.fillCategoricalNulls == "unknown":
                    nulls_imputed += 1
                    if len(sample_changes) < 15:
                        sample_changes.append({
                            "rowIndex": idx + 1,
                            "column": col,
                            "before": "NULL",
                            "after": "Unknown",
                            "reason": "Filled missing category",
                        })
                    val = "Unknown"
            elif options.standardizeDates and col_info and col_info.inferredType == "date":
                iso = parse_date_iso(val)
                if iso and iso != str(val).strip():
                    dates_standardized += 1
                    if len(sample_changes) < 15:
                        sample_changes.append({
                            "rowIndex": idx + 1,
                            "column": col,
                            "before": str(val),
                            "after": iso,
                            "reason": "Standardized to ISO YYYY-MM-DD",
                        })
                    val = iso
            elif col in (
                profile.detectedSemanticColumns.get("regionColumn"),
                profile.detectedSemanticColumns.get("productColumn"),
            ) and isinstance(val, str):
                norm = canonical_label(val)
                if norm != val:
                    whitespace_trimmed += 1
                    val = norm

            next_row[col] = val

        cleaned_rows.append(next_row)

    return {
        "cleanedRows": cleaned_rows,
        "preview": {
            "datasetId": dataset_id,
            "originalRowCount": len(rows),
            "cleanedRowCount": len(cleaned_rows),
            "duplicatesRemoved": duplicates_removed,
            "nullsImputed": nulls_imputed,
            "datesStandardized": dates_standardized,
            "whitespaceTrimmed": whitespace_trimmed,
            "sampleChanges": sample_changes,
        },
    }


def pearson_correlation(xs: List[float], ys: List[float]) -> float:
    n = min(len(xs), len(ys))
    if n < 3:
        return 0.0
    mean_x = sum(xs) / n
    mean_y = sum(ys) / n
    num = 0.0
    den_x = 0.0
    den_y = 0.0
    for i in range(n):
        dx = xs[i] - mean_x
        dy = ys[i] - mean_y
        num += dx * dy
        den_x += dx * dx
        den_y += dy * dy
    if den_x == 0 or den_y == 0:
        return 0.0
    return round2(num / math.sqrt(den_x * den_y))


def next_month_label(ym: str, offset: int) -> str:
    match = re.match(r"^(\d{4})-(\d{2})$", ym)
    if not match:
        return f"Forecast +{offset}"
    year = int(match.group(1))
    month = int(match.group(2)) - 1 + offset
    total_months = year * 12 + month
    new_year = total_months // 12
    new_month = total_months % 12 + 1
    return f"{new_year}-{new_month:02d}"


def run_full_deterministic_analysis(
    analysis_run_id: str,
    rows: List[DataRow],
    profile: DataProfile,
) -> Dict[str, Any]:
    semantic = profile.detectedSemanticColumns
    date_column = semantic.get("dateColumn")
    product_column = semantic.get("productColumn")
    region_column = semantic.get("regionColumn")
    revenue_column = semantic.get("revenueColumn")
    profit_column = semantic.get("profitColumn")
    cost_column = semantic.get("costColumn")
    units_column = semantic.get("unitsColumn")
    price_column = semantic.get("priceColumn")
    discount_column = semantic.get("discountColumn")

    total_revenue = 0.0
    total_profit = 0.0
    total_cost = 0.0
    total_units = 0.0
    valid_revenue_rows = 0

    product_agg: Dict[str, Dict[str, float]] = {}
    month_agg: Dict[str, Dict[str, Any]] = {}
    region_agg: Dict[str, Dict[str, Any]] = {}
    revenue_values: List[Dict[str, Any]] = []

    for idx, row in enumerate(rows):
        units = parse_numeric(row.get(units_column)) if units_column else None
        if revenue_column:
            rev = parse_numeric(row.get(revenue_column))
        elif price_column:
            unit_price = parse_numeric(row.get(price_column))
            disc = parse_numeric(row.get(discount_column)) if discount_column else None
            qty_for_rev = units if units is not None else 1.0
            rev = (
                qty_for_rev * unit_price * (1.0 - (disc / 100.0 if disc is not None else 0.0))
                if unit_price is not None
                else None
            )
        else:
            rev = None

        cost = parse_numeric(row.get(cost_column)) if cost_column else None
        prof = parse_numeric(row.get(profit_column)) if profit_column else None
        if prof is None and rev is not None and cost is not None:
            prof = rev - cost
        if units is None and not units_column:
            units = 1

        if rev is not None:
            total_revenue += rev
            valid_revenue_rows += 1
            prod_label = (
                str(row.get(product_column)).strip()
                if product_column and not is_missing(row.get(product_column))
                else f"Row {idx + 1}"
            )
            revenue_values.append({"rowIndex": idx + 1, "label": prod_label, "value": rev})
        if prof is not None:
            total_profit += prof
        if cost is not None:
            total_cost += cost
        if units is not None:
            total_units += units

        if product_column:
            prod = "Unassigned" if is_missing(row.get(product_column)) else canonical_label(row.get(product_column))
            cur = product_agg.get(prod, {"revenue": 0.0, "profit": 0.0, "units": 0})
            cur["revenue"] += rev or 0
            cur["profit"] += prof or 0
            cur["units"] += units or 1
            product_agg[prod] = cur

        if date_column:
            iso = parse_date_iso(row.get(date_column))
            if iso:
                ym = iso[:7]
                cur = month_agg.get(ym, {"revenue": 0.0, "profit": 0.0, "orders": 0})
                cur["revenue"] += rev or 0
                cur["profit"] += prof or 0
                cur["orders"] += 1
                month_agg[ym] = cur

        if region_column:
            reg = "Unassigned" if is_missing(row.get(region_column)) else canonical_label(row.get(region_column))
            cur = region_agg.get(reg, {"revenue": 0.0, "profit": 0.0, "orders": 0})
            cur["revenue"] += rev or 0
            cur["profit"] += prof or 0
            cur["orders"] += 1
            region_agg[reg] = cur

    total_revenue = round2(total_revenue)
    total_profit = round2(total_profit)
    total_cost = round2(total_cost)
    total_units = round2(total_units)
    profit_margin_pct = round2((total_profit / total_revenue) * 100) if total_revenue > 0 else 0
    average_order_value = round2(total_revenue / valid_revenue_rows) if valid_revenue_rows > 0 else 0

    top_products = [
        {
            "product": product,
            "revenue": round2(stats["revenue"]),
            "profit": round2(stats["profit"]),
            "units": round2(stats["units"]),
            "marginPct": round2((stats["profit"] / stats["revenue"]) * 100) if stats["revenue"] > 0 else 0,
            "sharePct": round2((stats["revenue"] / total_revenue) * 100) if total_revenue > 0 else 0,
        }
        for product, stats in product_agg.items()
    ]
    top_products.sort(key=lambda p: p["revenue"], reverse=True)

    sorted_months = sorted(month_agg.items(), key=lambda x: x[0])
    monthly_trends = []
    for idx, (month, stats) in enumerate(sorted_months):
        prev = sorted_months[idx - 1][1]["revenue"] if idx > 0 else None
        mom_change_pct = round2(((stats["revenue"] - prev) / prev) * 100) if prev and prev > 0 else None
        monthly_trends.append({
            "month": month,
            "revenue": round2(stats["revenue"]),
            "profit": round2(stats["profit"]),
            "orders": stats["orders"],
            "momChangePct": mom_change_pct,
        })

    regional_performance = [
        {
            "region": region,
            "revenue": round2(stats["revenue"]),
            "profit": round2(stats["profit"]),
            "orders": stats["orders"],
            "marginPct": round2((stats["profit"] / stats["revenue"]) * 100) if stats["revenue"] > 0 else 0,
            "sharePct": round2((stats["revenue"] / total_revenue) * 100) if total_revenue > 0 else 0,
        }
        for region, stats in region_agg.items()
    ]
    regional_performance.sort(key=lambda r: r["revenue"], reverse=True)

    sorted_rev_vals = sorted([r["value"] for r in revenue_values])
    q1 = quantile(sorted_rev_vals, 0.25)
    q3 = quantile(sorted_rev_vals, 0.75)
    iqr = q3 - q1
    high_threshold = round2(q3 + 1.5 * iqr)
    outliers = [
        {
            "rowIndex": item["rowIndex"],
            "label": item["label"],
            "metric": revenue_column or "value",
            "value": round2(item["value"]),
            "thresholdHigh": high_threshold,
        }
        for item in sorted(
            [r for r in revenue_values if iqr > 0 and r["value"] > high_threshold],
            key=lambda x: x["value"],
            reverse=True,
        )[:12]
    ]

    metrics_summary = ComputedMetricsSummary(
        totalRevenue=total_revenue,
        totalProfit=total_profit,
        totalCost=total_cost,
        totalUnits=total_units,
        profitMarginPct=profit_margin_pct,
        averageOrderValue=average_order_value,
        missingCellsCount=profile.totalMissingCells,
        missingCellPct=profile.missingCellPct,
        duplicateRowsCount=profile.duplicateRowCount,
        outlierCount=len(outliers),
        topProducts=top_products[:10],
        monthlyTrends=monthly_trends,
        regionalPerformance=regional_performance,
        outliers=outliers,
    )

    # OLS regression
    n = len(monthly_trends)
    slope = 0.0
    intercept = average_order_value
    r2 = 0.0
    rmse = 0.0
    mae = 0.0
    monthly_growth_rate_pct = 0.0
    forecast: List[dict] = []

    if n >= 2:
        xs = list(range(n))
        ys = [m["revenue"] for m in monthly_trends]
        mean_x = sum(xs) / n
        mean_y = sum(ys) / n
        num = sum((xs[i] - mean_x) * (ys[i] - mean_y) for i in range(n))
        den = sum((xs[i] - mean_x) ** 2 for i in range(n))
        slope = num / den if den > 0 else 0
        intercept = mean_y - slope * mean_x

        ss_res = 0.0
        ss_tot = 0.0
        abs_err = 0.0
        for i in range(n):
            pred = intercept + slope * xs[i]
            err = ys[i] - pred
            ss_res += err * err
            ss_tot += (ys[i] - mean_y) ** 2
            abs_err += abs(err)
        r2 = max(0, round2(1 - ss_res / ss_tot)) if ss_tot > 0 else 0
        rmse = round2(math.sqrt(ss_res / n))
        mae = round2(abs_err / n)
        monthly_growth_rate_pct = round2((slope / mean_y) * 100) if mean_y > 0 else 0

        last_month = monthly_trends[-1]["month"]
        for step in range(1, 4):
            predicted = max(0, round2(intercept + slope * (n - 1 + step)))
            band = round2(max(rmse * 1.25, predicted * 0.08))
            forecast.append({
                "period": next_month_label(last_month, step),
                "predictedRevenue": predicted,
                "lowerBound": max(0, round2(predicted - band)),
                "upperBound": round2(predicted + band),
            })

    # Pairwise Pearson correlations
    numeric_cols = [c for c in profile.columns if c.inferredType == "number"][:6]
    feature_correlations: List[dict] = []
    for i in range(len(numeric_cols)):
        for j in range(i + 1, len(numeric_cols)):
            col_a = numeric_cols[i].name
            col_b = numeric_cols[j].name
            xs_list: List[float] = []
            ys_list: List[float] = []
            for row in rows:
                a = parse_numeric(row.get(col_a))
                b = parse_numeric(row.get(col_b))
                if a is not None and b is not None:
                    xs_list.append(a)
                    ys_list.append(b)
            feature_correlations.append({
                "featureA": col_a,
                "featureB": col_b,
                "pearsonR": pearson_correlation(xs_list, ys_list),
            })
    feature_correlations.sort(key=lambda x: abs(x["pearsonR"]), reverse=True)

    ml_model = MLModelResult(
        id=str(uuid4()),
        analysisRunId=analysis_run_id,
        algorithm="Ordinary Least Squares (OLS) Time-Series Trend Regression",
        targetMetric=revenue_column or "Revenue",
        metrics={
            "r2": r2,
            "rmse": rmse,
            "mae": mae,
            "monthlyGrowthRatePct": monthly_growth_rate_pct,
            "slopePerPeriod": round2(slope),
        },
        forecast=forecast,
        featureCorrelations=feature_correlations,
    )

    # Visualizations
    visualizations: List[Visualization] = []

    if len(monthly_trends) > 0:
        visualizations.append(Visualization(
            id=str(uuid4()),
            analysisRunId=analysis_run_id,
            title="Monthly Revenue & Profit Trend",
            subtitle="Chronological performance across reporting periods",
            chartType="composed",
            xKey="month",
            series=[
                {"key": "revenue", "label": "Revenue", "color": "#1D4ED8", "format": "currency"},
                {"key": "profit", "label": "Profit", "color": "#16A34A", "format": "currency"},
            ],
            data=[
                {"month": m["month"], "revenue": m["revenue"], "profit": m["profit"], "orders": m["orders"]}
                for m in monthly_trends
            ],
        ))

    if len(top_products) > 0:
        visualizations.append(Visualization(
            id=str(uuid4()),
            analysisRunId=analysis_run_id,
            title="Top 5 Products by Revenue & Profit",
            subtitle="Highest-contributing products ranked by total revenue",
            chartType="bar",
            xKey="product",
            series=[
                {"key": "revenue", "label": "Revenue", "color": "#1D4ED8", "format": "currency"},
                {"key": "profit", "label": "Profit", "color": "#0F766E", "format": "currency"},
            ],
            data=[
                {
                    "product": p["product"],
                    "revenue": p["revenue"],
                    "profit": p["profit"],
                    "marginPct": p["marginPct"],
                }
                for p in top_products[:5]
            ],
        ))

    if len(regional_performance) > 0:
        visualizations.append(Visualization(
            id=str(uuid4()),
            analysisRunId=analysis_run_id,
            title="Regional Performance Breakdown",
            subtitle="Revenue and net profit distribution by region",
            chartType="bar",
            xKey="region",
            series=[
                {"key": "revenue", "label": "Revenue", "color": "#334155", "format": "currency"},
                {"key": "profit", "label": "Profit", "color": "#1D4ED8", "format": "currency"},
            ],
            data=[
                {
                    "region": r["region"],
                    "revenue": r["revenue"],
                    "profit": r["profit"],
                    "marginPct": r["marginPct"],
                }
                for r in regional_performance
            ],
        ))

    if len(monthly_trends) >= 2 and len(forecast) > 0:
        visualizations.append(Visualization(
            id=str(uuid4()),
            analysisRunId=analysis_run_id,
            title="Revenue Trajectory & 3-Month Forecast",
            subtitle=f"OLS linear trend projection (R² = {r2:.2f})",
            chartType="line",
            xKey="period",
            series=[
                {"key": "actual", "label": "Actual Revenue", "color": "#1D4ED8", "format": "currency"},
                {"key": "forecast", "label": "Forecast Revenue", "color": "#D97706", "format": "currency"},
            ],
            data=[
                {"period": m["month"], "actual": m["revenue"]} for m in monthly_trends[-6:]
            ] + [
                {"period": f["period"], "forecast": f["predictedRevenue"]} for f in forecast
            ],
        ))

    # Quality Control Evaluation Checks
    sum_regional = round2(sum(r["revenue"] for r in regional_performance))
    sum_monthly = round2(sum(m["revenue"] for m in monthly_trends))
    regional_diff = abs(sum_regional - total_revenue)
    monthly_diff = abs(sum_monthly - total_revenue)

    evaluations: List[EvaluationCheck] = [
        EvaluationCheck(
            id=str(uuid4()),
            analysisRunId=analysis_run_id,
            metricName="Regional Revenue Reconciliation",
            status="warning" if len(regional_performance) == 0 else ("passed" if regional_diff <= 1 else "failed"),
            expectedValue=f"${total_revenue:,.0f}",
            actualValue=f"${sum_regional:,.0f}",
            notes=(
                "No regional column detected in dataset."
                if len(regional_performance) == 0
                else (
                    "Regional totals match aggregate revenue within rounding tolerance."
                    if regional_diff <= 1
                    else f"Variance of ${regional_diff:.2f} detected due to missing region tags."
                )
            ),
        ),
        EvaluationCheck(
            id=str(uuid4()),
            analysisRunId=analysis_run_id,
            metricName="Monthly Time-Series Reconciliation",
            status="warning" if len(monthly_trends) == 0 else ("passed" if monthly_diff <= 1 else "warning"),
            expectedValue=f"${total_revenue:,.0f}",
            actualValue=f"${sum_monthly:,.0f}",
            notes=(
                "No date column detected for chronological aggregation."
                if len(monthly_trends) == 0
                else (
                    "All dated rows reconciled against total revenue."
                    if monthly_diff <= 1
                    else f"${monthly_diff:.2f} in rows lacked valid dates and were excluded from monthly trend series."
                )
            ),
        ),
        EvaluationCheck(
            id=str(uuid4()),
            analysisRunId=analysis_run_id,
            metricName="Missing Value Integrity Audit",
            status="passed" if profile.missingCellPct <= 5 else "warning",
            expectedValue="< 5.0% missing cells",
            actualValue=f"{profile.totalMissingCells} cells ({profile.missingCellPct}%)",
            notes=(
                "Zero missing values detected across all columns."
                if profile.totalMissingCells == 0
                else f"Detected {profile.totalMissingCells} missing values across {len([c for c in profile.columns if c.missingCount > 0])} column(s)."
            ),
        ),
        EvaluationCheck(
            id=str(uuid4()),
            analysisRunId=analysis_run_id,
            metricName="Duplicate Record Screening",
            status="passed" if profile.duplicateRowCount == 0 else "warning",
            expectedValue="0 duplicate rows",
            actualValue=f"{profile.duplicateRowCount} duplicate rows",
            notes=(
                "All records are unique."
                if profile.duplicateRowCount == 0
                else f"Flagged {profile.duplicateRowCount} exact duplicate rows; recommend deduplication via Data Cleaner."
            ),
        ),
        EvaluationCheck(
            id=str(uuid4()),
            analysisRunId=analysis_run_id,
            metricName="Forecast Model Fit Validation",
            status="warning" if n < 3 else ("passed" if r2 >= 0.4 else "warning"),
            expectedValue="R² >= 0.40",
            actualValue=f"R² = {r2:.2f} (RMSE ${rmse:,.0f})",
            notes=(
                "Fewer than 3 time periods available; trend forecast is directional."
                if n < 3
                else (
                    "Linear trend captures primary directional signal."
                    if r2 >= 0.4
                    else "High period-to-period volatility; consider seasonal decomposition."
                )
            ),
        ),
    ]

    # Deterministic findings
    top5 = top_products[:5]
    top_prod = top5[0] if top5 else None
    top_region = regional_performance[0] if regional_performance else None
    lowest_region = regional_performance[-1] if regional_performance else None
    peak_month = sorted(monthly_trends, key=lambda m: m["revenue"], reverse=True)[0] if monthly_trends else None
    trough_month = sorted(monthly_trends, key=lambda m: m["revenue"])[0] if monthly_trends else None

    deterministic_findings: List[Finding] = [
        Finding(
            id=str(uuid4()),
            analysisRunId=analysis_run_id,
            category="revenue",
            title=f"Total revenue reached ${total_revenue:,.0f} with {profit_margin_pct}% net margin",
            description=(
                f"Across {profile.rowCount:,} records ({total_units:,.0f} total units), cumulative profit totaled ${total_profit:,.0f} "
                f"at an average order value of ${average_order_value:,.0f}."
            ),
            severity="positive" if profit_margin_pct >= 20 else "neutral",
            evidence={
                "totalRevenue": f"${total_revenue:,.0f}",
                "totalProfit": f"${total_profit:,.0f}",
                "profitMargin": f"{profit_margin_pct}%",
                "averageOrderValue": f"${average_order_value:,.0f}",
            },
        )
    ]

    if top_prod:
        top5_share = round2(sum(p["sharePct"] for p in top5))
        deterministic_findings.append(Finding(
            id=str(uuid4()),
            analysisRunId=analysis_run_id,
            category="products",
            title=f"{top_prod['product']} leads product revenue at ${top_prod['revenue']:,.0f} ({top_prod['sharePct']}% share)",
            description=(
                f"The top 5 products ({', '.join(p['product'] for p in top5)}) collectively generated {top5_share}% of total revenue. "
                f"{top_prod['product']} delivered ${top_prod['profit']:,.0f} in profit ({top_prod['marginPct']}% margin)."
            ),
            severity="positive",
            evidence={
                "topProduct": top_prod["product"],
                "topProductRevenue": f"${top_prod['revenue']:,.0f}",
                "top5CombinedShare": f"{top5_share}%",
                "topProductMargin": f"{top_prod['marginPct']}%",
            },
        ))

    if peak_month and trough_month:
        deterministic_findings.append(Finding(
            id=str(uuid4()),
            analysisRunId=analysis_run_id,
            category="revenue",
            title=f"Monthly revenue peaked in {peak_month['month']} (${peak_month['revenue']:,.0f})",
            description=(
                f"Revenue ranged from a low of ${trough_month['revenue']:,.0f} in {trough_month['month']} "
                f"to a peak of ${peak_month['revenue']:,.0f} in {peak_month['month']}. "
                f"Linear trend slope is {'+' if slope >= 0 else ''}{round2(slope):,.0f} per month "
                f"({'+' if monthly_growth_rate_pct >= 0 else ''}{monthly_growth_rate_pct}% avg monthly drift)."
            ),
            severity="positive" if slope >= 0 else "warning",
            evidence={
                "peakMonth": f"{peak_month['month']} (${peak_month['revenue']:,.0f})",
                "lowestMonth": f"{trough_month['month']} (${trough_month['revenue']:,.0f})",
                "monthlySlope": f"${round2(slope):,.0f}/mo",
                "periodsAnalyzed": len(monthly_trends),
            },
        ))

    if top_region and lowest_region and top_region["region"] != lowest_region["region"]:
        deterministic_findings.append(Finding(
            id=str(uuid4()),
            analysisRunId=analysis_run_id,
            category="regional",
            title=f"{top_region['region']} outperforms all regions with {top_region['sharePct']}% of revenue",
            description=(
                f"{top_region['region']} recorded ${top_region['revenue']:,.0f} in revenue "
                f"(${top_region['profit']:,.0f} profit, {top_region['marginPct']}% margin), "
                f"whereas {lowest_region['region']} lagged at ${lowest_region['revenue']:,.0f} ({lowest_region['sharePct']}% share)."
            ),
            severity="neutral",
            evidence={
                "leadingRegion": f"{top_region['region']} (${top_region['revenue']:,.0f})",
                "trailingRegion": f"{lowest_region['region']} (${lowest_region['revenue']:,.0f})",
                "regionalSpread": f"${round2(top_region['revenue'] - lowest_region['revenue']):,.0f}",
            },
        ))

    deterministic_findings.append(Finding(
        id=str(uuid4()),
        analysisRunId=analysis_run_id,
        category="data_quality",
        title=f"Data quality audit: {profile.totalMissingCells} missing values and {profile.duplicateRowCount} duplicate rows",
        description=(
            f"Dataset completeness is {round2(100 - profile.missingCellPct)}% (quality score {profile.qualityScore}/100). "
            + (
                f"Additionally, IQR screening flagged {len(outliers)} high-value revenue outlier(s) exceeding ${high_threshold:,.0f}."
                if len(outliers) > 0
                else "No statistical outliers exceeded the upper IQR fence."
            )
        ),
        severity="warning" if profile.totalMissingCells > 0 or profile.duplicateRowCount > 0 else "positive",
        evidence={
            "missingCells": profile.totalMissingCells,
            "duplicateRows": profile.duplicateRowCount,
            "outliersFlagged": len(outliers),
            "qualityScore": f"{profile.qualityScore}/100",
        },
    ))

    if len(forecast) > 0:
        sym = profile.detectedSemanticColumns.get("currencySymbol") or "$"
        next_q_total = round2(sum(f["predictedRevenue"] for f in forecast))
        forecast_desc = ", ".join(
            f"{f['period']}: {sym}{f['predictedRevenue']:,.0f}" for f in forecast
        )
        deterministic_findings.append(Finding(
            id=str(uuid4()),
            analysisRunId=analysis_run_id,
            category="forecast",
            title=f"Projected next 3 months revenue: {sym}{next_q_total:,.0f}",
            description=(
                f"OLS time-series regression projects {forecast_desc} "
                f"with model fit R² = {r2:.2f} and RMSE = {sym}{rmse:,.0f}."
            ),
            severity="neutral",
            evidence={
                "next3MonthsProjected": f"{sym}{next_q_total:,.0f}",
                "modelR2": f"{r2:.2f}",
                "rmse": f"{sym}{rmse:,.0f}",
            },
        ))

    sym = profile.detectedSemanticColumns.get("currencySymbol") or "$"
    deterministic_summary = (
        f"Analysis of {profile.rowCount:,} records confirms {sym}{total_revenue:,.0f} in total revenue "
        f"and {sym}{total_profit:,.0f} in net profit ({profit_margin_pct}% margin). "
        + (f"{top_prod['product']} is the #1 product ({top_prod['sharePct']}% revenue share). " if top_prod else "")
        + (f"{top_region['region']} leads regional performance ({top_region['sharePct']}% share). " if top_region else "")
        + f"Data validation surfaced {profile.totalMissingCells} missing values and {profile.duplicateRowCount} duplicate records requiring remediation prior to automated executive publishing."
    )

    top5_share_all = round2(sum(p["sharePct"] for p in top5)) if top5 else 0
    deterministic_recommendations = [
        (
            f"Prioritize inventory and promotional budget behind {top_prod['product']} and top 5 SKUs, which drive {top5_share_all}% of revenue."
            if top_prod
            else "Focus commercial investment on highest-margin product categories identified in the breakdown."
        ),
        (
            f"Launch targeted demand generation in {lowest_region['region']} (currently {lowest_region['sharePct']}% share) "
            f"by replicating channel mix from {top_region['region'] if top_region else 'top region'}."
            if lowest_region
            else "Benchmark regional pricing and sales conversion across territories."
        ),
        (
            f"Apply the Data Cleaner pipeline to resolve {profile.totalMissingCells} missing values and remove {profile.duplicateRowCount} duplicate records before recurring BI refreshes."
            if profile.totalMissingCells > 0 or profile.duplicateRowCount > 0
            else "Maintain automated schema and completeness checks on incoming file drops."
        ),
        (
            f"Review the {len(outliers)} high-value transactions exceeding {sym}{high_threshold:,.0f} to separate enterprise bulk orders from data-entry errors."
            if len(outliers) > 0
            else "Monitor monthly margin variance against the OLS forecast baseline."
        ),
    ]

    return {
        "metricsSummary": metrics_summary,
        "visualizations": visualizations,
        "mlModel": ml_model,
        "evaluations": evaluations,
        "deterministicFindings": deterministic_findings,
        "deterministicSummary": deterministic_summary,
        "deterministicRecommendations": deterministic_recommendations,
    }


def build_report_markdown(params: Dict[str, Any]) -> str:
    title = params["title"]
    dataset_name = params["datasetName"]
    mode = params["mode"]
    provider = params["provider"]
    executive_summary = params["executiveSummary"]
    metrics: ComputedMetricsSummary = params["metrics"]
    findings: List[Finding] = params["findings"]
    evaluations: List[EvaluationCheck] = params["evaluations"]
    recommendations: List[str] = params["recommendations"]

    lines: List[str] = [
        f"# {title}",
        "",
        f"**Dataset:** {dataset_name}  ",
        f"**Execution Mode:** {mode}  ",
        f"**Analytical Synthesis:** {provider}  ",
        f"**Generated:** {datetime.now(timezone.utc).isoformat()}",
        "",
        "## Executive Summary",
        "",
        executive_summary,
        "",
        "## Core Financial & Quality Metrics",
        "",
        "| Metric | Value |",
        "| --- | ---: |",
        f"| Total Revenue | ${metrics.totalRevenue:,.0f} |",
        f"| Total Profit | ${metrics.totalProfit:,.0f} |",
        f"| Profit Margin | {metrics.profitMarginPct}% |",
        f"| Average Order Value | ${metrics.averageOrderValue:,.0f} |",
        f"| Total Units | {metrics.totalUnits:,.0f} |",
        f"| Missing Cells | {metrics.missingCellsCount} ({metrics.missingCellPct}%) |",
        f"| Duplicate Rows | {metrics.duplicateRowsCount} |",
        f"| Statistical Outliers | {metrics.outlierCount} |",
        "",
    ]

    if metrics.topProducts:
        lines.append("## Top 5 Products")
        lines.append("")
        lines.append("| Product | Revenue | Profit | Margin | Share |")
        lines.append("| --- | ---: | ---: | ---: | ---: |")
        for p in metrics.topProducts[:5]:
            lines.append(f"| {p.product} | ${p.revenue:,.0f} | ${p.profit:,.0f} | {p.marginPct}% | {p.sharePct}% |")
        lines.append("")

    if metrics.regionalPerformance:
        lines.append("## Regional Performance")
        lines.append("")
        lines.append("| Region | Revenue | Profit | Orders | Margin | Share |")
        lines.append("| --- | ---: | ---: | ---: | ---: | ---: |")
        for r in metrics.regionalPerformance:
            lines.append(f"| {r.region} | ${r.revenue:,.0f} | ${r.profit:,.0f} | {r.orders} | {r.marginPct}% | {r.sharePct}% |")
        lines.append("")

    lines.append("## Evidence-Backed Findings")
    lines.append("")
    for idx, f in enumerate(findings):
        ev = " · ".join(f"{k}: {v}" for k, v in f.evidence.items())
        lines.append(f"{idx + 1}. **{f.title}**  ")
        lines.append(f"   {f.description}  ")
        lines.append(f"   *Evidence:* {ev}")
        lines.append("")

    lines.append("## Quality Control Verification")
    lines.append("")
    lines.append("| Check | Status | Expected | Actual |")
    lines.append("| --- | --- | --- | --- |")
    for e in evaluations:
        lines.append(f"| {e.metricName} | {e.status.upper()} | {e.expectedValue} | {e.actualValue} |")
    lines.append("")

    lines.append("## Strategic Recommendations")
    lines.append("")
    for i, rec in enumerate(recommendations):
        lines.append(f"{i + 1}. {rec}")

    return "\n".join(lines)


def execute_safe_readonly_sql(
    sql: str,
    tables: Dict[str, List[DataRow]],
    max_rows: int = 250,
) -> SQLQueryResult:
    started = time.time()
    normalized = sql.strip().rstrip(";")

    select_match = re.match(r"^SELECT\s+([\s\S]+?)\s+FROM\s+([a-zA-Z0-9_\"-]+)([\s\S]*)$", normalized, re.IGNORECASE)
    if not select_match:
        raise ValueError('Could not parse SELECT ... FROM <table> statement.')

    select_clause = select_match.group(1).strip()
    raw_table = select_match.group(2).replace('"', "").lower()
    remainder = select_match.group(3).strip()

    table_key = next((k for k in tables.keys() if k.lower() == raw_table), None)
    if not table_key:
        available = ", ".join(tables.keys())
        raise ValueError(f'Table "{raw_table}" not found. Available tables: {available}')

    working_rows = [dict(r) for r in tables[table_key]]

    where_match = re.match(r"\bWHERE\s+([\s\S]+?)(?=\bGROUP\s+BY\b|\bORDER\s+BY\b|\bLIMIT\b|$)", remainder, re.IGNORECASE)
    group_match = re.match(r"\bGROUP\s+BY\s+([\s\S]+?)(?=\bORDER\s+BY\b|\bLIMIT\b|$)", remainder, re.IGNORECASE)
    order_match = re.match(r"\bORDER\s+BY\s+([\s\S]+?)(?=\bLIMIT\b|$)", remainder, re.IGNORECASE)
    limit_match = re.match(r"\bLIMIT\s+(\d+)", remainder, re.IGNORECASE)

    if where_match:
        cond_str = where_match.group(1).strip()
        parts = re.split(r"\s+AND\s+", cond_str, flags=re.IGNORECASE)
        for part in parts:
            m = re.match(r"^([a-zA-Z0-9_]+)\s*(=|!=|<>|>=|<=|>|<|LIKE)\s*(['\"]?)(.+?)\3$", part.strip(), re.IGNORECASE)
            if not m:
                raise ValueError(f'Unsupported WHERE condition: "{part.strip()}". Use column = value or numeric comparisons.')
            _, col, op, _, raw_val = m.groups()
            num_target = parse_numeric(raw_val)
            new_rows = []
            for row in working_rows:
                key = next((k for k in row.keys() if k.lower() == col.lower()), None)
                cell = row.get(key) if key else None
                if op.upper() == "LIKE":
                    regex = re.compile(r"^" + raw_val.replace("%", ".*") + r"$", re.IGNORECASE)
                    if cell is not None and regex.match(str(cell)):
                        new_rows.append(row)
                    continue
                cell_num = parse_numeric(cell)
                if cell_num is not None and num_target is not None and op.upper() in (">", "<", ">=", "<="):
                    if op.upper() == ">":
                        keep = cell_num > num_target
                    elif op.upper() == "<":
                        keep = cell_num < num_target
                    elif op.upper() == ">=":
                        keep = cell_num >= num_target
                    else:
                        keep = cell_num <= num_target
                    if keep:
                        new_rows.append(row)
                    continue
                left = "" if cell is None else str(cell).strip().lower()
                right = raw_val.strip().lower()
                if op.upper() == "=" and left == right:
                    new_rows.append(row)
                elif op.upper() in ("!=", "<>") and left != right:
                    new_rows.append(row)
            working_rows = new_rows

    select_items = [s.strip() for s in select_clause.split(",")]
    has_agg = any(re.search(r"\b(SUM|AVG|COUNT|MIN|MAX)\s*\(", item, re.IGNORECASE) for item in select_items)

    result_rows: List[DataRow] = []

    if group_match or has_agg:
        group_cols = [c.strip() for c in group_match.group(1).split(",")] if group_match else []
        groups: Dict[str, List[DataRow]] = {}
        for row in working_rows:
            if not group_cols:
                key = "__ALL__"
            else:
                parts = []
                for gc in group_cols:
                    actual_col = next((k for k in row.keys() if k.lower() == gc.lower()), None)
                    val = row.get(actual_col) if actual_col else None
                    parts.append("NULL" if is_missing(val) else str(val).strip())
                key = "||".join(parts)
            groups.setdefault(key, []).append(row)

        for grp_rows in groups.values():
            out_row: DataRow = {}
            for item in select_items:
                alias_match = re.match(r"^([\s\S]+?)\s+AS\s+([a-zA-Z0-9_]+)$", item, re.IGNORECASE)
                expr = (alias_match.group(1) if alias_match else item).strip()
                alias = (alias_match.group(2) if alias_match else expr).strip()
                agg_match = re.match(r"^(SUM|AVG|COUNT|MIN|MAX)\s*\(\s*(\*|[a-zA-Z0-9_]+)\s*\)$", expr, re.IGNORECASE)
                if agg_match:
                    fn = agg_match.group(1).upper()
                    col_arg = agg_match.group(2)
                    if fn == "COUNT":
                        if col_arg == "*":
                            out_row[alias] = len(grp_rows)
                        else:
                            count_col = next((k for k in grp_rows[0].keys() if k.lower() == col_arg.lower()), None) if grp_rows else None
                            out_row[alias] = sum(1 for r in grp_rows if count_col and not is_missing(r.get(count_col)))
                    else:
                        nums = []
                        for r in grp_rows:
                            ak = next((k for k in r.keys() if k.lower() == col_arg.lower()), None)
                            if ak:
                                v = parse_numeric(r.get(ak))
                                if v is not None:
                                    nums.append(v)
                        if len(nums) == 0:
                            out_row[alias] = 0
                        elif fn == "SUM":
                            out_row[alias] = round2(sum(nums))
                        elif fn == "AVG":
                            out_row[alias] = round2(sum(nums) / len(nums))
                        elif fn == "MIN":
                            out_row[alias] = round2(min(nums))
                        elif fn == "MAX":
                            out_row[alias] = round2(max(nums))
                else:
                    sample = grp_rows[0] if grp_rows else {}
                    ak = next((k for k in sample.keys() if k.lower() == expr.lower()), None)
                    out_row[alias] = sample.get(ak) if ak else None
            result_rows.append(out_row)
    else:
        for row in working_rows:
            if select_clause == "*":
                result_rows.append(dict(row))
                continue
            out_row: DataRow = {}
            for item in select_items:
                alias_match = re.match(r"^([a-zA-Z0-9_]+)\s+AS\s+([a-zA-Z0-9_]+)$", item, re.IGNORECASE)
                col_name = (alias_match.group(1) if alias_match else item).strip()
                alias = (alias_match.group(2) if alias_match else col_name).strip()
                ak = next((k for k in row.keys() if k.lower() == col_name.lower()), None)
                out_row[alias] = row.get(ak) if ak else None
            result_rows.append(out_row)

    if order_match:
        order_spec = order_match.group(1).strip().split(",")[0].strip()
        parts = order_spec.split()
        order_col = parts[0]
        order_dir_raw = parts[1] if len(parts) > 1 else ""
        direction = -1 if order_dir_raw.upper() == "DESC" else 1

        def sort_key(r):
            ka = next((k for k in r.keys() if k.lower() == order_col.lower()), None)
            va = r.get(ka) if ka else None
            na = parse_numeric(va)
            return (0, na) if na is not None else (1, str(va or ""))

        result_rows.sort(key=sort_key, reverse=(direction == -1))

    requested_limit = min(int(limit_match.group(1)), max_rows) if limit_match else max_rows
    truncated = len(result_rows) > requested_limit
    final_rows = result_rows[:requested_limit]
    out_cols = list(final_rows[0].keys()) if final_rows else []

    execution_ms = max(1, int((time.time() - started) * 1000))

    return SQLQueryResult(
        sql=normalized,
        tableName=table_key,
        columns=out_cols,
        rows=final_rows,
        rowCount=len(final_rows),
        executionMs=execution_ms,
        truncated=truncated,
    )
