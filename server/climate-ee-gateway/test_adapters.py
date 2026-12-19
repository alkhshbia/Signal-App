import sys
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from adapters import DEFAULT_IDS, DHIS2ObservationStore, DHIS2TrackerPublisher, dhis_uid


class FakeClient:
    def __init__(self):
        self.calls = []
        self.records = {}

    def request(self, method, path, payload=None):
        self.calls.append((method, path, payload))
        if method == "GET":
            return (200, self.records[path]) if path in self.records else (404, {})
        self.records[path] = payload
        return 201, {"status": "OK"}


class AdapterTests(unittest.TestCase):
    def test_concurrent_publication_creates_one_tracker_write(self):
        client = FakeClient(); store = DHIS2ObservationStore(client); publisher = DHIS2TrackerPublisher(client, store)
        observation = {"id": "obs-concurrent", "organisationUnitId": "ou-1", "indicatorId": "rainfall-7d", "canonicalPeriod": "2026W51", "canonicalValue": 125, "canonicalUnit": "mm", "qualityStatus": "accepted", "sourceRevision": "r1"}
        evaluation = {"evaluationId": "eval-concurrent", "explanation": "125 >= 120 mm"}
        rule = {"id": "rule-heavy-rain-flood-risk", "version": 1, "hazard": "NAT_FLOOD"}
        source = {"id": "source-climate-approved-provider"}
        with ThreadPoolExecutor(max_workers=4) as pool:
            results = list(pool.map(lambda _: publisher.publish(observation, evaluation, rule, source), range(4)))
        self.assertEqual(sum(bool(result["created"]) for result in results), 1)
        self.assertEqual(len([call for call in client.calls if call[0] == "POST"]), 1)

    def test_tracker_success_reconciles_transient_ledger_failure(self):
        client = FakeClient(); store = DHIS2ObservationStore(client); publisher = DHIS2TrackerPublisher(client, store)
        original_put = store.put; failures = {"count": 1}
        def flaky_put(collection, key, value):
            if collection == "publications" and failures["count"]:
                failures["count"] -= 1
                raise RuntimeError("datastore-write-failed")
            return original_put(collection, key, value)
        store.put = flaky_put
        result = publisher.publish({"id": "obs-reconcile", "organisationUnitId": "ou-1", "indicatorId": "rainfall-7d", "canonicalPeriod": "2026W51", "canonicalValue": 125, "canonicalUnit": "mm", "qualityStatus": "accepted", "sourceRevision": "r1"}, {"evaluationId": "eval-reconcile", "explanation": "125 >= 120 mm"}, {"id": "rule-1", "version": 1}, {"id": "source-1"})
        self.assertTrue(result["created"])
        self.assertTrue(store.get_record("publications", f"publication-{result['idempotencyKey']}"))

    def test_uid_is_deterministic_and_valid_length(self):
        self.assertEqual(dhis_uid("x"), dhis_uid("x"))
        self.assertEqual(len(dhis_uid("x")), 11)

    def test_store_writes_separate_durable_collection_key_and_rejects_secrets(self):
        client = FakeClient()
        store = DHIS2ObservationStore(client)
        store.put("observations", "obs-1", {"id": "obs-1", "canonicalValue": 123})
        self.assertEqual(client.calls[-1][1], "/api/dataStore/signal-management-climate/observations--obs-1")
        stored = client.calls[-1][2]
        self.assertEqual(store.get_by_key("obs-1"), stored)
        self.assertEqual(stored["retentionDays"], 730)
        with self.assertRaisesRegex(ValueError, "secret"):
            store.put("observations", "bad", {"access_token": "never"})

    def test_tracker_publishes_existing_program_and_repeatable_climate_stage(self):
        client = FakeClient(); store = DHIS2ObservationStore(client)
        publisher = DHIS2TrackerPublisher(client, store, ids={"catalogVersion": "cCatVersion1"})
        result = publisher.publish(
            {"id": "obs-1", "organisationUnitId": "ou-1", "indicatorId": "rainfall-7d", "canonicalPeriod": "2026W51", "canonicalValue": 125, "canonicalUnit": "mm", "qualityStatus": "accepted", "sourceRevision": "r1"},
            {"evaluationId": "eval-1", "explanation": "125 >= 120 mm"},
            {"id": "rule-heavy-rain-flood-risk", "version": 1, "hazard": "NAT_FLOOD"},
            {"id": "source-climate-approved-provider", "catalogVersion": "catalog-7"},
        )
        self.assertTrue(result["created"])
        post = next(call for call in client.calls if call[0] == "POST")
        payload_text = str(post[2])
        self.assertIn(DEFAULT_IDS["program"], payload_text)
        self.assertIn(DEFAULT_IDS["climateStage"], payload_text)
        self.assertIn("catalog-7", payload_text)
        evidence = next(item for item in client.calls if item[0] == "POST")[2]["trackedEntities"][0]["enrollments"][0]["events"][1]["dataValues"]
        self.assertIn({"dataElement": DEFAULT_IDS["climateQuality"], "value": "accepted"}, evidence)
        self.assertIn({"dataElement": "cCatVersion1", "value": "catalog-7"}, evidence)
        self.assertNotIn("alert", payload_text.lower())
        replay = publisher.publish(
            {"id": "obs-1", "organisationUnitId": "ou-1", "indicatorId": "rainfall-7d", "canonicalPeriod": "2026W51", "canonicalValue": 125, "canonicalUnit": "mm", "qualityStatus": "accepted", "sourceRevision": "r1"},
            {"evaluationId": "eval-1", "explanation": "125 >= 120 mm"},
            {"id": "rule-heavy-rain-flood-risk", "version": 1, "hazard": "NAT_FLOOD"},
            {"id": "source-climate-approved-provider", "catalogVersion": "catalog-7"},
        )
        self.assertFalse(replay["created"])
        self.assertEqual(len([call for call in client.calls if call[0] == "POST"]), 1)


if __name__ == "__main__":
    unittest.main()
