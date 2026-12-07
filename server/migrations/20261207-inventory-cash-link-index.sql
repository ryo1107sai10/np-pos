-- Optional additive index for V6 bounded corrections; does not change prior rows.
CREATE INDEX IF NOT EXISTS np_inventory_movements_cash_link
ON np_inventory_movements(store_id,json_extract(payload,'$.cashMovementId'))
WHERE json_type(payload,'$.cashMovementId')='text';
