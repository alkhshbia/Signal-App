import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from worker import (
    NoDirectAlertPublisher,
    ImportStateRepository,
    build_chirps_request,
    evaluate_observation,
    import_and_evaluate,
    normalize_results,
    classify_failure,
    quarantine_record,
    quarantine_summary,
    replay_quarantine,
    retry_due,
    retry_schedule,
    stable_id,
)


SOURCE = {"id": "source-climate-approved-provider", "enabled": True, "routeId": "route-1", "datasetId": "UCSB-CHG/CHIRPS/DAILY", "datasetVersion": "2.0-final", "geometryMode": "organisationUnit"}
INDICATOR = {"id": "rainfall-7d", "band": "precipitation", "sourceUnit": "mm/d", "canonicalUnit": "mm", "reducer": "sum"}
RULE = {"id": "rule-heavy-rain-flood-risk", "version": 1, "enabled": True, "threshold": 120, "operator": ">=", "minimumQuality": "accepted", "minimumCompleteness": 0.9, "organisationUnitScope": ["ou-1"], "hazard": "FLOOD", "createsSignal": True, "createsAlert": False}
POLICY = {"externalServicesEnabled": True, "signalCreationDefault": True, "approvedRouteIds": ["route-1"], "alertCreationAllowed": False}
MAPPING = [{"sourceLocationId": "loc-1", "organisationUnitId": "ou-1", "reviewState": "verified", "geometryRevision": "rev-1"}]


class Provider:
    def __init__(self, results): self.results = results; self.requests = []
    def fetch(self, request): self.requests.append(request); return self.results


class Store:
    def __init__(self): self.data = {}
    def get_by_key(self, key):
        return next((value for (collection, stored_key), value in self.data.items() if stored_key == key and collection in {"observations", "evaluations", "publications"}), None)
    def get_record(self, collection, key): return self.data.get((collection, key))
    def put(self, collection, key, value): self.data[(collection, key)] = dict(value)


class Publisher:
    def __init__(self): self.envelopes = []
    def create_signal_with_evidence(self, envelope): self.envelopes.append(envelope); return {"created": True}


class FailingPublisher:
    def create_signal_with_evidence(self, envelope): raise RuntimeError("tracker-unavailable")


class CancellingPublisher:
    def __init__(self, store, import_id): self.store = store; self.import_id = import_id; self.called = False
    def create_signal_with_evidence(self, envelope):
        if not self.called:
            self.called = True
            ImportStateRepository(self.store).transition(self.import_id, "cancelled")
        return {"created": True}


class WorkerTests(unittest.TestCase):
    def test_quarantine_is_opaque_and_replay_is_idempotent(self):
        store = Store()
        repository = ImportStateRepository(store)
        repository.create("import-dead", source_revision="dataset:2")
        repository.transition("import-dead", "running")
        repository.transition("import-dead", "failed")
        dead_letter = quarantine_record("import-dead", "item-1", "retry-exhausted", 6, "hash-1")
        store.put("quarantines", dead_letter["id"], dead_letter)
        summary = quarantine_summary([dead_letter])
        self.assertEqual(summary[0]["status"], "dead-letter")
        self.assertNotIn("payload", summary[0])
        replayed = replay_quarantine(store, dead_letter["id"])
        self.assertEqual(replayed["status"], "replayed")
        self.assertEqual(store.get_record("imports", "import-dead")["state"], "queued")
        self.assertEqual(replay_quarantine(store, dead_letter["id"])["replayedAt"], replayed["replayedAt"])

    def test_retry_backoff_is_clock_controlled_and_capped(self):
        clock = datetime(2026, 1, 1, tzinfo=timezone.utc)
        first = retry_schedule(1, base_delay_ms=1000, now=clock)
        second = retry_schedule(2, base_delay_ms=1000, now=clock)
        self.assertEqual(first["nextRetryAt"], "2026-01-01T00:00:01Z")
        self.assertEqual(second["nextRetryAt"], "2026-01-01T00:00:02Z")
        self.assertFalse(retry_due(first, clock))
        self.assertTrue(retry_due(first, datetime(2026, 1, 1, 0, 0, 1, tzinfo=timezone.utc)))
        with self.assertRaisesRegex(ValueError, "exhausted"):
            retry_schedule(6, now=clock)

    def test_failure_classification_is_safe_and_specific(self):
        self.assertEqual(classify_failure(TimeoutError("provider timed out")), "provider-timeout")
        self.assertEqual(classify_failure(RuntimeError("HTTP 429 rate limit")), "rate-limit")
        self.assertEqual(classify_failure(RuntimeError("401 unauthorized")), "authorization")
        self.assertEqual(classify_failure(RuntimeError("DataStore storage failure")), "storage")

    def test_import_state_repository_validates_transitions_and_versions(self):
        store = Store(); repository = ImportStateRepository(store)
        created = repository.create("import-1", actor_id="user-1", source_revision="dataset:2", rule_version=3, catalog_version="catalog-4", correlation_id="corr-1")
        self.assertEqual(created["state"], "queued")
        running = repository.transition("import-1", "running", expected_version=1)
        self.assertEqual(running["version"], 2)
        self.assertEqual(running["actorId"], "user-1")
        with self.assertRaisesRegex(ValueError, "transition"):
            repository.transition("import-1", "queued")
        with self.assertRaisesRegex(ValueError, "version-conflict"):
            repository.transition("import-1", "complete", expected_version=1)

    def test_request_is_weekly_sum_and_bounded(self):
        request = build_chirps_request(SOURCE, INDICATOR, MAPPING, "2026W51")
        self.assertEqual(request["datasetId"], "UCSB-CHG/CHIRPS/DAILY")
        self.assertEqual(request["reducer"], "sum")
        self.assertEqual(request["locations"][0]["organisationUnitId"], "ou-1")

    def test_normalization_maps_only_verified_requested_locations(self):
        request = build_chirps_request(SOURCE, INDICATOR, MAPPING, "2026W51")
        records = normalize_results([{"sourceLocationId": "loc-1", "value": 120, "sourceRevision": "r1"}, {"sourceLocationId": "unknown", "value": 999}], request, SOURCE, INDICATOR)
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["organisationUnitId"], "ou-1")

    def test_threshold_boundary_matches(self):
        observation = {"id": "o1", "canonicalValue": 120, "canonicalUnit": "mm", "qualityStatus": "accepted", "completeness": 0.9, "canonicalPeriod": "2026W51"}
        self.assertTrue(evaluate_observation(observation, RULE)["matched"])
        observation["canonicalValue"] = 119.99
        self.assertFalse(evaluate_observation(observation, RULE)["matched"])

    def test_policy_rejects_direct_alert_and_out_of_scope(self):
        with self.assertRaisesRegex(ValueError, "direct-alert"):
            import_and_evaluate(source=SOURCE, indicator=INDICATOR, rule={**RULE, "createsAlert": True}, policy=POLICY, mappings=MAPPING, period="2026W51", provider=Provider([]), store=Store())
        with self.assertRaisesRegex(ValueError, "no-verified"):
            import_and_evaluate(source=SOURCE, indicator=INDICATOR, rule={**RULE, "organisationUnitScope": ["ou-2"]}, policy=POLICY, mappings=MAPPING, period="2026W51", provider=Provider([]), store=Store())

    def test_replay_is_idempotent_and_publishes_signal_evidence_only(self):
        provider = Provider([{"sourceLocationId": "loc-1", "value": 125, "sourceRevision": "r1"}])
        store = Store(); publisher = Publisher()
        first = import_and_evaluate(source=SOURCE, indicator=INDICATOR, rule=RULE, policy=POLICY, mappings=MAPPING, period="2026W51", provider=provider, store=store, publisher=NoDirectAlertPublisher(publisher))
        second = import_and_evaluate(source=SOURCE, indicator=INDICATOR, rule=RULE, policy=POLICY, mappings=MAPPING, period="2026W51", provider=provider, store=store, publisher=NoDirectAlertPublisher(publisher))
        self.assertEqual(first.accepted, 1)
        self.assertEqual(second.duplicates, 1)
        self.assertEqual(len(publisher.envelopes), 1)
        self.assertNotIn("alert", str(publisher.envelopes[0]).lower())
        self.assertEqual(stable_id("eval", "o", "r", 1, "v"), stable_id("eval", "o", "r", 1, "v"))

    def test_partial_failure_persists_last_observation_checkpoint(self):
        store = Store()
        result = import_and_evaluate(source=SOURCE, indicator=INDICATOR, rule=RULE, policy=POLICY, mappings=MAPPING, period="2026W51", provider=Provider([{"sourceLocationId": "loc-1", "value": 125, "sourceRevision": "r1"}]), store=store, publisher=NoDirectAlertPublisher(FailingPublisher()), actor_id="user-1", correlation_id="corr-1")
        record = store.get_record("imports", result.import_id)
        self.assertEqual(result.state, "partial")
        self.assertTrue(record["resumable"])
        self.assertEqual(record["checkpoint"]["processed"], 1)
        self.assertEqual(record["checkpoint"]["lastObservationId"], stable_id("obs", SOURCE["id"], INDICATOR["id"], "ou-1", "2026W51", "r1"))

    def test_cancellation_stops_later_observations_and_preserves_first(self):
        store = Store()
        import_id = stable_id("import", SOURCE["id"], "2026W51", SOURCE["datasetVersion"])
        results = [
            {"sourceLocationId": "loc-1", "value": 125, "sourceRevision": "r1"},
            {"sourceLocationId": "loc-1", "value": 130, "sourceRevision": "r2"},
        ]
        publisher = CancellingPublisher(store, import_id)
        result = import_and_evaluate(source=SOURCE, indicator=INDICATOR, rule=RULE, policy=POLICY, mappings=MAPPING, period="2026W51", provider=Provider(results), store=store, publisher=NoDirectAlertPublisher(publisher), import_id=import_id)
        self.assertEqual(result.state, "cancelled")
        self.assertIsNotNone(store.get_record("observations", stable_id("obs", SOURCE["id"], INDICATOR["id"], "ou-1", "2026W51", "r1")))
        self.assertIsNone(store.get_record("observations", stable_id("obs", SOURCE["id"], INDICATOR["id"], "ou-1", "2026W51", "r2")))


if __name__ == "__main__":
    unittest.main()
