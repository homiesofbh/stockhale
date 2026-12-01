-- Preserve the approximate device location already attached to queued workspace changes.
-- Existing audit events remain readable and are marked as unavailable.
ALTER TABLE events
  ADD COLUMN IF NOT EXISTS location TEXT NOT NULL DEFAULT 'Unavailable';
