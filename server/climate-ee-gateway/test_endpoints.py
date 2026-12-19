import sys
import unittest
import importlib.util
import json
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))

SERVER_PATH = Path(__file__).with_name("server.py")
SPEC = importlib.util.spec_from_file_location("climate_gateway_server", SERVER_PATH)
server = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(server)


class FakeStore:
    def __init__(self): self.records = {}
    def get_record(self, collection, key): return self.records.get((collection, key))
    def put(self, collection, key, value): self.records[(collection, key)] = dict(value)


class FakePublisher:
    def publish(self, observation, evaluation, rule, source):
        return {"created": True, "idempotencyKey": "climate-signal-test"}


class FakeResponse:
    def __init__(self, payload, status=200):
        self.payload = payload
        self.status = status

    def __enter__(self): return self
    def __exit__(self, *_args): return False
    def read(self, _limit): return json.dumps(self.payload).encode("utf-8")


class EndpointTests(unittest.TestCase):
    def setUp(self):
        self.handler = server.Handler.__new__(server.Handler)
        self.responses = []
        self.handler.send_json = lambda status, payload: self.responses.append((status, payload))

    def test_missing_authentication_is_rejected(self):
        with self.assertRaisesRegex(server.AuthenticationError, "authentication-required"):
            server.caller_from_dhis2(None)

    def test_invalid_authentication_scheme_is_rejected(self):
        with self.assertRaisesRegex(server.AuthenticationError, "authentication-required"):
            server.caller_from_dhis2("Basic not-a-dhis2-token")

    def test_valid_dhis2_context_is_normalized(self):
        payload = {
            "id": "user-1",
            "userCredentials": {
                "username": "operator",
                "displayName": "Climate Operator",
                "authorities": ["F_CLIMATE_VIEW"],
            },
            "organisationUnits": [{"id": "ou-1"}, {"id": "ou-2"}],
        }
        with patch.object(server, "DHIS2_BASE_URL", "https://dhis2.example"), patch.object(server, "urlopen", return_value=FakeResponse(payload)):
            context = server.caller_from_dhis2("Bearer caller-token")
        self.assertEqual(context, {
            "id": "user-1",
            "username": "operator",
            "displayName": "Climate Operator",
            "authorities": ["F_CLIMATE_VIEW"],
            "organisationUnits": ["ou-1", "ou-2"],
        })

    def test_context_establishment_assigns_correlation_id(self):
        self.handler.headers = {
            "Authorization": "Bearer caller-token",
            "X-Correlation-ID": "climate-test-1",
        }
        with patch.object(server, "caller_from_dhis2", return_value={"id": "user-1"}):
            context = server.Handler.establish_request_context(self.handler)
        self.assertEqual(context["id"], "user-1")
        self.assertEqual(self.handler.request_correlation_id, "climate-test-1")

    def test_permission_matrix_separates_view_and_import(self):
        viewer = {"id": "viewer", "authorities": ["F_CLIMATE_VIEW"]}
        self.assertTrue(server.permission_decision(viewer, "view")["allowed"])
        self.assertFalse(server.permission_decision(viewer, "import")["allowed"])
        with self.assertRaisesRegex(server.AuthorizationError, "permission-denied"):
            server.require_permission(viewer, "import")

    def test_climate_admin_can_use_defined_actions_without_authority_leak(self):
        admin = {"id": "admin", "authorities": ["F_CLIMATE_ADMIN"]}
        for action in server.PERMISSION_AUTHORITIES:
            self.assertTrue(server.permission_decision(admin, action)["allowed"])
        decision = server.permission_decision({"id": "user", "authorities": []}, "publish")
        self.assertEqual(decision, {"allowed": False, "action": "publish", "reason": "permission-denied"})

    def test_scope_is_intersection_of_caller_policy_and_rule(self):
        context = {"organisationUnits": ["ou-1", "ou-2"]}
        policy = {"permittedOrganisationUnits": ["ou-2", "ou-3"]}
        self.assertEqual(server.scoped_organisation_units(context, policy), {"ou-2"})
        self.assertTrue(server.require_organisation_unit_scope(context, "ou-2", policy, {"organisationUnitScope": ["ou-2"]}))
        with self.assertRaisesRegex(server.AuthorizationError, "organisation-unit-scope-denied"):
            server.require_organisation_unit_scope(context, "ou-1", policy)
        with self.assertRaisesRegex(server.AuthorizationError, "organisation-unit-scope-denied"):
            server.require_organisation_unit_scope(context, "ou-2", policy, {"organisationUnitScope": ["ou-3"]})

    def test_import_configuration_filters_mappings_to_caller_scope(self):
        context = {"organisationUnits": ["ou-1", "ou-2"]}
        policy = {"permittedOrganisationUnits": ["ou-2", "ou-3"], "approvedRouteId": "route-1"}
        records = {
            "sources": {"id": "source-1", "indicatorId": "indicator-1", "enabled": True, "routeId": "route-1"},
            "indicators": {"id": "indicator-1"},
            "rules": [{"id": "rule-1", "enabled": True, "indicatorId": "indicator-1", "organisationUnitScope": ["ou-2"]}],
            "mappings": [{"id": "m1", "organisationUnitId": "ou-1", "verified": True}, {"id": "m2", "organisationUnitId": "ou-2", "verified": True}],
        }
        with patch.object(server, "load_policy", return_value=policy), patch.object(server, "collection_item", side_effect=lambda key, item_id=None: records[key]):
            result = server.load_source_config("source-1", context)
        self.assertEqual([mapping["id"] for mapping in result[-1]], ["m2"])

    def test_out_of_scope_evaluation_and_publication_are_rejected(self):
        context = {"organisationUnits": ["ou-1"]}
        policy = {"permittedOrganisationUnits": ["ou-1"]}
        observation = {"id": "obs-1", "organisationUnitId": "ou-other", "canonicalValue": 1, "canonicalUnit": "mm", "qualityStatus": "accepted", "completeness": 1, "canonicalPeriod": "2026W51"}
        rule = {"id": "rule-1", "threshold": 1, "operator": ">=", "minimumQuality": "accepted", "minimumCompleteness": 0.9, "organisationUnitScope": ["ou-other"]}
        with patch.object(server, "load_policy", return_value=policy):
            with self.assertRaisesRegex(server.AuthorizationError, "organisation-unit-scope-denied"):
                server.Handler.climate_evaluation(self.handler, {"observation": observation, "rule": rule}, caller_context=context)
            with self.assertRaisesRegex(server.AuthorizationError, "organisation-unit-scope-denied"):
                server.Handler.climate_signal(self.handler, {"observation": observation, "evaluation": {"evaluationId": "eval-1"}, "rule": {**rule, "createsAlert": False}, "source": {"id": "source-1"}}, caller_context=context)

    def test_authenticated_publication_requires_server_owned_eligible_references(self):
        context = {"organisationUnits": ["ou-1"]}
        policy = {"permittedOrganisationUnits": ["ou-1"], "approvedRouteId": "route-1", "alertCreationAllowed": False}
        source = {"id": "source-1", "enabled": True, "routeId": "route-1"}
        rule = {"id": "rule-1", "version": 1, "enabled": True, "threshold": 120, "operator": ">=", "minimumQuality": "accepted", "minimumCompleteness": 0.9, "organisationUnitScope": ["ou-1"], "createsAlert": False}
        observation = {"id": "obs-1", "sourceId": "source-1", "organisationUnitId": "ou-1", "qualityStatus": "accepted", "completeness": 1, "canonicalPeriod": "2026W51", "canonicalValue": 125}
        evaluation = {"evaluationId": "eval-1", "observationId": "obs-1", "ruleId": "rule-1", "ruleVersion": 1, "matched": False}
        store = FakeStore(); store.records[("observations", "obs-1")] = observation; store.records[("evaluations", "eval-1")] = evaluation
        records = {"sources": source, "mappings": [{"organisationUnitId": "ou-1", "verified": True}]}
        body = {"observation": {"id": "obs-1"}, "evaluation": {"evaluationId": "eval-1"}, "rule": rule, "source": {"id": "source-1"}}
        with patch.object(server, "load_policy", return_value=policy), patch.object(server, "collection_item", side_effect=lambda key, item_id=None: records[key]), patch.object(server, "authoritative_rule", return_value=rule), patch.object(server, "make_adapters", return_value=(store, FakePublisher())):
            with self.assertRaisesRegex(ValueError, "evaluation-not-eligible"):
                server.Handler.climate_signal(self.handler, body, caller_context=context)
            store.records.pop(("evaluations", "eval-1"))
            with self.assertRaisesRegex(ValueError, "reference-not-found"):
                server.Handler.climate_signal(self.handler, body, caller_context=context)

    def test_client_configuration_tampering_is_rejected(self):
        stored_rule = {"id": "rule-1", "enabled": True, "threshold": 120, "operator": ">=", "createsAlert": False}
        with self.assertRaisesRegex(ValueError, "server-configuration-mismatch"):
            server.validate_client_rule({"id": "rule-1", "threshold": 999}, stored_rule)
        with self.assertRaisesRegex(ValueError, "server-configuration-mismatch"):
            server.validate_client_policy({"approvedRouteId": "attacker-route"}, {"approvedRouteId": "route-1"})

    def test_unverified_mapping_blocks_authenticated_configuration(self):
        context = {"organisationUnits": ["ou-1"]}
        source = {"enabled": True, "routeId": "route-1"}
        rule = {"enabled": True, "organisationUnitScope": ["ou-1"]}
        policy = {"permittedOrganisationUnits": ["ou-1"], "approvedRouteId": "route-1"}
        with self.assertRaisesRegex(server.AuthorizationError, "verified-mapping-required"):
            server.validate_server_configuration(source, rule, policy, [{"organisationUnitId": "ou-1", "verified": False}], context, "ou-1")

    def test_evaluation_endpoint_contract(self):
        store = FakeStore()
        with patch.object(server, "make_adapters", return_value=(store, FakePublisher())):
            server.Handler.climate_evaluation(self.handler, {"observation": {"id": "obs-1", "canonicalValue": 125, "canonicalUnit": "mm", "qualityStatus": "accepted", "completeness": 1, "canonicalPeriod": "2026W51"}, "rule": {"id": "rule-1", "version": 1, "threshold": 120, "operator": ">=", "minimumQuality": "accepted", "minimumCompleteness": 0.9}})
        self.assertEqual(self.responses[0][0], 200)
        self.assertTrue(self.responses[0][1]["matched"])
        self.assertTrue(any(key[0] == "evaluations" for key in store.records))

    def test_signal_endpoint_rejects_direct_alert(self):
        body = {"observation": {"id": "obs-1"}, "evaluation": {"evaluationId": "eval-1"}, "rule": {"id": "rule-1", "createsAlert": True}, "source": {"id": "source-1"}, "policy": {"alertCreationAllowed": False}}
        with self.assertRaisesRegex(ValueError, "direct-alert"):
            server.Handler.climate_signal(self.handler, body)

    def test_signal_endpoint_publishes_without_alert(self):
        body = {"observation": {"id": "obs-1"}, "evaluation": {"evaluationId": "eval-1"}, "rule": {"id": "rule-1", "createsAlert": False}, "source": {"id": "source-1"}, "policy": {"alertCreationAllowed": False}}
        with patch.object(server, "make_adapters", return_value=(FakeStore(), FakePublisher())):
            server.Handler.climate_signal(self.handler, body)
        self.assertEqual(self.responses[0], (200, {"created": True, "idempotencyKey": "climate-signal-test"}))

    def test_cancel_endpoint_marks_import_cancelled(self):
        store = FakeStore(); store.records[("imports", "import-1")] = {"id": "import-1", "state": "running"}
        with patch.object(server, "make_adapters", return_value=(store, FakePublisher())):
            server.Handler.climate_cancel(self.handler, "/climate/imports/import-1/cancel")
        self.assertEqual(store.records[("imports", "import-1")]["state"], "cancelled")
        self.assertEqual(self.responses[0][1]["resumable"], False)

    def test_retry_endpoint_schedules_due_attempt_without_running_import(self):
        store = FakeStore(); store.records[("imports", "import-1")] = {"id": "import-1", "sourceId": "source-1", "period": "2026W51", "state": "failed", "retryCount": 0, "nextRetryAt": "2020-01-01T00:00:00Z"}
        with patch.object(server, "make_adapters", return_value=(store, FakePublisher())):
            server.Handler.climate_retry(self.handler, "/climate/imports/import-1/retry")
        self.assertEqual(self.responses[0][0], 202)
        self.assertEqual(self.responses[0][1]["state"], "queued")
        self.assertEqual(store.records[("imports", "import-1")]["retryCount"], 1)
        self.assertIn("nextRetryAt", store.records[("imports", "import-1")])

    def test_retry_exhaustion_creates_opaque_dead_letter(self):
        store = FakeStore(); store.records[("imports", "import-1")] = {"id": "import-1", "sourceId": "source-1", "period": "2026W51", "state": "failed", "retryCount": 5, "sourceRevision": "dataset:2", "checkpoint": {"lastObservationId": "obs-1"}, "nextRetryAt": "2020-01-01T00:00:00Z"}
        with patch.object(server, "make_adapters", return_value=(store, FakePublisher())):
            with self.assertRaisesRegex(ValueError, "retry-exhausted"):
                server.Handler.climate_retry(self.handler, "/climate/imports/import-1/retry")
        dead_letters = [value for (collection, _), value in store.records.items() if collection == "quarantines"]
        self.assertEqual(len(dead_letters), 1)
        self.assertEqual(dead_letters[0]["status"], "dead-letter")
        self.assertNotIn("sourceId", dead_letters[0])

    def test_gateway_contains_all_contract_routes(self):
        source = Path(__file__).with_name("server.py").read_text()
        for route in ("/climate/sources/", "/climate/imports/", "/climate/evaluations", "/climate/signals"):
            self.assertIn(route, source)


if __name__ == "__main__":
    unittest.main()
