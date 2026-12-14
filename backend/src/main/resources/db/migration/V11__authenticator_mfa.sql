ALTER TABLE users
    ADD COLUMN mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN mfa_secret_encrypted VARCHAR(512),
    ADD COLUMN mfa_pending_secret_encrypted VARCHAR(512);

CREATE TABLE user_mfa_recovery_codes (
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code_hash CHAR(64) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, code_hash)
);

ALTER TABLE login_activity_logs
    DROP CONSTRAINT login_activity_logs_failure_category_check;

ALTER TABLE login_activity_logs
    ADD CONSTRAINT login_activity_logs_failure_category_check
        CHECK (failure_category IN (
            'UNKNOWN_USER', 'INVALID_CREDENTIALS', 'ACCOUNT_LOCKED', 'ACCOUNT_DISABLED',
            'BLOCKED_IP', 'RATE_LIMITED', 'MFA_REQUIRED', 'INVALID_MFA_CODE'
        ));
