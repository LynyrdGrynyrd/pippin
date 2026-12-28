CREATE TABLE `portfolioSnapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`portfolioId` text NOT NULL,
	`summary` text NOT NULL,
	`capture` text NOT NULL,
	FOREIGN KEY (`portfolioId`) REFERENCES `portfolios`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
-- Preserve the order and the original capture JSON. Only the index is derived.
INSERT INTO portfolioSnapshots (id, portfolioId, summary, capture)
SELECT s.value ->> '$.id', p.id, (
  SELECT json_object(
    'id', s.value ->> '$.id', 'label', s.value ->> '$.label',
    'capturedAt', s.value ->> '$.capturedAt', 'count', count(*),
    'value', sum(i.value ->> '$.ecv'), 'valued', count(i.value ->> '$.ecv'),
    'provisional', count(*) FILTER (WHERE i.value ->> '$.ecv' IS NOT NULL AND json_array_length(i.value, '$.warnings') > 0)
  ) FROM json_each(s.value, '$.items') AS i
), s.value
FROM portfolios p, json_each(p.snapshots) AS s
WHERE p.snapshots IS NOT NULL AND json_type(p.snapshots) = 'array'
ORDER BY p.id, s.key;
--> statement-breakpoint
-- Keep the distinction between a portfolio with an empty list and one without the field.
UPDATE portfolios SET snapshots = '[]' WHERE snapshots IS NOT NULL AND json_type(snapshots) = 'array';
