CREATE TABLE `network_sample` (
	`t` integer NOT NULL,
	`room_id` text NOT NULL,
	`in_bytes` integer NOT NULL,
	`out_bytes` integer NOT NULL,
	`peers` integer NOT NULL,
	CONSTRAINT `network_sample_pk` PRIMARY KEY(`t`, `room_id`)
);
--> statement-breakpoint
CREATE TABLE `room_session` (
	`room_id` text PRIMARY KEY,
	`started_at` integer NOT NULL,
	`ended_at` integer
);
