CREATE TABLE IF NOT EXISTS nfc_tags (
  id TEXT PRIMARY KEY, business_id TEXT NOT NULL, destination TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL, product TEXT NOT NULL, chip TEXT NOT NULL, capacity INTEGER NOT NULL,
  placement TEXT NOT NULL, notes TEXT NOT NULL, created_at TEXT NOT NULL, programmed_at TEXT,
  verification TEXT NOT NULL DEFAULT 'none', status TEXT NOT NULL DEFAULT 'created',
  locked INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1,
  unit_cost_inr REAL CHECK(unit_cost_inr >= 0), registration_key TEXT NOT NULL, UNIQUE(business_id,registration_key)
);
CREATE INDEX IF NOT EXISTS tags_business ON nfc_tags(business_id,created_at);
CREATE TABLE IF NOT EXISTS attributed_metrics (
  day TEXT NOT NULL, business_id TEXT NOT NULL, event_type TEXT NOT NULL, dimension TEXT NOT NULL,
  source TEXT NOT NULL, tag_id TEXT NOT NULL, count INTEGER NOT NULL, last_at TEXT NOT NULL,
  PRIMARY KEY(day,business_id,event_type,dimension,source,tag_id)
);
CREATE INDEX IF NOT EXISTS attributed_business_day ON attributed_metrics(business_id,day,source);
CREATE INDEX IF NOT EXISTS attributed_tag_day ON attributed_metrics(tag_id,day) WHERE tag_id <> '';
CREATE TABLE IF NOT EXISTS event_receipts (id TEXT PRIMARY KEY, day TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS receipts_day ON event_receipts(day);

-- Existing rows and old Worker writes remain readable, without moving or duplicating any counts.
CREATE VIEW IF NOT EXISTS reporting_metrics AS
 SELECT day,business_id,event_type,dimension,count,
   CASE WHEN event_type='profile_visit' AND dimension='qr' THEN 'qr' ELSE 'other' END AS source,
   '' AS tag_id, NULL AS last_at, event_type <> 'profile_visit' AS legacy_interaction FROM daily_metrics
 UNION ALL
 SELECT day,business_id,event_type,dimension,count,CASE WHEN source='unknown' THEN 'other' ELSE source END,
        tag_id,last_at,source='unknown' FROM attributed_metrics;

-- A receipt and its aggregate increment commit atomically, including concurrent retries.
CREATE VIEW IF NOT EXISTS incoming_metric AS
 SELECT NULL AS id,NULL AS day,NULL AS business_id,NULL AS event_type,NULL AS dimension,
        NULL AS source,NULL AS tag_id,NULL AS last_at WHERE 0;
CREATE TRIGGER IF NOT EXISTS record_incoming_metric INSTEAD OF INSERT ON incoming_metric
WHEN NOT EXISTS (SELECT 1 FROM event_receipts WHERE id=NEW.id)
BEGIN
 DELETE FROM event_receipts WHERE day < date(NEW.day,'-2 days');
 INSERT INTO event_receipts VALUES(NEW.id,NEW.day);
 INSERT INTO attributed_metrics(day,business_id,event_type,dimension,source,tag_id,count,last_at)
 VALUES(NEW.day,NEW.business_id,NEW.event_type,NEW.dimension,NEW.source,
 COALESCE((SELECT id FROM nfc_tags WHERE id=NEW.tag_id AND business_id=NEW.business_id AND
 NEW.source='nfc' AND NEW.event_type='profile_visit'),''),1,NEW.last_at)
 ON CONFLICT(day,business_id,event_type,dimension,source,tag_id)
 DO UPDATE SET count=count+1,last_at=MAX(last_at,excluded.last_at);
END;
