"""НЭП (Неквалифицированная электронная подпись) per ФЗ-63 ст. 5 ч. 3.

The platform acts as a trusted third party. The agreement document is hashed
with SHA-256 and signed with HMAC-SHA256 (key derived via HKDF from the
platform JWT secret, domain-separated). An email OTP proves signer intent.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import secrets
from base64 import urlsafe_b64encode
from dataclasses import dataclass

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

from app.config import settings

TERMS_VERSION = "2.0"
TERMS_TEXT = (
    "Настоящее соглашение заключено в соответствии с Федеральным законом "
    "от 06.04.2011 № 63-ФЗ «Об электронной подписи» (ст. 5, ч. 3). "
    "Вид подписи: неквалифицированная электронная подпись (НЭП). "
    "Стороны признают её равнозначной собственноручной подписи согласно "
    "Пользовательскому соглашению платформы «Траектория». "
    "Подписывая документ, каждая Сторона подтверждает ознакомление с "
    "условиями задания и добровольность принятого решения. "
    "Целостность документа обеспечена SHA-256 хэшом и HMAC-SHA256 "
    "платформы (RFC 2104, NIST SP 800-107)."
)

_HKDF_INFO = b"trajectory-nep-v2"
_derived_key: bytes | None = None


@dataclass
class SigningContext:
    job_id: str
    job_title: str
    job_description: str
    employer_id: str
    employer_name: str
    employer_email: str
    student_id: str | None
    student_name: str
    student_email: str


def _signing_key() -> bytes:
    global _derived_key
    if _derived_key is None:
        hkdf = HKDF(
            algorithm=hashes.SHA256(),
            length=32,
            salt=None,
            info=_HKDF_INFO,
        )
        _derived_key = hkdf.derive(settings.jwt_secret_key.encode())
    return _derived_key


def build_document(
    ctx: SigningContext, party: str, ip: str | None, signed_at: str
) -> dict:
    is_employer = party == "employer"
    return {
        "platform": "Траектория",
        "law": "ФЗ-63 ст.5 ч.3",
        "signature_type": "НЭП",
        "terms_version": TERMS_VERSION,
        "job_id": ctx.job_id,
        "job_title": ctx.job_title,
        "job_description": ctx.job_description,
        "employer_id": ctx.employer_id,
        "employer_name": ctx.employer_name,
        "employer_email": ctx.employer_email,
        "student_id": ctx.student_id,
        "student_name": ctx.student_name,
        "student_email": ctx.student_email,
        "signing_party": party,
        "signer_name": ctx.employer_name if is_employer else ctx.student_name,
        "signer_email": ctx.employer_email if is_employer else ctx.student_email,
        "signed_at": signed_at,
        "ip": ip,
        "terms": TERMS_TEXT,
    }


def hash_document(doc: dict) -> str:
    canonical = json.dumps(doc, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()


def sign_hash(doc_hash: str) -> str:
    raw = hmac.digest(_signing_key(), doc_hash.encode(), "sha256")
    return urlsafe_b64encode(raw).decode()


def verify_signature(doc_hash: str, signature: str) -> bool:
    expected = sign_hash(doc_hash)
    return hmac.compare_digest(expected, signature)


def generate_otp() -> str:
    return str(secrets.randbelow(1_000_000)).zfill(6)
