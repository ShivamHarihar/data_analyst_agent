import base64
import hashlib
import hmac
import json
import os
import re
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

from cryptography.hazmat.backends import default_backend
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from app.models import SessionPayload

SESSION_SECRET = os.environ.get("SESSION_SECRET", "")
ENCRYPTION_KEY = os.environ.get("ENCRYPTION_KEY", "")

if not SESSION_SECRET or len(SESSION_SECRET) < 16:
    if os.environ.get("VERCEL"):
        # Deterministic fallback across serverless instances if SESSION_SECRET env var is unset
        _seed = (
            os.environ.get("DATABASE_URL")
            or os.environ.get("POSTGRES_URL")
            or os.environ.get("GEMINI_API_KEY")
            or "nexus-ai-vercel-default-secret"
        )
        SESSION_SECRET = hashlib.sha256(f"nexus-session:{_seed}".encode()).hexdigest()
    else:
        _secret_file = Path(os.getcwd()) / "storage" / ".session_secret"
        _secret_file.parent.mkdir(parents=True, exist_ok=True)
        if _secret_file.exists():
            SESSION_SECRET = _secret_file.read_text(encoding="utf-8").strip()
        else:
            SESSION_SECRET = hashlib.sha256(os.urandom(32)).hexdigest()
            _secret_file.write_text(SESSION_SECRET, encoding="utf-8")

_enc_key_material = ENCRYPTION_KEY if ENCRYPTION_KEY and len(ENCRYPTION_KEY) >= 8 else SESSION_SECRET
ENCRYPTION_KEY_BUFFER = hashlib.sha256(_enc_key_material.encode()).digest()


def hash_password(password: str) -> str:
    import os as _os
    salt = _os.urandom(16).hex()
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=64,
        salt=salt.encode(),
        iterations=100000,
        backend=default_backend(),
    )
    derived = kdf.derive(password.encode()).hex()
    return f"{salt}:{derived}"


def verify_password(password: str, stored_hash: str) -> bool:
    parts = stored_hash.split(":")
    if len(parts) != 2:
        return False
    salt, key_hex = parts
    key_buf = bytes.fromhex(key_hex)
    kdf = PBKDF2HMAC(
        algorithm=hashes.SHA256(),
        length=64,
        salt=salt.encode(),
        iterations=100000,
        backend=default_backend(),
    )
    derived_buf = kdf.derive(password.encode())
    if len(key_buf) != len(derived_buf):
        return False
    return hmac.compare_digest(key_buf, derived_buf)


def sign_session_token(payload: Dict[str, Any]) -> str:
    now_ms = int(time.time() * 1000)
    full_payload: Dict[str, Any] = dict(payload)
    full_payload["exp"] = now_ms + 1000 * 60 * 60 * 24 * 7
    encoded = base64.urlsafe_b64encode(json.dumps(full_payload, separators=(",", ":")).encode()).rstrip(b"=").decode()
    signature = hmac.new(SESSION_SECRET.encode(), encoded.encode(), hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(signature).rstrip(b"=").decode()
    return f"{encoded}.{sig_b64}"


def verify_session_token(token: str) -> Optional[SessionPayload]:
    try:
        parts = token.split(".")
        if len(parts) != 2:
            return None
        encoded, sig = parts
        expected_sig = hmac.new(SESSION_SECRET.encode(), encoded.encode(), hashlib.sha256).digest()
        sig_buf = base64.urlsafe_b64decode(sig + "=" * (4 - len(sig) % 4))
        expected_buf = base64.urlsafe_b64decode(
            base64.urlsafe_b64encode(expected_sig).decode() + "=" * (4 - len(base64.urlsafe_b64encode(expected_sig).decode()) % 4)
        )
        if len(sig_buf) != len(expected_buf):
            return None
        if not hmac.compare_digest(sig_buf, expected_buf):
            return None
        decoded = json.loads(base64.urlsafe_b64decode(encoded + "=" * (4 - len(encoded) % 4)).decode("utf-8"))
        if not decoded.get("exp") or decoded["exp"] < int(time.time() * 1000):
            return None
        return SessionPayload(**decoded)
    except Exception:
        return None


def encrypt_sensitive_config(plain_obj: Dict[str, Any]) -> str:
    iv = os.urandom(12)
    aesgcm = AESGCM(ENCRYPTION_KEY_BUFFER)
    json_bytes = json.dumps(plain_obj).encode("utf-8")
    encrypted = aesgcm.encrypt(iv, json_bytes, None)
    auth_tag = encrypted[-16:]
    ciphertext = encrypted[:-16]
    return f"{iv.hex()}:{auth_tag.hex()}:{ciphertext.hex()}"


def decrypt_sensitive_config(encrypted_str: str) -> Optional[Dict[str, Any]]:
    try:
        parts = encrypted_str.split(":")
        if len(parts) != 3:
            return None
        iv_hex, tag_hex, data_hex = parts
        aesgcm = AESGCM(ENCRYPTION_KEY_BUFFER)
        combined = bytes.fromhex(data_hex) + bytes.fromhex(tag_hex)
        decrypted = aesgcm.decrypt(bytes.fromhex(iv_hex), combined, None)
        return json.loads(decrypted.decode("utf-8"))
    except Exception:
        return None


def resolve_safe_path(base_dir: str, unsafe_filename: str) -> str:
    safe_base = re.sub(r"[^a-zA-Z0-9._-]", "_", Path(unsafe_filename).name)
    resolved_base = Path(base_dir).resolve()
    resolved_target = (resolved_base / safe_base).resolve()
    if str(resolved_target) != str(resolved_base) and not str(resolved_target).startswith(str(resolved_base) + os.sep):
        raise ValueError("Invalid file path outside allowed storage boundary.")
    return str(resolved_target)


FORBIDDEN_SQL_PATTERNS = [
    re.compile(r"\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|CREATE|REPLACE|MERGE|GRANT|REVOKE|EXECUTE|EXEC|CALL|COPY|ATTACH|DETACH|PRAGMA)\b", re.IGNORECASE),
    re.compile(r"--"),
    re.compile(r"/\*"),
    re.compile(r";"),
    re.compile(r"\bINTO\s+OUTFILE\b", re.IGNORECASE),
    re.compile(r"\bPG_SLEEP\b", re.IGNORECASE),
]


class SQLValidationResult:
    def __init__(self, valid: bool, error: Optional[str] = None, normalized_sql: Optional[str] = None) -> None:
        self.valid = valid
        self.error = error
        self.normalized_sql = normalized_sql


def escape_html(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )


def validate_readonly_sql(raw_sql: str, allowed_tables: List[str]) -> SQLValidationResult:
    trimmed = raw_sql.strip()
    if trimmed.endswith(";"):
        trimmed = trimmed[:-1].strip()
    if not trimmed:
        return SQLValidationResult(False, error="SQL query cannot be empty.")
    if not re.match(r"^SELECT\b", trimmed, re.IGNORECASE):
        return SQLValidationResult(False, error="Only read-only SELECT statements are permitted.")
    for pattern in FORBIDDEN_SQL_PATTERNS:
        if pattern.search(trimmed):
            return SQLValidationResult(
                False, error="Blocked unsafe SQL construct. Only single-statement read-only SELECT queries are allowed."
            )
    from_match = re.search(r'\bFROM\s+([a-zA-Z0-9_"-]+)', trimmed, re.IGNORECASE)
    if not from_match:
        return SQLValidationResult(False, error="Query must include a FROM <table> clause.")
    table_name = from_match.group(1).replace('"', "").lower()
    normalized_allowed = [t.lower() for t in allowed_tables]
    if normalized_allowed and table_name not in normalized_allowed:
        return SQLValidationResult(
            False,
            error=f'Table "{table_name}" is not in the workspace read-only allowlist ({", ".join(allowed_tables)}).',
        )
    return SQLValidationResult(True, normalized_sql=trimmed)
