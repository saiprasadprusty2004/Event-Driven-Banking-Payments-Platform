INSERT INTO fraud_rules(id, rule_type, enabled, threshold_value, window_minutes, description, updated_at)
VALUES
('10000000-0000-0000-0000-000000000001', 'MAX_AMOUNT', true, 200000.00, NULL, 'Reject one transfer above this amount', CURRENT_TIMESTAMP),
('10000000-0000-0000-0000-000000000002', 'VELOCITY_COUNT', true, 5, 10, 'Maximum transfers in the rolling window', CURRENT_TIMESTAMP),
('10000000-0000-0000-0000-000000000003', 'DAILY_TOTAL', true, 500000.00, NULL, 'Maximum completed amount per customer per UTC day', CURRENT_TIMESTAMP),
('10000000-0000-0000-0000-000000000004', 'MIN_BENEFICIARY_AGE_MINUTES', true, 1, NULL, 'Minimum beneficiary age before first transfer', CURRENT_TIMESTAMP);
