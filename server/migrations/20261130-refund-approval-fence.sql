-- Database metadata only; existing canonical business snapshots remain unchanged.
ALTER TABLE np_stores ADD COLUMN refund_approval_not_before INTEGER NOT NULL DEFAULT 0 CHECK(refund_approval_not_before >= 0);
