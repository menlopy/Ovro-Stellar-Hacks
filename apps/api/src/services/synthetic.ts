import type { DataCategory } from "@ovro/shared";

const PII_FIELD_PATTERN =
  /(email|phone|ssn|passport|address|full_?name|first_?name|last_?name|ip_?address|credit_?card|iban|dob|birth)/i;

function seededRand(seed: number): () => number {
  let state = seed % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

export function generateSyntheticDataset(
  category: DataCategory,
  recordCount = 90,
  seed = Date.now()
): Record<string, unknown>[] {
  const rand = seededRand(seed);
  const records: Record<string, unknown>[] = [];
  const now = Date.now();
  const regions = ["EU-West", "EU-Central", "North-America", "MENA", "APAC"];
  const ageBrackets = ["18-24", "25-34", "35-44", "45-54", "55+"];
  const cohortRegion = regions[Math.floor(rand() * regions.length)];
  const cohortAge = ageBrackets[Math.floor(rand() * ageBrackets.length)];

  for (let i = 0; i < recordCount; i++) {
    const ts = new Date(now - i * 86400_000).toISOString().slice(0, 10);

    if (category === "FITNESS") {
      const steps = Math.round(4200 + rand() * 9800);
      const activeMinutes = Math.round(22 + rand() * 85);
      const restingHr = Math.round(52 + rand() * 24);
      const sleepHours = Number((5.6 + rand() * 3.1).toFixed(2));
      const caloriesBurned = Math.round(1750 + steps * 0.045 + activeMinutes * 6);
      const activityType =
        rand() > 0.65 ? "Running" : rand() > 0.35 ? "Strength" : "Walking";
      records.push({
        date: ts,
        region: cohortRegion,
        age_bracket: cohortAge,
        steps,
        active_minutes: activeMinutes,
        resting_hr_bpm: restingHr,
        sleep_hours: sleepHours,
        calories_burned: caloriesBurned,
        primary_activity: activityType,
      });
    } else if (category === "SHOPPING") {
      const merchants = ["Groceries", "Electronics", "Apparel", "Dining", "Wellness", "Travel"];
      const channels = ["Mobile App", "Web Checkout", "In-Store Contactless"];
      const basketUsd = Number((12 + rand() * 195).toFixed(2));
      const itemCount = Math.max(1, Math.round(1 + rand() * 9));
      const ecoChoice = rand() > 0.45 ? "Sustainable" : "Standard";
      records.push({
        date: ts,
        region: cohortRegion,
        age_bracket: cohortAge,
        merchant_category: merchants[Math.floor(rand() * merchants.length)],
        channel: channels[Math.floor(rand() * channels.length)],
        basket_value_usd: basketUsd,
        item_count: itemCount,
        discount_applied_pct: Number((rand() > 0.6 ? rand() * 25 : 0).toFixed(1)),
        preference_tier: ecoChoice,
      });
    } else if (category === "MOBILITY") {
      const modes = ["Metro", "E-Bike", "Walking", "EV Rideshare", "Commuter Rail"];
      const tripDistanceKm = Number((1.4 + rand() * 28).toFixed(2));
      const durationMin = Math.round(8 + tripDistanceKm * (2.2 + rand() * 1.4));
      const peakHour = rand() > 0.55 ? "Peak" : "Off-Peak";
      records.push({
        date: ts,
        region: cohortRegion,
        age_bracket: cohortAge,
        transport_mode: modes[Math.floor(rand() * modes.length)],
        trip_distance_km: tripDistanceKm,
        duration_minutes: durationMin,
        window: peakHour,
        estimated_co2_grams: Math.round(tripDistanceKm * (rand() * 85)),
      });
    } else if (category === "DIGITAL_BEHAVIOR") {
      const appCategories = ["Productivity", "Finance", "Social", "Learning", "Developer Tools"];
      const screenTimeMin = Math.round(95 + rand() * 260);
      const focusSessions = Math.round(1 + rand() * 7);
      const notifications = Math.round(18 + rand() * 90);
      records.push({
        date: ts,
        region: cohortRegion,
        age_bracket: cohortAge,
        primary_category: appCategories[Math.floor(rand() * appCategories.length)],
        screen_time_minutes: screenTimeMin,
        focus_sessions: focusSessions,
        notifications_received: notifications,
        privacy_tracker_blocks: Math.round(10 + rand() * 120),
      });
    } else {
      // MEDIA
      const genres = ["Documentary", "Sci-Fi", "Podcasts", "News Analysis", "Indie Music"];
      const formats = ["Video Stream", "Audio Podcast", "Longform Article", "Short Video"];
      const watchMinutes = Math.round(25 + rand() * 165);
      const completionRate = Number((0.45 + rand() * 0.55).toFixed(2));
      records.push({
        date: ts,
        region: cohortRegion,
        age_bracket: cohortAge,
        genre: genres[Math.floor(rand() * genres.length)],
        format: formats[Math.floor(rand() * formats.length)],
        consumption_minutes: watchMinutes,
        completion_rate: completionRate,
        ad_free_tier: rand() > 0.4 ? "Subscribed" : "Ad-Supported",
      });
    }
  }

  return records;
}

export function analyzeDatasetRecords(records: Record<string, unknown>[]): {
  qualityScore: number;
  freshnessScore: number;
  estimatedValueUsd: number;
  schemaSummary: {
    fields: string[];
    numericFields: string[];
    categoricalFields: string[];
    samplePreviewRedacted: Record<string, unknown>[];
  };
} {
  if (records.length === 0) {
    return {
      qualityScore: 0,
      freshnessScore: 0,
      estimatedValueUsd: 0,
      schemaSummary: {
        fields: [],
        numericFields: [],
        categoricalFields: [],
        samplePreviewRedacted: [],
      },
    };
  }

  const fieldSet = new Set<string>();
  records.forEach((row) => Object.keys(row).forEach((k) => fieldSet.add(k)));
  const fields = Array.from(fieldSet);

  const numericFields: string[] = [];
  const categoricalFields: string[] = [];

  for (const field of fields) {
    if (PII_FIELD_PATTERN.test(field)) continue;
    let numCount = 0;
    let nonNull = 0;
    for (const row of records.slice(0, 50)) {
      const v = row[field];
      if (v !== null && v !== undefined && v !== "") {
        nonNull++;
        if (typeof v === "number" && Number.isFinite(v)) numCount++;
      }
    }
    if (nonNull > 0 && numCount / nonNull >= 0.8) {
      numericFields.push(field);
    } else if (field !== "date") {
      categoricalFields.push(field);
    }
  }

  // Completeness calculation
  let filledCells = 0;
  const totalCells = records.length * Math.max(1, fields.length);
  for (const row of records) {
    for (const f of fields) {
      const v = row[f];
      if (v !== null && v !== undefined && v !== "") filledCells++;
    }
  }
  const completeness = filledCells / totalCells;
  const richnessBonus = Math.min(1, fields.length / 8);
  const volumeBonus = Math.min(1, Math.log10(records.length + 1) / 2.5);
  const qualityScore = Number(
    Math.min(99, (completeness * 55 + richnessBonus * 25 + volumeBonus * 20)).toFixed(1)
  );

  // Freshness calculation from date field if present
  let freshnessScore = 88;
  const dates = records
    .map((r) => (typeof r.date === "string" ? Date.parse(r.date) : NaN))
    .filter((d) => !Number.isNaN(d));
  if (dates.length > 0) {
    const newest = Math.max(...dates);
    const daysOld = Math.max(0, (Date.now() - newest) / 86400_000);
    freshnessScore = Number(Math.max(40, Math.min(99, 100 - daysOld * 0.6)).toFixed(1));
  }

  const estimatedValueUsd = Number(
    Math.max(
      4.5,
      (records.length * 0.14 * (qualityScore / 85) * (freshnessScore / 90))
    ).toFixed(2)
  );

  const samplePreviewRedacted = records.slice(0, 3).map((row) => {
    const redacted: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      redacted[k] = PII_FIELD_PATTERN.test(k) ? "[REDACTED_PII]" : v;
    }
    return redacted;
  });

  return {
    qualityScore,
    freshnessScore,
    estimatedValueUsd,
    schemaSummary: {
      fields,
      numericFields,
      categoricalFields,
      samplePreviewRedacted,
    },
  };
}
