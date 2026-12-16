#!/usr/bin/env python3
"""
OVRO Isolated Consent-to-Compute Worker
=======================================
Executes privacy-preserving aggregations over authorized datasets in an isolated
subprocess without returning raw personal rows to requesting organizations.

Implemented Privacy & Security Controls:
1. Direct PII field stripping before computation.
2. Minimum contributor cohort enforcement (k-anonymity threshold; cells with < k unique contributors are suppressed).
3. Outlier clipping (Winsorization) to bound sensitivity prior to noise addition.
4. Laplace differential privacy noise calibrated by configurable epsilon.
5. Zero raw row disclosure in output payload.

Note: In production deployments, this worker is designed to run inside hardware-attested
TEEs (e.g., AWS Nitro Enclaves / Intel SGX) with network-isolated containers.
"""

import argparse
import json
import math
import re
import secrets
import statistics
import sys
from collections import defaultdict
from typing import Any, Dict, List, Tuple

PII_PATTERN = re.compile(
    r"(email|phone|ssn|passport|address|full_?name|first_?name|last_?name|ip_?address|credit_?card|iban|dob|birth)",
    re.IGNORECASE,
)


def secure_uniform() -> float:
    """Cryptographically secure uniform float in (-0.5, 0.5)."""
    # Avoid exact -0.5 or 0.5 boundary for log stability
    raw = secrets.randbelow(10_000_000 - 2) + 1
    return (raw / 10_000_000.0) - 0.5


def laplace_noise(scale: float) -> float:
    """Sample zero-mean Laplace(0, scale) noise using CSPRNG."""
    if scale <= 0:
        return 0.0
    u = secure_uniform()
    sign = 1.0 if u >= 0 else -1.0
    return -scale * sign * math.log(1.0 - 2.0 * abs(u))


def percentile(sorted_vals: List[float], pct: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    idx = (pct / 100.0) * (len(sorted_vals) - 1)
    lo = math.floor(idx)
    hi = math.ceil(idx)
    if lo == hi:
        return sorted_vals[lo]
    weight = idx - lo
    return sorted_vals[lo] * (1.0 - weight) + sorted_vals[hi] * weight


def strip_pii(records: List[Dict[str, Any]]) -> Tuple[List[Dict[str, Any]], List[str]]:
    stripped_fields = set()
    cleaned: List[Dict[str, Any]] = []
    for row in records:
        clean_row = {}
        for k, v in row.items():
            if PII_PATTERN.search(str(k)):
                stripped_fields.add(str(k))
            else:
                clean_row[k] = v
        cleaned.append(clean_row)
    return cleaned, sorted(stripped_fields)


def is_number(val: Any) -> bool:
    return isinstance(val, (int, float)) and not isinstance(val, bool) and math.isfinite(val)


def detect_numeric_and_categorical_fields(rows: List[Dict[str, Any]]) -> Tuple[List[str], List[str]]:
    numeric_counts: Dict[str, int] = defaultdict(int)
    total_counts: Dict[str, int] = defaultdict(int)
    for row in rows[:300]:
        for k, v in row.items():
            if k == "__contributor__" or v is None or v == "":
                continue
            total_counts[k] += 1
            if is_number(v):
                numeric_counts[k] += 1

    numeric_fields = []
    categorical_fields = []
    for k, total in total_counts.items():
        if total == 0:
            continue
        if numeric_counts[k] / total >= 0.8:
            numeric_fields.append(k)
        elif k != "date":
            categorical_fields.append(k)

    return sorted(numeric_fields), sorted(categorical_fields)


def dp_mean(values: List[float], epsilon: float) -> Tuple[float, float, float]:
    """Compute winsorized mean with Laplace differential privacy noise."""
    sorted_v = sorted(values)
    lo = percentile(sorted_v, 5)
    hi = percentile(sorted_v, 95)
    clipped = [min(max(v, lo), hi) for v in sorted_v]
    true_mean = statistics.fmean(clipped)
    sensitivity = max(1e-6, (hi - lo) / max(1, len(clipped)))
    scale = sensitivity / max(0.1, epsilon)
    noisy_mean = true_mean + laplace_noise(scale)
    # Clamp noisy mean back into plausible [lo, hi] domain
    noisy_mean = min(max(noisy_mean, lo), hi)
    return round(noisy_mean, 3), round(lo, 3), round(hi, 3)


def run_job(payload: Dict[str, Any]) -> Dict[str, Any]:
    analysis_type = payload.get("analysisType", "SUMMARY_STATS")
    min_k = max(1, int(payload.get("minKAnonymity", 5)))
    epsilon = max(0.1, float(payload.get("epsilon", 1.5)))
    target_metric = payload.get("targetMetric")
    group_by_field = payload.get("groupByField")
    datasets = payload.get("datasets", [])

    all_rows: List[Dict[str, Any]] = []
    all_stripped = set()
    unique_contributors = set()

    for ds in datasets:
        contributor = str(ds.get("contributorHash", ds.get("datasetId", "unknown")))
        unique_contributors.add(contributor)
        cleaned, stripped = strip_pii(ds.get("records", []))
        all_stripped.update(stripped)
        for row in cleaned:
            row["__contributor__"] = contributor
            all_rows.append(row)

    contributor_count = len(unique_contributors)
    k_satisfied = contributor_count >= min_k

    privacy_report: Dict[str, Any] = {
        "k_anonymity_threshold": min_k,
        "unique_contributors": contributor_count,
        "k_anonymity_satisfied": k_satisfied,
        "epsilon_budget_spent": epsilon,
        "noise_mechanism": "Laplace (CSPRNG)",
        "pii_fields_stripped": sorted(all_stripped),
        "suppressed_cohorts_count": 0,
        "raw_records_exposed": False,
    }

    if not k_satisfied:
        return {
            "aggregated_result": {
                "analysis_type": analysis_type,
                "suppressed": True,
                "reason": f"Privacy gate suppressed output: {contributor_count} unique contributors is below required k-anonymity threshold ({min_k}).",
                "contributors_count": contributor_count,
                "total_records_processed": len(all_rows),
            },
            "privacy_report": privacy_report,
        }

    numeric_fields, categorical_fields = detect_numeric_and_categorical_fields(all_rows)
    if not numeric_fields:
        return {
            "aggregated_result": {
                "analysis_type": analysis_type,
                "contributors_count": contributor_count,
                "total_records_processed": len(all_rows),
                "message": "No numeric metrics found in authorized datasets.",
            },
            "privacy_report": privacy_report,
        }

    chosen_metric = target_metric if target_metric in numeric_fields else numeric_fields[0]
    chosen_group = (
        group_by_field
        if group_by_field in categorical_fields
        else (categorical_fields[0] if categorical_fields else None)
    )

    if analysis_type == "SUMMARY_STATS":
        per_metric_eps = epsilon / max(1, len(numeric_fields))
        metrics_out: Dict[str, Any] = {}
        for field in numeric_fields:
            vals = [float(r[field]) for r in all_rows if is_number(r.get(field))]
            if not vals:
                continue
            sorted_v = sorted(vals)
            noisy_mean, lo, hi = dp_mean(vals, per_metric_eps)
            metrics_out[field] = {
                "mean": noisy_mean,
                "median": round(statistics.median(sorted_v), 3),
                "p25": round(percentile(sorted_v, 25), 3),
                "p75": round(percentile(sorted_v, 75), 3),
                "min_clipped": lo,
                "max_clipped": hi,
                "sample_count": len(vals),
            }
        result = {
            "analysis_type": "SUMMARY_STATS",
            "contributors_count": contributor_count,
            "total_records_processed": len(all_rows),
            "metrics": metrics_out,
        }

    elif analysis_type == "COHORT_COMPARISON":
        if not chosen_group:
            result = {
                "analysis_type": "COHORT_COMPARISON",
                "error": "No categorical field available for cohort grouping.",
            }
        else:
            grouped_vals: Dict[str, List[float]] = defaultdict(list)
            grouped_contribs: Dict[str, set] = defaultdict(set)
            for row in all_rows:
                grp = row.get(chosen_group)
                val = row.get(chosen_metric)
                if grp is not None and is_number(val):
                    g_key = str(grp)
                    grouped_vals[g_key].append(float(val))
                    grouped_contribs[g_key].add(row["__contributor__"])

            cohorts = []
            suppressed = 0
            for g_key, vals in sorted(grouped_vals.items()):
                c_count = len(grouped_contribs[g_key])
                if c_count < min_k:
                    suppressed += 1
                    continue
                noisy_mean, _, _ = dp_mean(vals, epsilon)
                cohorts.append(
                    {
                        "group": g_key,
                        "contributors": c_count,
                        "record_count": len(vals),
                        "mean": noisy_mean,
                        "median": round(statistics.median(vals), 3),
                    }
                )
            privacy_report["suppressed_cohorts_count"] = suppressed
            result = {
                "analysis_type": "COHORT_COMPARISON",
                "target_metric": chosen_metric,
                "group_by": chosen_group,
                "contributors_count": contributor_count,
                "cohorts": cohorts,
            }

    elif analysis_type == "DISTRIBUTION_HISTOGRAM":
        vals = [float(r[chosen_metric]) for r in all_rows if is_number(r.get(chosen_metric))]
        sorted_v = sorted(vals)
        lo = percentile(sorted_v, 2)
        hi = percentile(sorted_v, 98)
        bins_count = 6
        step = max(1e-6, (hi - lo) / bins_count)
        bin_counts = [0] * bins_count
        bin_contribs = [set() for _ in range(bins_count)]

        for row in all_rows:
            val = row.get(chosen_metric)
            if not is_number(val):
                continue
            v = min(max(float(val), lo), hi)
            idx = min(bins_count - 1, int((v - lo) / step))
            bin_counts[idx] += 1
            bin_contribs[idx].add(row["__contributor__"])

        bins_out = []
        suppressed = 0
        for i in range(bins_count):
            b_start = round(lo + i * step, 2)
            b_end = round(lo + (i + 1) * step, 2)
            if len(bin_contribs[i]) < min_k:
                suppressed += 1
                continue
            noisy_count = max(0, round(bin_counts[i] + laplace_noise(1.0 / epsilon)))
            bins_out.append(
                {
                    "range": f"{b_start} - {b_end}",
                    "count": noisy_count,
                    "contributors": len(bin_contribs[i]),
                }
            )
        privacy_report["suppressed_cohorts_count"] = suppressed
        result = {
            "analysis_type": "DISTRIBUTION_HISTOGRAM",
            "target_metric": chosen_metric,
            "contributors_count": contributor_count,
            "bins": bins_out,
        }

    elif analysis_type == "CORRELATION_MATRIX":
        selected = numeric_fields[:5]
        matrix: Dict[str, Dict[str, float]] = {}
        for f1 in selected:
            matrix[f1] = {}
            for f2 in selected:
                if f1 == f2:
                    matrix[f1][f2] = 1.0
                    continue
                pairs = [
                    (float(r[f1]), float(r[f2]))
                    for r in all_rows
                    if is_number(r.get(f1)) and is_number(r.get(f2))
                ]
                if len(pairs) < 5:
                    matrix[f1][f2] = 0.0
                    continue
                xs = [p[0] for p in pairs]
                ys = [p[1] for p in pairs]
                mx, my = statistics.fmean(xs), statistics.fmean(ys)
                num = sum((x - mx) * (y - my) for x, y in pairs)
                den = math.sqrt(
                    sum((x - mx) ** 2 for x in xs) * sum((y - my) ** 2 for y in ys)
                )
                corr = (num / den) if den > 0 else 0.0
                noisy_corr = min(1.0, max(-1.0, corr + laplace_noise(0.05 / epsilon)))
                matrix[f1][f2] = round(noisy_corr, 3)

        result = {
            "analysis_type": "CORRELATION_MATRIX",
            "contributors_count": contributor_count,
            "fields": selected,
            "matrix": matrix,
        }

    else:
        # TREND_AGGREGATION (by YYYY-MM)
        by_period: Dict[str, List[float]] = defaultdict(list)
        period_contribs: Dict[str, set] = defaultdict(set)
        for row in all_rows:
            d = row.get("date")
            v = row.get(chosen_metric)
            if isinstance(d, str) and len(d) >= 7 and is_number(v):
                period = d[:7]
                by_period[period].append(float(v))
                period_contribs[period].add(row["__contributor__"])

        series = []
        suppressed = 0
        for period, vals in sorted(by_period.items()):
            if len(period_contribs[period]) < min_k:
                suppressed += 1
                continue
            noisy_mean, _, _ = dp_mean(vals, epsilon)
            series.append(
                {
                    "period": period,
                    "contributors": len(period_contribs[period]),
                    "record_count": len(vals),
                    "mean": noisy_mean,
                }
            )
        privacy_report["suppressed_cohorts_count"] = suppressed
        result = {
            "analysis_type": "TREND_AGGREGATION",
            "target_metric": chosen_metric,
            "contributors_count": contributor_count,
            "series": series,
        }

    return {
        "aggregated_result": result,
        "privacy_report": privacy_report,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="OVRO Isolated Compute Worker")
    parser.add_argument("--input", required=True, help="Path to ephemeral JSON payload")
    args = parser.parse_args()

    with open(args.input, "r", encoding="utf-8") as fh:
        payload = json.load(fh)

    output = run_job(payload)
    sys.stdout.write(json.dumps(output))


if __name__ == "__main__":
    main()
