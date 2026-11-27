import json
import math
import os
import pathlib
import re
import ssl
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qs, unquote, urlparse

from app.core.security import encrypt_sensitive_config, hash_password, resolve_safe_path
from app.models import (
    AIEmployee,
    AIEmployeeConfig,
    AnalysisRun,
    Approval,
    ColumnProfile,
    ComputedMetricsSummary,
    DataProfile,
    DataRow,
    DataSource,
    Dataset,
    EvaluationCheck,
    Finding,
    MLModelResult,
    Membership,
    NexusDatabase,
    Organization,
    Report,
    StoredDataSource,
    StoredDataset,
    StoredUser,
    Task,
    TaskStep,
    ToolExecution,
    User,
    Visualization,
    Workspace,
)

STORAGE_ROOT = (
    pathlib.Path("/tmp/nexus_storage")
    if os.environ.get("VERCEL")
    else pathlib.Path(os.getcwd()) / "storage"
)
UPLOADS_DIR = STORAGE_ROOT / "uploads"
DB_FILE = STORAGE_ROOT / "nexus_db.json"


def _get_database_url() -> str:
    return (os.environ.get("DATABASE_URL") or os.environ.get("POSTGRES_URL") or "").strip()


def is_postgres_enabled() -> bool:
    return bool(_get_database_url())


def _connect_postgres():
    import psycopg2

    raw_url = _get_database_url()
    if "sslmode=" not in raw_url:
        sep = "&" if "?" in raw_url else "?"
        raw_url = f"{raw_url}{sep}sslmode=require"
    return psycopg2.connect(raw_url)


def _ensure_postgres_table(conn) -> None:
    with conn.cursor() as cur:
        cur.execute(
            """
            CREATE TABLE IF NOT EXISTS nexus_state (
                id TEXT PRIMARY KEY,
                data JSONB NOT NULL,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
            """
        )
    conn.commit()


def ensure_storage_dirs() -> None:
    STORAGE_ROOT.mkdir(parents=True, exist_ok=True)
    UPLOADS_DIR.mkdir(parents=True, exist_ok=True)


def generate_sample_sales_rows() -> Dict[str, Any]:
    columns = [
        "order_id",
        "order_date",
        "product",
        "category",
        "region",
        "units",
        "unit_price",
        "revenue",
        "cost",
        "profit",
    ]

    products = [
        {"name": "Nexus Cloud Enterprise", "category": "Software", "price": 4200, "cost_ratio": 0.34, "weight": 1.45},
        {"name": "DataSync Pipeline Pro", "category": "Software", "price": 2850, "cost_ratio": 0.38, "weight": 1.25},
        {"name": "Analytics Edge Suite", "category": "Platform", "price": 3400, "cost_ratio": 0.41, "weight": 1.15},
        {"name": "QueryShield Governance", "category": "Security", "price": 2100, "cost_ratio": 0.36, "weight": 0.95},
        {"name": "VectorCore Storage", "category": "Infrastructure", "price": 1850, "cost_ratio": 0.52, "weight": 0.9},
        {"name": "StreamPulse Connector", "category": "Integration", "price": 1250, "cost_ratio": 0.46, "weight": 0.72},
        {"name": "InsightCanvas Studio", "category": "BI", "price": 1550, "cost_ratio": 0.44, "weight": 0.68},
        {"name": "LedgerAudit Add-On", "category": "Compliance", "price": 980, "cost_ratio": 0.49, "weight": 0.5},
    ]

    regions = [
        {"name": "North America", "multiplier": 1.38},
        {"name": "Europe", "multiplier": 1.12},
        {"name": "Asia Pacific", "multiplier": 0.96},
        {"name": "Latin America", "multiplier": 0.68},
    ]

    seed = 42025

    def rand() -> float:
        nonlocal seed
        seed = (seed * 1664525 + 1013904223) % 4294967296
        return seed / 4294967296

    rows: List[DataRow] = []
    order_counter = 1001

    for month in range(1, 13):
        seasonal_growth = 1 + (month - 1) * 0.042 + (0.14 if month in (11, 12) else 0)
        orders_in_month = 15
        for _ in range(orders_in_month):
            p_idx = min(len(products) - 1, math.floor(math.pow(rand(), 1.35) * len(products)))
            r_idx = min(len(regions) - 1, math.floor(math.pow(rand(), 1.25) * len(regions)))
            prod = products[p_idx]
            reg = regions[r_idx]
            day = min(28, 1 + math.floor(rand() * 27))
            date_str = f"2025-{month:02d}-{day:02d}"
            units = max(1, round((1 + rand() * 5) * prod["weight"] * reg["multiplier"] * seasonal_growth))
            revenue = round(units * prod["price"] * (0.94 + rand() * 0.12))
            cost = round(revenue * (prod["cost_ratio"] + (rand() - 0.5) * 0.05))
            profit = revenue - cost

            rows.append({
                "order_id": f"ORD-{order_counter}",
                "order_date": date_str,
                "product": prod["name"],
                "category": prod["category"],
                "region": reg["name"],
                "units": units,
                "unit_price": prod["price"],
                "revenue": revenue,
                "cost": cost,
                "profit": profit,
            })
            order_counter += 1

    rows[14]["region"] = None
    rows[37]["profit"] = None
    rows[62]["cost"] = None
    rows[88]["region"] = None
    rows[112]["order_date"] = "08/19/2025"
    rows[129]["units"] = None
    rows[145]["product"] = None
    rows[161]["order_date"] = "11/04/2025"

    rows[95]["units"] = 34
    rows[95]["revenue"] = 142800
    rows[95]["cost"] = 48552
    rows[95]["profit"] = 94248

    rows[168]["units"] = 29
    rows[168]["revenue"] = 121800
    rows[168]["cost"] = 41412
    rows[168]["profit"] = 80388

    rows.append(dict(rows[12]))
    rows.append(dict(rows[48]))
    rows.append(dict(rows[104]))

    csv_lines = [",".join(columns)]
    for r in rows:
        line_parts = []
        for c in columns:
            val = r.get(c)
            if val is None or val == "":
                line_parts.append("")
                continue
            s = str(val)
            if "," in s:
                line_parts.append(f'"{s}"')
            else:
                line_parts.append(s)
        csv_lines.append(",".join(line_parts))

    return {"rows": rows, "columns": columns, "csv_text": "\n".join(csv_lines)}


def seed_workspace_with_starter_data(
    db: NexusDatabase, org_id: str, workspace_id: str
) -> Dict[str, Any]:
    ensure_storage_dirs()
    now = db.now()

    ai_employee = AIEmployee(
        id=db.new_id(),
        workspaceId=workspace_id,
        name="AnalytixIQ Analyst",
        title="Autonomous Data Analyst Employee",
        configuration=AIEmployeeConfig(
            defaultMode="autonomous",
            requireCleaningApproval=True,
            requireModelApproval=False,
            requireExternalDeliveryApproval=True,
            maxRowsPerQuery=500,
            queryTimeoutSeconds=15,
            reasoningEngine="gemini",
            modelName="gemini-4-hydrogen",
        ),
        updatedAt=now,
    )
    db.aiEmployees.append(ai_employee)

    return {"aiEmployee": ai_employee, "dataset": None, "dataSource": None}


def create_initial_db() -> NexusDatabase:
    db = NexusDatabase()
    now = "2025-01-01T00:00:00.000Z"
    org_id = "org-starter-acme"
    workspace_id = "ws-starter-revenue"
    user_id = "usr-starter-manager"

    db.organizations.append(Organization(id=org_id, name="Acme Commercial Analytics", createdAt=now))
    db.users.append(StoredUser(
        id=user_id,
        email="manager@acme-analytics.local",
        name="Elena Vance",
        roleTitle="VP of Business Intelligence",
        isGuest=True,
        passwordHash=hash_password(str(db.new_id())),
        createdAt=now,
    ))
    db.memberships.append(Membership(id=db.new_id(), userId=user_id, organizationId=org_id, role="owner"))
    db.workspaces.append(Workspace(
        id=workspace_id,
        organizationId=org_id,
        name="Revenue Operations",
        industry="B2B SaaS & Enterprise Software",
        createdAt=now,
    ))

    seed_workspace_with_starter_data(db, org_id, workspace_id)
    return db


_db_instance: Optional[NexusDatabase] = None


def reset_db_cache() -> None:
    global _db_instance
    _db_instance = None


def get_db() -> NexusDatabase:
    global _db_instance
    if _db_instance is not None:
        return _db_instance

    if is_postgres_enabled():
        try:
            conn = _connect_postgres()
            try:
                _ensure_postgres_table(conn)
                with conn.cursor() as cur:
                    cur.execute("SELECT data FROM nexus_state WHERE id = 'primary' LIMIT 1")
                    row = cur.fetchone()
                if row and row[0]:
                    raw_data = row[0]
                    parsed = json.loads(raw_data) if isinstance(raw_data, str) else raw_data
                    if isinstance(parsed, dict) and isinstance(parsed.get("workspaces"), list) and len(parsed["workspaces"]) > 0:
                        _db_instance = NexusDatabase.from_dict(parsed)
                        return _db_instance
            finally:
                conn.close()
        except Exception as err:
            print(f"Postgres read failed, falling back to initialization: {err}")
        _db_instance = create_initial_db()
        save_db()
        return _db_instance

    ensure_storage_dirs()
    if DB_FILE.exists():
        try:
            raw = DB_FILE.read_text(encoding="utf-8")
            parsed = json.loads(raw)
            if isinstance(parsed, dict) and isinstance(parsed.get("workspaces"), list) and len(parsed["workspaces"]) > 0:
                _db_instance = NexusDatabase.from_dict(parsed)
                return _db_instance
        except Exception as err:
            print(f"Failed to parse existing nexus_db.json, re-initializing: {err}")
    _db_instance = create_initial_db()
    save_db()
    return _db_instance


def save_db() -> None:
    if _db_instance is None:
        return
    if is_postgres_enabled():
        payload = json.dumps(_db_instance.to_dict())
        conn = _connect_postgres()
        try:
            _ensure_postgres_table(conn)
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO nexus_state (id, data, updated_at)
                    VALUES ('primary', %s::jsonb, NOW())
                    ON CONFLICT (id) DO UPDATE
                    SET data = EXCLUDED.data, updated_at = NOW()
                    """,
                    (payload,),
                )
            conn.commit()
        finally:
            conn.close()
        return
    ensure_storage_dirs()
    DB_FILE.write_text(json.dumps(_db_instance.to_dict(), indent=2), encoding="utf-8")


def sanitize_dataset(ds: StoredDataset, include_preview: bool = False) -> Dataset:
    db = get_db()
    profile = next((p for p in db.dataProfiles if p.datasetId == ds.id), None)
    rows = db.datasetRows.get(ds.id, [])
    result = ds.model_dump(exclude={"filePath"})
    result["profile"] = profile.model_dump() if profile else None
    result["previewRows"] = rows[:25] if include_preview else None
    return Dataset(**result)


def sanitize_data_source(ds: StoredDataSource) -> DataSource:
    result = ds.model_dump(exclude={"connectionConfigEncrypted"})
    return DataSource(**result)


def sanitize_user(u: StoredUser) -> User:
    result = u.model_dump(exclude={"passwordHash"})
    return User(**result)


def get_workspace_sql_tables(workspace_id: str) -> Dict[str, List[DataRow]]:
    db = get_db()
    tables: Dict[str, List[DataRow]] = {}
    active_datasets = [d for d in db.datasets if d.workspaceId == workspace_id and not d.deletedAt]
    for idx, ds in enumerate(active_datasets):
        clean_name = (
            ds.filename.replace(".csv", "").replace(".xlsx", "").replace(".xls", "").replace(".json", "")
            .lower()
        )
        clean_name = re.sub(r"[^a-z0-9_]", "_", clean_name)
        rows = db.datasetRows.get(ds.id, [])
        tables[clean_name] = rows
        if idx == 0 or ds.isSample:
            tables["sales_orders"] = rows
    return tables
