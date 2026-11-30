ALTER TABLE `document_versions` ADD `kind` text DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE `documents` ADD `editing_since` integer;