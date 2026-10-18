CREATE TABLE `room` (
	`id` text PRIMARY KEY,
	`created_at` integer NOT NULL,
	`ttl_ms` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`occupied` integer DEFAULT false NOT NULL
);
