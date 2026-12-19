"""Secure Earth Engine gateway and complete bounded Climate contract API."""
from __future__ import annotations

import json
import os
import re
import uuid
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from google.auth.transport.requests import AuthorizedSession
from google.oauth2 import service_account
import ee

from adapters import DHIS2Client, DHIS2ObservationStore, DHIS2TrackerPublisher
from worker import MAX_RETRY_ATTEMPTS, ImportStateRepository, evaluate_observation, import_and_evaluate, now_iso, quarantine_record, replay_quarantine, retry_due, retry_schedule, safe_error, safe_payload_hash

EE_HOST = "https://earthengine.googleapis.com"
PROJECT = os.environ.get("EARTH_ENGINE_PROJECT", "")
PORT = int(os.environ.get("PORT", "8080"))
MAX_BODY = int(os.environ.get("MAX_BODY_BYTES", str(2 * 1024 * 1024)))
ALLOWED_METHODS = {"GET", "POST"}
DHIS2_BASE_URL = os.environ.get("DHIS2_BASE_URL", "").rstrip("/")
DHIS2_API_TOKEN = os.environ.get("DHIS2_API_TOKEN", "")
CLIMATE_PROVIDER_URL = os.environ.get("CLIMATE_PROVIDER_URL", "")
NAMESPACE = "signal-management-climate"
DHIS2_HEADERS = {"Accept": "application/json", "User-Agent": "signal-management-climate-gateway/1.0"}
CORRELATION_PATTERN = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")


class AuthenticationError(Exception):
    """Raised when the trusted DHIS2 caller context cannot be established."""


class AuthorizationError(Exception):
    """Raised when an authenticated caller lacks a Climate permission."""


PERMISSION_AUTHORITIES = {
    "view": {"F_CLIMATE_VIEW"},
    "configure": {"F_CLIMATE_CONFIGURE"},
    "import": {"F_CLIMATE_IMPORT"},
    "retry": {"F_CLIMATE_RETRY"},
    "cancel": {"F_CLIMATE_CANCEL"},
    "publish": {"F_CLIMATE_PUBLISH"},
    "evidence": {"F_CLIMATE_EVIDENCE"},
    "restore": {"F_CLIMATE_RESTORE"},
}
ADMIN_AUTHORITIES = {"F_CLIMATE_ADMIN", "M_DHIS2_ADMIN", "ALL"}


def permission_decision(context, action):
    authorities = set(context.get("authorities") or [])
    required = PERMISSION_AUTHORITIES.get(action)
    if required is None:
        return {"allowed": False, "action": action, "reason": "unknown-permission"}
    allowed = bool(authorities & (required | ADMIN_AUTHORITIES))
    return {
        "allowed": allowed,
        "action": action,
        "reason": "allowed" if allowed else "permission-denied",
    }


def require_permission(context, action):
    decision = permission_decision(context, action)
    if not decision["allowed"]:
        raise AuthorizationError("permission-denied")
    return decision


def scoped_organisation_units(context, policy):
    caller_units = set(context.get("organisationUnits") or [])
    policy_units = set(policy.get("permittedOrganisationUnits") or [])
    return caller_units & policy_units if policy_units else caller_units


def require_organisation_unit_scope(context, organisation_unit_id, policy, rule=None):
    allowed_units = scoped_organisation_units(context, policy)
    rule_units = set((rule or {}).get("organisationUnitScope") or [])
    if organisation_unit_id not in allowed_units:
        raise AuthorizationError("organisation-unit-scope-denied")
    if rule_units and organisation_unit_id not in rule_units:
        raise AuthorizationError("organisation-unit-scope-denied")
    return True


RULE_CONFIGURATION_FIELDS = (
    "operator",
    "threshold",
    "thresholdHigh",
    "minimumQuality",
    "minimumCompleteness",
    "createsSignal",
    "createsAlert",
    "organisationUnitScope",
    "version",
)


def verified_mapping(mapping):
    return (
        mapping.get("verified") is True
        or mapping.get("status") in {"verified", "active"}
        or mapping.get("reviewState") == "verified"
    )


def authoritative_rule(rule_id):
    rule = collection_item("rules", rule_id)
    if not rule:
        rules = collection_item("rules")
        rule = next((item for item in rules if item.get("id") == rule_id), None) if isinstance(rules, list) else None
    if not rule:
        raise ValueError("rule-not-found")
    return rule


def validate_client_rule(client_rule, stored_rule):
    for field in RULE_CONFIGURATION_FIELDS:
        if field in client_rule and client_rule[field] != stored_rule.get(field):
            raise ValueError("server-configuration-mismatch")
    if not stored_rule.get("enabled"):
        raise ValueError("rule-disabled")
    return stored_rule


POLICY_CONFIGURATION_FIELDS = (
    "enabled",
    "approvedRouteId",
    "permittedOrganisationUnits",
    "alertCreationAllowed",
    "alertEligibilityPolicy",
)


def validate_client_policy(client_policy, stored_policy):
    for field in POLICY_CONFIGURATION_FIELDS:
        if field in client_policy and client_policy[field] != stored_policy.get(field):
            raise ValueError("server-configuration-mismatch")
    return stored_policy


def validate_server_configuration(source, rule, policy, mappings, context, organisation_unit_id):
    if not source.get("enabled"):
        raise ValueError("source-disabled")
    if not source.get("routeId"):
        raise ValueError("approved-route-required")
    approved_route = policy.get("approvedRouteId")
    if approved_route and source.get("routeId") != approved_route:
        raise ValueError("approved-route-mismatch")
    if not rule.get("enabled"):
        raise ValueError("rule-disabled")
    require_organisation_unit_scope(context, organisation_unit_id, policy, rule)
    if not any(
        mapping.get("organisationUnitId") == organisation_unit_id
        and verified_mapping(mapping)
        for mapping in mappings
    ):
        raise AuthorizationError("verified-mapping-required")
    return True


def correlation_id(value=None):
    if value and CORRELATION_PATTERN.fullmatch(value):
        return value
    return str(uuid.uuid4())


def caller_from_dhis2(authorization):
    if not authorization or not authorization.startswith(("Bearer ", "ApiToken ")):
        raise AuthenticationError("authentication-required")
    if not DHIS2_BASE_URL:
        raise AuthenticationError("authentication-unavailable")
    request = Request(
        f"{DHIS2_BASE_URL}/api/me?fields=id,userCredentials[username,displayName,authorities],organisationUnits[id]",
        headers={**DHIS2_HEADERS, "Authorization": authorization},
    )
    try:
        with urlopen(request, timeout=10) as response:
            if response.status != 200:
                raise AuthenticationError("authentication-rejected")
            payload = json.loads(response.read(64 * 1024).decode("utf-8"))
    except AuthenticationError:
        raise
    except Exception as error:
        raise AuthenticationError("authentication-unavailable") from error
    if not isinstance(payload, dict) or not payload.get("id"):
        raise AuthenticationError("authentication-rejected")
    credentials = payload.get("userCredentials") or {}
    return {
        "id": payload["id"],
        "username": credentials.get("username"),
        "displayName": credentials.get("displayName"),
        "authorities": credentials.get("authorities") or [],
        "organisationUnits": [
            item.get("id") for item in payload.get("organisationUnits", [])
            if isinstance(item, dict) and item.get("id")
        ],
    }


def session():
    credentials_path = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")
    if not credentials_path or not PROJECT:
        raise RuntimeError("gateway-credentials-not-configured")
    credentials = service_account.Credentials.from_service_account_file(
        credentials_path, scopes=["https://www.googleapis.com/auth/earthengine"]
    )
    return AuthorizedSession(credentials)


def allowed_path(path):
    prefix = f"/v1/projects/{PROJECT}/"
    return path.startswith(prefix) and ".." not in path and "//" not in path


def datastore_get(key):
    if not DHIS2_BASE_URL or not DHIS2_API_TOKEN:
        raise RuntimeError("configuration-unavailable")
    request = Request(
        f"{DHIS2_BASE_URL}/api/dataStore/{NAMESPACE}/{key}",
        headers={**DHIS2_HEADERS, "Authorization": f"ApiToken {DHIS2_API_TOKEN}"},
    )
    with urlopen(request, timeout=20) as response:
        return json.loads(response.read(MAX_BODY).decode("utf-8"))


def collection_item(collection, item_id=None):
    data = datastore_get(collection)
    if item_id and isinstance(data, list):
        return next((item for item in data if item.get("id") == item_id), None)
    if item_id and isinstance(data, dict) and item_id in data:
        return data[item_id]
    if item_id:
        return datastore_get(item_id)
    if isinstance(data, dict) and "items" in data:
        return data["items"]
    return data


def make_adapters(source=None):
    if not DHIS2_BASE_URL or not DHIS2_API_TOKEN:
        raise RuntimeError("durable-store-not-configured")
    client = DHIS2Client(DHIS2_BASE_URL, DHIS2_API_TOKEN)
    retention = int((source or {}).get("retentionDays", 730))
    store = DHIS2ObservationStore(client, retention_days=retention)
    return store, DHIS2TrackerPublisher(client, store)


def load_policy():
    try:
        return collection_item("policy")
    except Exception:
        return collection_item("config")


def load_source_config(source_id, caller_context=None):
    source = collection_item("sources", source_id)
    if not source:
        raise ValueError("source-not-found")
    indicator = collection_item("indicators", source.get("indicatorId"))
    if not isinstance(indicator, dict):
        indicators = collection_item("indicators")
        indicator = next((item for item in indicators if item.get("sourceId") == source_id), None) if isinstance(indicators, list) else None
    if not indicator:
        raise ValueError("indicator-not-found")
    rules = collection_item("rules")
    rule = next((item for item in rules if item.get("enabled") and item.get("indicatorId") == indicator.get("id")), None) if isinstance(rules, list) else None
    if not rule:
        raise ValueError("rule-not-found")
    policy = load_policy()
    mappings = collection_item("mappings")
    if isinstance(mappings, dict):
        mappings = list(mappings.values())
    if caller_context is not None:
        if not source.get("enabled"):
            raise ValueError("source-disabled")
        if not source.get("routeId"):
            raise ValueError("approved-route-required")
        if policy.get("approvedRouteId") and source.get("routeId") != policy.get("approvedRouteId"):
            raise ValueError("approved-route-mismatch")
        if not rule.get("enabled"):
            raise ValueError("rule-disabled")
        allowed_units = scoped_organisation_units(caller_context, policy)
        rule_units = set(rule.get("organisationUnitScope") or [])
        mappings = [
            mapping for mapping in mappings
            if mapping.get("organisationUnitId") in allowed_units
            and (not rule_units or mapping.get("organisationUnitId") in rule_units)
            and verified_mapping(mapping)
        ]
        if not mappings:
            raise AuthorizationError("verified-mapping-required")
    return source, indicator, rule, policy, mappings


class ClimateHttpProvider:
    def fetch(self, request):
        if not CLIMATE_PROVIDER_URL:
            raise RuntimeError("provider-route-not-configured")
        body = json.dumps(request, separators=(",", ":")).encode("utf-8")
        http_request = Request(
            CLIMATE_PROVIDER_URL, data=body, method="POST",
            headers={"Content-Type": "application/json", "Accept": "application/json"},
        )
        with urlopen(http_request, timeout=60) as response:
            payload = json.loads(response.read(MAX_BODY).decode("utf-8"))
        if not isinstance(payload, dict) or not isinstance(payload.get("results"), list):
            raise RuntimeError("provider-invalid-response")
        return payload["results"]


class EarthEngineClimateProvider:
    """Compute genuine weekly CHIRPS values using the server-side EE credential."""
    def __init__(self):
        credentials_path = os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")
        if not credentials_path or not PROJECT:
            raise RuntimeError("gateway-credentials-not-configured")
        ee.Initialize(ee.ServiceAccountCredentials(None, credentials_path), project=PROJECT)

    @staticmethod
    def _period_dates(period):
        year, week = int(period[:4]), int(period[5:])
        start = date.fromisocalendar(year, week, 1)
        return start.isoformat(), (start + timedelta(days=7)).isoformat()

    def fetch(self, request):
        start, end = self._period_dates(request["period"])
        collection = (ee.ImageCollection(request["datasetId"])
                      .filterDate(start, end)
                      .select(request["band"]))
        count = int(collection.size().getInfo())
        if count == 0:
            return [{"sourceLocationId": location["sourceLocationId"], "value": None,
                     "qualityStatus": "missing", "completeness": 0,
                     "sourceRevision": f"{request['datasetId']}:{request['period']}"}
                    for location in request["locations"]]
        image = collection.sum()
        reducer = ee.Reducer.sum() if request.get("reducer") == "sum" else ee.Reducer.mean()
        output = []
        for location in request["locations"]:
            geometry = location.get("geometry")
            if not geometry:
                output.append({"sourceLocationId": location["sourceLocationId"], "value": None,
                               "qualityStatus": "rejected", "completeness": count / 7,
                               "sourceRevision": f"{request['datasetId']}:{request['period']}"})
                continue
            value = image.reduceRegion(reducer=reducer, geometry=ee.Geometry(geometry),
                                       scale=int(request["scaleMeters"]),
                                       crs=request.get("crs", "EPSG:4326"), maxPixels=100000000).get(request["band"])
            output.append({"sourceLocationId": location["sourceLocationId"],
                           "value": value.getInfo(), "qualityStatus": "accepted" if count == 7 else "stale",
                           "completeness": min(1, count / 7),
                           "sourceRevision": f"{request['datasetId']}:{request['period']}:{count}"})
        return output


class Handler(BaseHTTPRequestHandler):
    server_version = "ClimateEarthEngineGateway/1.2"

    def log_message(self, format, *args):
        print(
            "climate-ee-gateway",
            f"correlationId={getattr(self, 'request_correlation_id', 'unknown')}",
            format % args,
            flush=True,
        )

    def send_json(self, status, payload):
        body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header(
            "X-Correlation-ID",
            getattr(self, "request_correlation_id", correlation_id()),
        )
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def establish_request_context(self):
        self.request_correlation_id = correlation_id(
            self.headers.get("X-Correlation-ID")
        )
        self.caller_context = caller_from_dhis2(self.headers.get("Authorization"))
        return self.caller_context

    def authorize(self, action):
        return require_permission(self.caller_context, action)

    def read_body(self):
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > MAX_BODY:
            raise ValueError("request-too-large")
        return json.loads(self.rfile.read(length).decode("utf-8"))

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/health":
            self.send_json(200, {"status": "ready", "service": "climate-gateway"})
            return
        if parsed.path == "/climate/health":
            ready = bool(PROJECT and os.environ.get("GOOGLE_APPLICATION_CREDENTIALS") and DHIS2_BASE_URL and DHIS2_API_TOKEN and CLIMATE_PROVIDER_URL)
            self.send_json(200, {"state": "ready" if ready else "disabled", "checkedAt": now_iso(), "credentialConfigured": bool(os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")), "routeConfigured": bool(CLIMATE_PROVIDER_URL), "storageConfigured": bool(DHIS2_BASE_URL and DHIS2_API_TOKEN), "safeFailureCategory": None})
            return
        try:
            self.establish_request_context()
            if parsed.path.startswith("/climate/sources/") and parsed.path.endswith("/health"):
                self.authorize("view")
                self.source_health(parsed.path)
                return
            self.proxy()
        except AuthenticationError as error:
            self.send_json(401, {"error": "unauthorized", "category": str(error)})

        except AuthorizationError as error:
            self.send_json(403, {"error": "forbidden", "category": str(error)})

    def do_POST(self):
        parsed = urlparse(self.path)
        try:
            self.establish_request_context()
            if parsed.path == "/climate/provider":
                self.authorize("import")
                self.send_json(200, {"results": EarthEngineClimateProvider().fetch(self.read_body())})
            elif parsed.path == "/climate/imports":
                self.authorize("import")
                self.climate_import(self.read_body(), caller_context=self.caller_context)
            elif parsed.path.startswith("/climate/imports/") and parsed.path.endswith("/retry"):
                self.authorize("retry")
                self.climate_retry(parsed.path, caller_context=self.caller_context)
            elif parsed.path.startswith("/climate/imports/") and parsed.path.endswith("/cancel"):
                self.authorize("cancel")
                self.climate_cancel(parsed.path, caller_context=self.caller_context)
            elif parsed.path.startswith("/climate/quarantine/") and parsed.path.endswith("/replay"):
                self.authorize("restore")
                quarantine_id = parsed.path[len("/climate/quarantine/"):-len("/replay")].strip("/")
                store, _ = make_adapters()
                replayed = replay_quarantine(store, quarantine_id)
                self.send_json(202, {"quarantineId": quarantine_id, "importId": replayed.get("importId"), "status": replayed.get("status"), "replayedAt": replayed.get("replayedAt")})
            elif parsed.path == "/climate/evaluations":
                self.authorize("evidence")
                self.climate_evaluation(self.read_body(), caller_context=self.caller_context)
            elif parsed.path == "/climate/signals":
                self.authorize("publish")
                self.climate_signal(self.read_body(), caller_context=self.caller_context)
            else:
                self.proxy()
        except ValueError as error:
            self.send_json(400, {"error": "validation", "details": str(error)})
        except AuthenticationError as error:
            self.send_json(401, {"error": "unauthorized", "category": str(error)})
        except AuthorizationError as error:
            self.send_json(403, {"error": "forbidden", "category": str(error)})
        except Exception as error:
            print("climate-ee-gateway error", type(error).__name__, str(error)[:240], flush=True)
            self.send_json(503, safe_error("storage"))

    def source_health(self, path):
        source_id = path[len("/climate/sources/"):-len("/health")].strip("/")
        try:
            source = collection_item("sources", source_id)
            state = "ready" if source and source.get("enabled") and source.get("routeId") and CLIMATE_PROVIDER_URL else "disabled"
            self.send_json(200, {"sourceId": source_id, "state": state, "checkedAt": now_iso(), "lastSuccessfulImportAt": source.get("lastSuccessAt") if source else None, "safeFailureCategory": None, "credentialConfigured": bool(os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")), "routeConfigured": bool(source and source.get("routeId") and CLIMATE_PROVIDER_URL)})
        except Exception:
            self.send_json(200, {"sourceId": source_id, "state": "failed", "checkedAt": now_iso(), "lastSuccessfulImportAt": None, "safeFailureCategory": "storage", "credentialConfigured": bool(os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")), "routeConfigured": False})

    def climate_import(self, body, import_id=None, caller_context=None):
        source_id = body.get("sourceId")
        period = body.get("period")
        if not source_id or not period:
            raise ValueError("sourceId-and-period-required")
        source, indicator, rule, policy, mappings = load_source_config(source_id, caller_context)
        store, publisher = make_adapters(source)
        result = import_and_evaluate(source=source, indicator=indicator, rule=rule, policy=policy, mappings=mappings, period=period, provider=ClimateHttpProvider(), store=store, publisher=publisher, import_id=import_id)
        self.send_json(202, result.__dict__)

    def climate_retry(self, path, caller_context=None):
        import_id = path[len("/climate/imports/"):-len("/retry")].strip("/")
        store, _ = make_adapters()
        repository = ImportStateRepository(store)
        record = repository.get(import_id)
        if not record:
            raise ValueError("import-not-found")
        if record.get("state") == "cancelled":
            raise ValueError("import-cancelled")
        if record.get("state") not in {"failed", "partial"}:
            raise ValueError("import-not-retryable")
        if not retry_due(record):
            raise ValueError("retry-not-due")
        attempt = int(record.get("retryCount", 0)) + 1
        try:
            retry = retry_schedule(attempt, max_attempts=MAX_RETRY_ATTEMPTS)
        except ValueError as error:
            if str(error) == "retry-exhausted":
                item_id = (record.get("checkpoint") or {}).get("lastObservationId") or import_id
                dead_letter = quarantine_record(import_id, item_id, "retry-exhausted", attempt, safe_payload_hash({"sourceRevision": record.get("sourceRevision"), "itemId": item_id}))
                store.put("quarantines", dead_letter["id"], dead_letter)
            raise
        actor_id = caller_context.get("id") if caller_context else None
        repository.transition(import_id, "queued", actor_id=actor_id, retryCount=attempt, retry=retry, nextRetryAt=retry["nextRetryAt"], resumable=True)
        self.send_json(202, {"importId": import_id, "state": "queued", "retryCount": attempt, "nextRetryAt": retry["nextRetryAt"], "maxRetryAttempts": MAX_RETRY_ATTEMPTS})

    def climate_cancel(self, path, caller_context=None):
        import_id = path[len("/climate/imports/"):-len("/cancel")].strip("/")
        store, _ = make_adapters()
        repository = ImportStateRepository(store)
        record = repository.get(import_id)
        if not record:
            raise ValueError("import-not-found")
        if record.get("state") == "cancelled":
            self.send_json(200, {"importId": import_id, "state": "cancelled", "resumable": False})
            return
        actor_id = caller_context.get("id") if caller_context else None
        repository.transition(import_id, "cancelled", actor_id=actor_id, cancelled=True, resumable=False, completedAt=now_iso(), cancellationReason="requested")
        self.send_json(200, {"importId": import_id, "state": "cancelled", "resumable": False})

    def climate_evaluation(self, body, caller_context=None):
        observation = body.get("observation") or body
        rule = body.get("rule")
        if not observation.get("id") or not rule:
            raise ValueError("observation-and-rule-required")
        if caller_context is not None:
            stored_policy = load_policy()
            require_organisation_unit_scope(
                caller_context,
                observation.get("organisationUnitId"),
                stored_policy,
                rule,
            )
            stored_rule = authoritative_rule(rule.get("id"))
            rule = validate_client_rule(rule, stored_rule)
            source = collection_item("sources", observation.get("sourceId"))
            mappings = collection_item("mappings")
            if isinstance(mappings, dict):
                mappings = list(mappings.values())
            validate_server_configuration(
                source,
                rule,
                stored_policy,
                mappings,
                caller_context,
                observation.get("organisationUnitId"),
            )
        evaluation = evaluate_observation(observation, rule)
        store, _ = make_adapters()
        store.put("evaluations", evaluation["evaluationId"], evaluation)
        self.send_json(200, evaluation)

    def climate_signal(self, body, caller_context=None):
        observation, evaluation, rule, source = body.get("observation"), body.get("evaluation"), body.get("rule"), body.get("source")
        if not observation or not evaluation or not rule or not source:
            raise ValueError("observation-evaluation-rule-source-required")
        policy = load_policy() if caller_context is not None else (body.get("policy") or load_policy())
        if caller_context is not None:
            validate_client_policy(body.get("policy") or {}, policy)
            if observation.get("organisationUnitId"):
                require_organisation_unit_scope(
                    caller_context,
                    observation.get("organisationUnitId"),
                    policy,
                    rule,
                )
            stored_source = collection_item("sources", source.get("id"))
            stored_rule = authoritative_rule(rule.get("id"))
            stored_mappings = collection_item("mappings")
            if isinstance(stored_mappings, dict):
                stored_mappings = list(stored_mappings.values())
            rule = validate_client_rule(rule, stored_rule)
            source = stored_source
            store, publisher = make_adapters(source)
            stored_observation = store.get_record("observations", observation.get("id"))
            stored_evaluation = store.get_record("evaluations", evaluation.get("evaluationId"))
            if not stored_observation or not stored_evaluation:
                raise ValueError("publication-reference-not-found")
            if stored_observation.get("id") != observation.get("id") or stored_evaluation.get("evaluationId") != evaluation.get("evaluationId"):
                raise ValueError("publication-reference-mismatch")
            if stored_observation.get("sourceId") != source.get("id") or stored_evaluation.get("observationId") != stored_observation.get("id") or stored_evaluation.get("ruleId") != rule.get("id"):
                raise ValueError("publication-reference-mismatch")
            if stored_evaluation.get("ruleVersion") != rule.get("version", 1):
                raise ValueError("publication-version-mismatch")
            if stored_evaluation.get("matched") is not True:
                raise ValueError("evaluation-not-eligible")
            if stored_observation.get("qualityStatus") != rule.get("minimumQuality", "accepted") or float(stored_observation.get("completeness", 0)) < float(rule.get("minimumCompleteness", 0)):
                raise ValueError("observation-not-eligible")
            observation = stored_observation
            evaluation = stored_evaluation
            require_organisation_unit_scope(
                caller_context,
                observation.get("organisationUnitId"),
                policy,
                rule,
            )
            validate_server_configuration(
                source,
                rule,
                policy,
                stored_mappings,
                caller_context,
                observation.get("organisationUnitId"),
            )
        if rule.get("createsAlert") is True or policy.get("alertCreationAllowed") is True:
            raise ValueError("direct-alert-creation-prohibited")
        if caller_context is None:
            store, publisher = make_adapters(source)
        result = publisher.publish(observation, evaluation, rule, source)
        self.send_json(200, result)

    def proxy(self):
        parsed = urlparse(self.path)
        if self.command not in ALLOWED_METHODS:
            self.send_json(405, {"error": "method-not-allowed"})
            return
        if not allowed_path(parsed.path):
            self.send_json(403, {"error": "path-not-allowed"})
            return
        length = int(self.headers.get("Content-Length", "0"))
        if length > MAX_BODY:
            self.send_json(413, {"error": "request-too-large"})
            return
        body = self.rfile.read(length) if length else None
        try:
            response = session().request(self.command, f"{EE_HOST}{parsed.path}", data=body, headers={"Accept": self.headers.get("Accept", "application/json"), "Content-Type": self.headers.get("Content-Type", "application/json")}, timeout=(5, 60))
            content = response.content[:MAX_BODY]
            self.send_response(response.status_code)
            self.send_header("Content-Type", response.headers.get("Content-Type", "application/json"))
            self.send_header("Content-Length", str(len(content)))
            self.end_headers()
            self.wfile.write(content)
        except Exception:
            self.send_json(502, {"error": "provider-unavailable"})


if __name__ == "__main__":
    if not PROJECT:
        raise SystemExit("EARTH_ENGINE_PROJECT is required")
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
