-- Purchases made offline at the newsstand reach the server later, maybe more than once (retries,
-- two tabs). Each one carries a random reference from the phone: the same reference is recorded once.
ALTER TABLE issue_version ADD COLUMN client_ref TEXT CHECK (client_ref IS NULL OR length(client_ref) = 36);
CREATE UNIQUE INDEX idx_issue_version_client_ref ON issue_version (issue_id, client_ref) WHERE client_ref IS NOT NULL;
