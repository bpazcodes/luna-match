CREATE TABLE `bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`match_id` text NOT NULL,
	`patient_ref` text NOT NULL,
	`clinician_id` text NOT NULL,
	`slot_id` text NOT NULL,
	`start` text NOT NULL,
	`end` text NOT NULL,
	`external_appointment_id` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `bookings_patient` ON `bookings` (`patient_ref`);--> statement-breakpoint
CREATE TABLE `clinicians` (
	`id` text PRIMARY KEY NOT NULL,
	`full_name` text NOT NULL,
	`role` text NOT NULL,
	`profile` text NOT NULL,
	`active_patients` integer NOT NULL,
	`matches_last_7d` integer NOT NULL,
	`accepting_new_patients` integer NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `engine_configs` (
	`version` integer PRIMARY KEY NOT NULL,
	`config` text NOT NULL,
	`active` integer NOT NULL,
	`note` text NOT NULL,
	`created_by` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `escalations` (
	`id` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`created_at` text NOT NULL,
	`status` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `explanations` (
	`key` text PRIMARY KEY NOT NULL,
	`match_id` text NOT NULL,
	`clinician_id` text NOT NULL,
	`text` text NOT NULL,
	`source` text NOT NULL,
	`model` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `match_runs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_at` text NOT NULL,
	`source` text NOT NULL,
	`patient_ref` text NOT NULL,
	`state` text NOT NULL,
	`appointment_type` text NOT NULL,
	`urgency_level` text NOT NULL,
	`config_version` integer NOT NULL,
	`result_count` integer NOT NULL,
	`top_clinician_id` text,
	`top_score` integer,
	`relaxed` text NOT NULL,
	`show_crisis_resources` integer NOT NULL,
	`supply_gap` integer NOT NULL,
	`latency_ms` real NOT NULL,
	`record` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `match_runs_created_at` ON `match_runs` (`created_at`);--> statement-breakpoint
CREATE INDEX `match_runs_patient` ON `match_runs` (`patient_ref`);--> statement-breakpoint
CREATE TABLE `overrides` (
	`id` text PRIMARY KEY NOT NULL,
	`data` text NOT NULL,
	`clinician_id` text NOT NULL,
	`revoked_at` text,
	`revoked_by` text
);
--> statement-breakpoint
CREATE TABLE `scheduling_appointments` (
	`id` text PRIMARY KEY NOT NULL,
	`slot_id` text NOT NULL,
	`clinician_id` text NOT NULL,
	`external_ref` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `scheduling_slots` (
	`id` text PRIMARY KEY NOT NULL,
	`clinician_id` text NOT NULL,
	`start` text NOT NULL,
	`end` text NOT NULL,
	`status` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `slots_clinician_start` ON `scheduling_slots` (`clinician_id`,`start`);--> statement-breakpoint
CREATE INDEX `slots_start` ON `scheduling_slots` (`start`);--> statement-breakpoint
CREATE TABLE `session_feedback` (
	`id` text PRIMARY KEY NOT NULL,
	`booking_id` text NOT NULL,
	`patient_ref` text NOT NULL,
	`clinician_id` text NOT NULL,
	`rating` integer NOT NULL,
	`continue_with_clinician` text NOT NULL,
	`reasons` text NOT NULL,
	`comment` text,
	`decision` text NOT NULL,
	`created_at` text NOT NULL
);
