-- Loom V1 Privacy-Preserving Analytics Schema (Cloudflare D1 / SQLite)
-- Stores daily aggregate counts only in Asia/Kolkata day buckets. Never stores PII, IPs, or payment amounts.

CREATE TABLE IF NOT EXISTS daily_metrics (
  day TEXT NOT NULL,
  business_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  dimension TEXT NOT NULL DEFAULT '',
  count INTEGER NOT NULL DEFAULT 0 CHECK(count >= 0),
  PRIMARY KEY(day, business_id, event_type, dimension)
);

CREATE INDEX IF NOT EXISTS metrics_business_day ON daily_metrics(business_id, day);
