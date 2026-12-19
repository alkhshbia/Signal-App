"""Production adapters for the Climate worker.

The adapters keep credentials server-side and use deterministic DHIS2 identifiers
as the idempotency boundary. DataStore holds bounded observation/evaluation and
operational records; Tracker holds the Signal and repeatable Climate evidence.
"""
from __future__ import annotations

import hashlib
import json
from threading import Lock
from typing import Any, Callable, Mapping
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from worker import NoDirectAlertPublisher, now_iso, stable_id


class DHIS2Client:
    def __init__(self, base_url: str, token: str, timeout: int = 30, opener: Callable[..., Any] | None = None):
        self.base_url = base_url.rstrip("/")
        self.token = token
        self.timeout = timeout
        self.opener = opener or urlopen

    def request(self, method: str, path: str, payload: Mapping[str, Any] | None = None) -> tuple[int, Any]:
        body = None if payload is None else json.dumps(payload, separators=(",", ":")).encode()
        request = Request(f"{self.base_url}{path}", data=body, method=method, headers={"Accept": "application/json", "Content-Type": "application/json", "User-Agent": "signal-management-climate-gateway/1.0", "Authorization": f"ApiToken {self.token}"})
        try:
            with self.opener(request, timeout=self.timeout) as response:
                raw = response.read()
                return response.status, json.loads(raw.decode()) if raw else {}
        except HTTPError as error:
            if error.code == 404:
                return 404, {}
            detail = error.read(600).decode("utf-8", errors="replace").replace("\n", " ")
            raise RuntimeError(f"dhis2-http-{error.code}:{detail}")


class DHIS2ObservationStore:
    """Durable bounded record store backed by DHIS2 DataStore.

    Records are namespaced by collection and key. The worker only writes bounded
    snapshots; deployment retention jobs may delete records whose expiresAt has
    passed. No provider credentials or raw provider bodies are accepted.
    """
    def __init__(self, client: DHIS2Client, namespace: str = "signal-management-climate", retention_days: int = 730):
        self.client = client
        self.namespace = namespace
        self.retention_days = max(1, int(retention_days))

    def _path(self, collection: str, key: str) -> str:
        if any(not part or "/" in part or ".." in part for part in (collection, key)):
            raise ValueError("invalid-datastore-key")
        return f"/api/dataStore/{self.namespace}/{collection}--{key}"

    def get_by_key(self, key: str) -> Mapping[str, Any] | None:
        for collection in ("observations", "evaluations", "publications"):
            value = self.get_record(collection, key)
            if value is not None:
                return value
        return None

    def get_record(self, collection: str, key: str) -> Mapping[str, Any] | None:
        status, value = self.client.request("GET", self._path(collection, key))
        return value if status == 200 else None

    def put(self, collection: str, key: str, value: Mapping[str, Any]) -> None:
        if any(secret in json.dumps(value).lower() for secret in ("private_key", "authorization", "access_token", "client_secret")):
            raise ValueError("secret-field-rejected")
        bounded = dict(value)
        bounded.setdefault("storedAt", now_iso())
        bounded.setdefault("retentionDays", self.retention_days)
        status, _ = self.client.request("PUT", self._path(collection, key), bounded)
        if status not in (200, 201):
            raise RuntimeError("datastore-write-failed")


# These defaults are the already-installed Signal Management metadata. Deployments
# may override them through environment variables without changing provider logic.
DEFAULT_IDS = {
    "program": "mmrtjwGq9pg", "tet": "Z4kiHnkDc4A", "intakeStage": "QyM8sh9D7wX",
    "climateStage": "cc2E25xz7nY", "keyAttribute": "cXPz4BaFh3H", "titleAttribute": "KsWKaz2EUUq",
    "stageAttribute": "q2Za77K7pWx", "methodAttribute": "wgu7QY4Uabv", "hazardAttribute": "opiKqvde4mb",
    "sourceAttribute": "XRnWNTMER2g", "originAttribute": "La0pVTQICyx", "externalRefAttribute": "bqwi0JdIQt8", "extIdAttribute": "iKzeNFoiEaW",
    "report": "LGfMN4QC5s2", "climateObservationId": "c9sVDTuuwPc", "climateSourceId": "cswywoc0xO9", "climateIndicatorId": "cyG4PMku5BH",
    "climateRuleId": "cJdOK8HtjPp", "climateRuleVersion": "cuWk1mmDqiN", "climatePeriod": "cGTOFqGIDGV", "climateValue": "cuvTp7huhc0",
    "climateUnit": "cVRAxPaUv4N", "climateQuality": "cmMeP4I1cPB", "climateSourceRevision": "cQUy9nFzYXl", "climateEvaluationId": "cKShjwJ6X0a",
    "climateExplanation": "cOaKz85dcjx", "climateCorrectionOf": "ch9ytXrVlvl",
}


def dhis_uid(*parts: Any) -> str:
    """Return a deterministic 11-character DHIS2-compatible UID."""
    alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ23456789"
    digest = hashlib.sha256("|".join(str(x or "") for x in parts).encode()).digest()
    value = int.from_bytes(digest, "big")
    chars = []
    for _ in range(11):
        value, index = divmod(value, len(alphabet))
        chars.append(alphabet[index])
    if chars[0] not in alphabet[:52]:
        chars[0] = alphabet[hashlib.sha256("|".join(str(x or "") for x in parts).encode()).digest()[0] % 52]
    return "".join(chars)


class DHIS2TrackerPublisher(NoDirectAlertPublisher):
    def __init__(self, client: DHIS2Client, store: DHIS2ObservationStore, ids: Mapping[str, str] | None = None):
        self.client = client
        self.store = store
        self.ids = {**DEFAULT_IDS, **(ids or {})}
        self._publication_lock = Lock()
        super().__init__(self)

    def _attrs(self, observation, rule, key):
        hazard = rule.get("hazard") or "NAT_FLOOD"
        return [
            {"attribute": self.ids["keyAttribute"], "value": key},
            {"attribute": self.ids["titleAttribute"], "value": rule.get("name") or f"Climate threshold: {rule.get('id', '')}"},
            {"attribute": self.ids["stageAttribute"], "value": "RAW"},
            {"attribute": self.ids["methodAttribute"], "value": "CONNECTOR"},
            {"attribute": self.ids["hazardAttribute"], "value": hazard},
            {"attribute": self.ids["sourceAttribute"], "value": "ENVIRONMENT"},
            {"attribute": self.ids["originAttribute"], "value": "CONNECTOR"},
            {"attribute": self.ids["externalRefAttribute"], "value": key},
            {"attribute": self.ids["extIdAttribute"], "value": key},
        ]

    def create_signal_with_evidence(self, envelope):
        with self._publication_lock:
            return self._create_signal_with_evidence(envelope)

    def reconcile_publication(self, key: str, tracked_entity: str, event: str) -> Mapping[str, Any]:
        record = {"id": f"publication-{key}", "trackedEntity": tracked_entity, "event": event, "idempotencyKey": key, "createdAt": now_iso(), "reconciled": True}
        self.store.put("publications", f"publication-{key}", record)
        return record

    def _create_signal_with_evidence(self, envelope):
        key = envelope["idempotencyKey"]
        existing = self.store.get_by_key(f"publication-{key}")
        if existing:
            return {"created": False, "idempotencyKey": key, "trackedEntity": existing.get("trackedEntity"), "event": existing.get("event")}
        signal = envelope["signal"]
        evidence = envelope["evidence"]
        tracked_entity = dhis_uid("tei", key)
        enrollment = dhis_uid("enrollment", key)
        intake_event = dhis_uid("intake", key)
        evidence_event = dhis_uid("climate-evidence", key)
        values = {
            "climateObservationId": evidence.get("observationId", ""), "climateSourceId": evidence.get("sourceId", ""),
            "climateIndicatorId": evidence.get("indicatorId", ""), "climateRuleId": evidence.get("ruleId", ""),
            "climateRuleVersion": evidence.get("ruleVersion", ""), "climatePeriod": evidence.get("period", ""),
            "catalogVersion": evidence.get("catalogVersion", ""),
            "climateValue": evidence.get("value", ""), "climateUnit": evidence.get("unit", ""),
            "climateQuality": evidence.get("qualityStatus", "accepted"), "climateSourceRevision": evidence.get("sourceRevision", ""),
            "climateEvaluationId": evidence.get("evaluationId", ""), "climateExplanation": evidence.get("explanation", ""),
            "climateCorrectionOf": evidence.get("correctionOf", ""),
        }
        data_values = [{"dataElement": self.ids[name], "value": str(value)} for name, value in values.items() if name in self.ids and value not in (None, "")]
        payload = {"trackedEntities": [{"trackedEntity": tracked_entity, "trackedEntityType": self.ids["tet"], "orgUnit": signal["orgUnit"], "attributes": self._attrs({"id": evidence.get("observationId")}, signal, key), "enrollments": [{"enrollment": enrollment, "program": self.ids["program"], "orgUnit": signal["orgUnit"], "status": "ACTIVE", "enrolledAt": now_iso(), "occurredAt": now_iso(), "events": [{"event": intake_event, "program": self.ids["program"], "programStage": self.ids["intakeStage"], "enrollment": enrollment, "orgUnit": signal["orgUnit"], "status": "COMPLETED", "occurredAt": now_iso(), "dataValues": [{"dataElement": self.ids["report"], "value": evidence.get("explanation", "Climate threshold evaluation")} ]}, {"event": evidence_event, "program": self.ids["program"], "programStage": self.ids["climateStage"], "enrollment": enrollment, "orgUnit": signal["orgUnit"], "status": "COMPLETED", "occurredAt": now_iso(), "dataValues": data_values}]}]}]}
        if "alert" in json.dumps(payload).lower():
            raise ValueError("tracker-payload-contains-alert")
        status, _ = self.client.request("POST", "/api/tracker?async=false&importStrategy=CREATE_AND_UPDATE", payload)
        if status not in (200, 201, 202):
            raise RuntimeError("tracker-write-failed")
        for attempt in range(2):
            try:
                self.reconcile_publication(key, tracked_entity, evidence_event)
                break
            except Exception:
                if attempt == 1:
                    raise RuntimeError("publication-ledger-reconciliation-required")
        return {"created": True, "idempotencyKey": key, "trackedEntity": tracked_entity, "event": evidence_event}

    def publish(self, observation, evaluation, rule, source):
        return self.create_signal_with_evidence({
            "idempotencyKey": stable_id("climate-signal", observation.get("id"), rule.get("id"), observation.get("sourceRevision", "")),
            "signal": {"orgUnit": observation.get("organisationUnitId"), "hazard": rule.get("hazard")},
            "evidence": {"observationId": observation.get("id"), "sourceId": source.get("id"), "indicatorId": observation.get("indicatorId"), "ruleId": rule.get("id"), "ruleVersion": rule.get("version", 1), "catalogVersion": source.get("catalogVersion") or rule.get("catalogVersion"), "period": observation.get("canonicalPeriod"), "value": observation.get("canonicalValue"), "unit": observation.get("canonicalUnit"), "qualityStatus": observation.get("qualityStatus"), "sourceRevision": observation.get("sourceRevision"), "evaluationId": evaluation.get("evaluationId"), "explanation": evaluation.get("explanation"), "correctionOf": observation.get("correctionOf")},
        })
