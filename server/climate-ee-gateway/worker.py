"""Bounded Climate import and evaluation worker.

The worker deliberately separates provider computation, durable storage, and Tracker
publication behind small interfaces. Production wiring supplies those interfaces
with DHIS2/DataStore and the authenticated Earth Engine gateway; tests can use
in-memory implementations without secrets or network access.
"""
from __future__ import annotations

import hashlib
import json
import re
from threading import Lock
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Iterable, Mapping, Protocol

MAX_LOCATIONS = 500
MAX_RESULTS = 5000
MAX_RETRY_ATTEMPTS = 5
PERIOD_RE = re.compile(r"^\d{4}W(?:0[1-9]|[1-4]\d|5[0-3])$")


def now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def stable_id(prefix: str, *parts: Any) -> str:
    raw = "|".join("" if p is None else str(p) for p in parts).encode()
    return f"{prefix}-{hashlib.sha256(raw).hexdigest()[:32]}"


def safe_error(category: str, status: int | None = None) -> dict[str, Any]:
    return {"category": category, "status": status, "message": "Climate worker request failed. Review administrator diagnostics."}


def build_checkpoint(import_id: str, cursor: str | None, processed: int, total: int | None = None, cancelled: bool = False) -> dict[str, Any]:
    return {"importId": import_id, "cursor": cursor, "processed": processed, "total": total, "cancelled": cancelled, "resumable": bool(cursor) and not cancelled, "updatedAt": now_iso()}


def retry_schedule(attempt: int, base_delay_ms: int = 1000, max_delay_ms: int = 86400000, now: datetime | None = None, max_attempts: int = MAX_RETRY_ATTEMPTS) -> dict[str, Any]:
    next_attempt = max(1, int(attempt))
    if next_attempt > max_attempts:
        raise ValueError("retry-exhausted")
    delay_ms = min(max_delay_ms, base_delay_ms * (2 ** (next_attempt - 1)))
    scheduled_at = now or datetime.now(timezone.utc)
    return {"attempt": next_attempt, "delayMs": delay_ms, "nextRetryAt": (scheduled_at + timedelta(milliseconds=delay_ms)).replace(microsecond=0).isoformat().replace("+00:00", "Z")}


def retry_due(record: Mapping[str, Any], now: datetime | None = None) -> bool:
    value = record.get("nextRetryAt")
    if not value:
        return True
    scheduled = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    return (now or datetime.now(timezone.utc)) >= scheduled


def classify_failure(error: BaseException) -> str:
    message = str(error).lower()
    if isinstance(error, ValueError):
        return "validation"
    if "timeout" in message or "timed out" in message:
        return "provider-timeout"
    if "429" in message or "rate" in message:
        return "rate-limit"
    if "401" in message or "403" in message or "unauthor" in message or "forbidden" in message:
        return "authorization"
    if "storage" in message or "datastore" in message:
        return "storage"
    return "provider"


def quarantine_record(import_id: str, item_id: str, reason: str, attempt: int, payload_hash: str | None = None) -> dict[str, Any]:
    return {"id": stable_id("quarantine", import_id, item_id, attempt), "importId": import_id, "itemId": item_id, "reason": reason, "attempt": attempt, "payloadHash": payload_hash, "status": "dead-letter", "createdAt": now_iso()}


def safe_payload_hash(payload: Mapping[str, Any] | None) -> str | None:
    if payload is None:
        return None
    return hashlib.sha256(json.dumps(dict(payload), sort_keys=True, separators=(",", ":"), default=str).encode()).hexdigest()


def quarantine_summary(records: Iterable[Mapping[str, Any]], limit: int = 50) -> list[dict[str, Any]]:
    return [
        {key: record.get(key) for key in ("id", "importId", "itemId", "reason", "attempt", "payloadHash", "status", "createdAt", "replayedAt")}
        for record in list(records)[:max(1, min(int(limit), 50))]
    ]


def replay_quarantine(store: Store, quarantine_id: str) -> Mapping[str, Any]:
    record = store.get_record("quarantines", quarantine_id)
    if not record:
        raise ValueError("quarantine-not-found")
    if record.get("replayedAt"):
        return record
    import_id = record.get("importId")
    repository = ImportStateRepository(store)
    import_record = repository.get(import_id)
    if not import_record:
        raise ValueError("import-not-found")
    if import_record.get("state") not in {"failed", "partial"}:
        raise ValueError("import-not-replayable")
    repository.transition(import_id, "queued", replayOf=quarantine_id, resumable=True)
    updated = {**record, "replayedAt": now_iso(), "status": "replayed"}
    store.put("quarantines", quarantine_id, updated)
    return updated


def build_chirps_request(source: Mapping[str, Any], indicator: Mapping[str, Any], mappings: list[Mapping[str, Any]], period: str) -> dict[str, Any]:
    """Build a bounded, provider-neutral request for weekly CHIRPS reduction."""
    if not PERIOD_RE.match(period):
        raise ValueError("period must use ISO week format YYYYWW##")
    if not source.get("datasetId") or not indicator.get("band"):
        raise ValueError("datasetId and band are required")
    if source.get("enabled") is not True:
        raise ValueError("source-disabled")
    if len(mappings) == 0 or len(mappings) > MAX_LOCATIONS:
        raise ValueError("mapping-count-out-of-range")
    if source.get("geometryMode", "organisationUnit") != "organisationUnit":
        raise ValueError("unsupported-geometry-mode")
    return {
        "projectId": source.get("projectId"),
        "datasetId": source["datasetId"],
        "datasetVersion": source.get("datasetVersion"),
        "band": indicator["band"],
        "providerUnit": indicator.get("sourceUnit", "mm/d"),
        "canonicalUnit": indicator.get("canonicalUnit", indicator.get("unit", "mm")),
        "period": period,
        "temporalResolution": indicator.get("temporalResolution", "weekly"),
        "reducer": indicator.get("reducer", "sum"),
        "scaleMeters": int(indicator.get("scaleMeters", source.get("scaleMeters", 5566))),
        "crs": indicator.get("crs", source.get("crs", "EPSG:4326")),
        "geometryMode": "organisationUnit",
        "locations": [
            {"sourceLocationId": m["sourceLocationId"], "organisationUnitId": m["organisationUnitId"],
             "geometry": m.get("geometry"), "geometryRevision": m.get("geometryRevision")}
            for m in mappings
        ],
    }


def normalize_results(results: Iterable[Mapping[str, Any]], request: Mapping[str, Any], source: Mapping[str, Any], indicator: Mapping[str, Any]) -> list[dict[str, Any]]:
    output: list[dict[str, Any]] = []
    if not isinstance(results, Iterable):
        raise ValueError("provider-results-not-iterable")
    for result in list(results)[: MAX_RESULTS + 1]:
        if len(output) >= MAX_RESULTS:
            raise ValueError("result-limit-exceeded")
        location = next((x for x in request["locations"] if x["sourceLocationId"] == result.get("sourceLocationId")), None)
        if not location:
            continue
        value = result.get("value")
        quality = result.get("qualityStatus", "accepted")
        if value is not None:
            value = float(value)
        observation_id = stable_id("obs", source.get("id"), indicator.get("id"), location["organisationUnitId"], request["period"], result.get("sourceRevision", ""))
        output.append({
            "id": observation_id,
            "sourceId": source["id"], "indicatorId": indicator["id"],
            "sourceLocationId": location["sourceLocationId"], "organisationUnitId": location["organisationUnitId"],
            "canonicalPeriod": request["period"], "canonicalValue": value,
            "canonicalUnit": indicator.get("canonicalUnit", indicator.get("unit", "mm")),
            "qualityStatus": quality, "sourceRevision": result.get("sourceRevision", ""),
            "completeness": float(result.get("completeness", 1)),
            "geometryRevision": location.get("geometryRevision"),
            "receivedAt": now_iso(),
        })
    return output


def evaluate_observation(observation: Mapping[str, Any], rule: Mapping[str, Any]) -> dict[str, Any]:
    value = observation.get("canonicalValue")
    threshold = float(rule.get("threshold"))
    minimum = float(rule.get("minimumCompleteness", 0))
    quality_ok = observation.get("qualityStatus") == rule.get("minimumQuality", "accepted")
    complete = float(observation.get("completeness", 0)) >= minimum
    matched = value is not None and quality_ok and complete and _compare(float(value), rule.get("operator", ">="), threshold)
    evaluation_id = stable_id("eval", observation.get("id"), rule.get("id"), rule.get("version", 1), observation.get("sourceRevision", ""))
    return {"evaluationId": evaluation_id, "observationId": observation.get("id"), "ruleId": rule.get("id"),
            "ruleVersion": rule.get("version", 1), "canonicalPeriod": observation.get("canonicalPeriod"),
            "matched": matched, "threshold": threshold, "operator": rule.get("operator", ">="),
            "explanation": f"{observation.get('canonicalValue')} {rule.get('operator', '>=')} {threshold} {observation.get('canonicalUnit', '')}" if value is not None else "Observation has no usable value.",
            "createdAt": now_iso()}


def _compare(value: float, operator: str, threshold: float) -> bool:
    return {">=": value >= threshold, ">": value > threshold, "<=": value <= threshold, "<": value < threshold, "=": value == threshold}.get(operator, False)


class Provider(Protocol):
    def fetch(self, request: Mapping[str, Any]) -> list[Mapping[str, Any]]: ...


class Store(Protocol):
    def get_by_key(self, key: str) -> Mapping[str, Any] | None: ...
    def get_record(self, collection: str, key: str) -> Mapping[str, Any] | None: ...
    def put(self, collection: str, key: str, value: Mapping[str, Any]) -> None: ...


class Publisher(Protocol):
    def publish(self, observation: Mapping[str, Any], evaluation: Mapping[str, Any], rule: Mapping[str, Any], source: Mapping[str, Any]) -> Mapping[str, Any]: ...


@dataclass
class WorkerResult:
    import_id: str
    state: str
    accepted: int = 0
    duplicates: int = 0
    rejected: int = 0
    unmapped: int = 0
    signals_created: int = 0
    checkpoint: str | None = None
    safe_failure_category: str | None = None


IMPORT_STATES = {"queued", "running", "complete", "failed", "partial", "cancelled"}
IMPORT_TRANSITIONS = {
    "queued": {"running", "cancelled"},
    "running": {"complete", "failed", "partial", "cancelled"},
    "partial": {"queued", "cancelled"},
    "failed": {"queued", "cancelled"},
    "complete": set(),
    "cancelled": set(),
}


class ImportStateRepository:
    """Validated import lifecycle backed by a durable Store implementation."""

    def __init__(self, store: Store):
        self.store = store
        self._lock = Lock()

    def get(self, import_id: str) -> Mapping[str, Any] | None:
        return self.store.get_record("imports", import_id)

    def is_cancelled(self, import_id: str) -> bool:
        record = self.get(import_id)
        return bool(record and record.get("state") == "cancelled")

    def create(self, import_id: str, *, actor_id: str | None = None,
               source_revision: str | None = None, rule_version: Any = None,
               catalog_version: str | None = None, correlation_id: str | None = None) -> Mapping[str, Any]:
        with self._lock:
            if self.get(import_id):
                raise ValueError("import-already-exists")
            record = {
                "id": import_id, "state": "queued", "version": 1,
                "actorId": actor_id, "sourceRevision": source_revision,
                "ruleVersion": rule_version, "catalogVersion": catalog_version,
                "correlationId": correlation_id, "createdAt": now_iso(),
            }
            self.store.put("imports", import_id, record)
            return record

    def transition(self, import_id: str, target: str, *, expected_version: int | None = None,
                   actor_id: str | None = None, source_revision: str | None = None,
                   rule_version: Any = None, catalog_version: str | None = None,
                   correlation_id: str | None = None, **updates: Any) -> Mapping[str, Any]:
        if target not in IMPORT_STATES:
            raise ValueError("invalid-import-state")
        with self._lock:
            current = self.get(import_id)
            if not current:
                raise ValueError("import-not-found")
            current_version = int(current.get("version", 1))
            if expected_version is not None and current_version != expected_version:
                raise ValueError("import-version-conflict")
            if target != current.get("state") and target not in IMPORT_TRANSITIONS.get(current.get("state"), set()):
                raise ValueError("invalid-import-transition")
            record = {**current, **updates, "state": target, "version": current_version + 1, "updatedAt": now_iso()}
            for key, value in (("actorId", actor_id), ("sourceRevision", source_revision),
                               ("ruleVersion", rule_version), ("catalogVersion", catalog_version),
                               ("correlationId", correlation_id)):
                if value is not None:
                    record[key] = value
            self.store.put("imports", import_id, record)
            return record


def validate_configuration(policy: Mapping[str, Any], source: Mapping[str, Any], indicator: Mapping[str, Any], rule: Mapping[str, Any], mappings: list[Mapping[str, Any]]) -> None:
    if policy.get("externalServicesEnabled") is not True:
        raise ValueError("external-services-disabled")
    if policy.get("signalCreationDefault") is not True:
        raise ValueError("signal-creation-disabled")
    if not source.get("enabled") or source.get("routeId") not in policy.get("approvedRouteIds", []):
        raise ValueError("source-route-not-approved")
    if not source.get("datasetId") or not indicator.get("band") or not rule.get("enabled"):
        raise ValueError("incomplete-climate-configuration")
    scoped = set(rule.get("organisationUnitScope", []))
    usable = [m for m in mappings if m.get("reviewState") == "verified" and m.get("organisationUnitId") in scoped]
    if not usable:
        raise ValueError("no-verified-mapping-in-rule-scope")
    if rule.get("createsAlert") is True or policy.get("alertCreationAllowed") is True:
        raise ValueError("direct-alert-creation-prohibited")


def import_and_evaluate(*, source: Mapping[str, Any], indicator: Mapping[str, Any], rule: Mapping[str, Any], policy: Mapping[str, Any], mappings: list[Mapping[str, Any]], period: str, provider: Provider, store: Store, publisher: Publisher | None = None, import_id: str | None = None, actor_id: str | None = None, correlation_id: str | None = None) -> WorkerResult:
    validate_configuration(policy, source, indicator, rule, mappings)
    scoped = [m for m in mappings if m.get("reviewState") == "verified" and m.get("organisationUnitId") in set(rule.get("organisationUnitScope", []))]
    request = build_chirps_request(source, indicator, scoped, period)
    run_id = import_id or stable_id("import", source.get("id"), period, source.get("datasetVersion", ""))
    repository = ImportStateRepository(store)
    existing = repository.get(run_id)
    if not existing:
        repository.create(run_id, actor_id=actor_id, source_revision=source.get("sourceRevision") or source.get("datasetVersion"), rule_version=rule.get("version"), catalog_version=indicator.get("catalogVersion"), correlation_id=correlation_id)
        repository.transition(run_id, "running", actor_id=actor_id, correlation_id=correlation_id, sourceId=source.get("id"), period=period, startedAt=now_iso())
    elif existing.get("state") not in {"complete", "failed", "partial"}:
        raise ValueError("import-not-runnable")
    elif existing.get("state") in {"failed", "partial"}:
        repository.transition(run_id, "queued", actor_id=actor_id, correlation_id=correlation_id)
        repository.transition(run_id, "running", actor_id=actor_id, correlation_id=correlation_id, startedAt=now_iso())
    track_checkpoint = not existing or existing.get("state") != "complete"
    accepted = duplicates = signals = 0
    checkpoint = {"processed": 0, "lastObservationId": None, "sourceRevision": source.get("sourceRevision") or source.get("datasetVersion")}
    try:
        if repository.is_cancelled(run_id):
            return WorkerResult(run_id, "cancelled", checkpoint=checkpoint["lastObservationId"])
        observations = normalize_results(provider.fetch(request), request, source, indicator)
        for observation in observations:
            if repository.is_cancelled(run_id):
                return WorkerResult(run_id, "cancelled", accepted=accepted, duplicates=duplicates, signals_created=signals, checkpoint=checkpoint["lastObservationId"])
            existing = store.get_by_key(observation["id"])
            if existing:
                duplicates += 1
                checkpoint = {"processed": accepted + duplicates, "lastObservationId": observation["id"], "sourceRevision": observation.get("sourceRevision")}
                if track_checkpoint:
                    repository.transition(run_id, "running", actor_id=actor_id, correlation_id=correlation_id, checkpoint=checkpoint, processed=checkpoint["processed"], accepted=accepted, duplicates=duplicates)
                continue
            store.put("observations", observation["id"], observation)
            evaluation = evaluate_observation(observation, rule)
            store.put("evaluations", evaluation["evaluationId"], evaluation)
            accepted += 1
            checkpoint = {"processed": accepted + duplicates, "lastObservationId": observation["id"], "sourceRevision": observation.get("sourceRevision")}
            if track_checkpoint:
                repository.transition(run_id, "running", actor_id=actor_id, correlation_id=correlation_id, checkpoint=checkpoint, processed=checkpoint["processed"], accepted=accepted, duplicates=duplicates, signalsCreated=signals)
            if evaluation["matched"] and publisher:
                result = publisher.publish(observation, evaluation, rule, source)
                signals += int(bool(result.get("created")))
        result = WorkerResult(run_id, "complete", accepted=accepted, duplicates=duplicates, signals_created=signals)
        repository.transition(run_id, result.state, actor_id=actor_id, correlation_id=correlation_id, accepted=accepted, duplicates=duplicates, signalsCreated=signals, completedAt=now_iso(), checkpoint=checkpoint, resumable=False)
        return result
    except ValueError as exc:
        category = str(exc) if str(exc) in {"result-limit-exceeded", "provider-results-not-iterable"} else "validation"
        retry = retry_schedule(1)
        repository.transition(run_id, "failed", actor_id=actor_id, correlation_id=correlation_id, safeFailureCategory=category, retryCount=0, nextRetryAt=retry["nextRetryAt"], completedAt=now_iso(), resumable=False)
        return WorkerResult(run_id, "failed", safe_failure_category=category)
    except Exception as error:
        print("climate-worker error", type(error).__name__, str(error)[:240], flush=True)
        category = classify_failure(error)
        retry = retry_schedule(1)
        repository.transition(run_id, "partial", actor_id=actor_id, correlation_id=correlation_id, safeFailureCategory=category, retryCount=0, nextRetryAt=retry["nextRetryAt"], completedAt=now_iso(), checkpoint=checkpoint, processed=checkpoint["processed"], accepted=accepted, duplicates=duplicates, signalsCreated=signals, resumable=True)
        return WorkerResult(run_id, "partial", checkpoint=checkpoint["lastObservationId"] or "provider", safe_failure_category=category)


class NoDirectAlertPublisher:
    """Tracker adapter contract: implementation must create Signal + evidence only."""
    def __init__(self, tracker_client: Any): self.tracker_client = tracker_client
    def publish(self, observation: Mapping[str, Any], evaluation: Mapping[str, Any], rule: Mapping[str, Any], source: Mapping[str, Any]) -> Mapping[str, Any]:
        key = stable_id("climate-signal", observation.get("id"), rule.get("id"), observation.get("sourceRevision", ""))
        envelope = {"idempotencyKey": key, "signal": {"source": "ENVIRONMENT", "origin": "CONNECTOR", "hazard": rule.get("hazard"), "orgUnit": observation.get("organisationUnitId"), "externalRef": key},
                    "evidence": {"observationId": observation.get("id"), "sourceId": source.get("id"), "indicatorId": observation.get("indicatorId"), "ruleId": rule.get("id"), "ruleVersion": rule.get("version", 1), "period": observation.get("canonicalPeriod"), "value": observation.get("canonicalValue"), "unit": observation.get("canonicalUnit"), "evaluationId": evaluation.get("evaluationId"), "explanation": evaluation.get("explanation")},
                    "writeMode": "create-if-absent", "correctionMode": "append-linked-evidence"}
        if "alert" in json.dumps(envelope).lower():
            raise ValueError("publisher-envelope-contains-alert")
        return self.tracker_client.create_signal_with_evidence(envelope)
