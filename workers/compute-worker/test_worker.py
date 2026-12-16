import unittest
from worker import run_job


class TestComputeWorker(unittest.TestCase):
    def _make_datasets(self, count: int):
        datasets = []
        for i in range(count):
            datasets.append(
                {
                    "datasetId": f"ds-{i}",
                    "contributorHash": f"contrib-{i}",
                    "category": "FITNESS",
                    "records": [
                        {
                            "date": "2026-11-15",
                            "email": f"secret{i}@example.com",
                            "steps": 7000 + i * 400,
                            "sleep_hours": 6.8 + (i % 3) * 0.4,
                            "primary_activity": "Running" if i % 2 == 0 else "Walking",
                        }
                        for _ in range(10)
                    ],
                }
            )
        return datasets

    def test_k_anonymity_suppression_below_threshold(self):
        payload = {
            "analysisType": "SUMMARY_STATS",
            "minKAnonymity": 5,
            "epsilon": 1.5,
            "datasets": self._make_datasets(3),
        }
        out = run_job(payload)
        self.assertTrue(out["aggregated_result"]["suppressed"])
        self.assertFalse(out["privacy_report"]["k_anonymity_satisfied"])
        self.assertIn("email", out["privacy_report"]["pii_fields_stripped"])

    def test_summary_stats_with_pii_stripping_and_no_raw_rows(self):
        payload = {
            "analysisType": "SUMMARY_STATS",
            "minKAnonymity": 5,
            "epsilon": 2.0,
            "datasets": self._make_datasets(6),
        }
        out = run_job(payload)
        self.assertTrue(out["privacy_report"]["k_anonymity_satisfied"])
        self.assertFalse(out["privacy_report"]["raw_records_exposed"])
        self.assertIn("email", out["privacy_report"]["pii_fields_stripped"])
        self.assertIn("steps", out["aggregated_result"]["metrics"])
        self.assertNotIn("email", out["aggregated_result"]["metrics"])

    def test_cohort_comparison_suppresses_small_groups(self):
        datasets = self._make_datasets(6)
        # Only 2 contributors have "Cycling", so Cycling must be suppressed when k=5
        datasets[0]["records"][0]["primary_activity"] = "Cycling"
        datasets[1]["records"][0]["primary_activity"] = "Cycling"
        payload = {
            "analysisType": "COHORT_COMPARISON",
            "minKAnonymity": 5,
            "epsilon": 1.5,
            "targetMetric": "steps",
            "groupByField": "primary_activity",
            "datasets": datasets,
        }
        out = run_job(payload)
        groups = [c["group"] for c in out["aggregated_result"]["cohorts"]]
        self.assertNotIn("Cycling", groups)
        self.assertGreaterEqual(out["privacy_report"]["suppressed_cohorts_count"], 1)


if __name__ == "__main__":
    unittest.main()
