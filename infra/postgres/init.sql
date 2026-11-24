-- =========================================================
-- CHITCHAT POSTGRESQL DATABASE SCHEMA INITIALIZATION
-- Automatically executed by chitchat-postgres container
-- =========================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS chitchat_kv_store (
    collection_key VARCHAR(128) PRIMARY KEY,
    payload JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    username VARCHAR(64) UNIQUE NOT NULL,
    full_name VARCHAR(128) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    mobile VARCHAR(64),
    birthday VARCHAR(64),
    password_hash TEXT NOT NULL,
    avatar TEXT,
    cover_image TEXT,
    bio TEXT,
    status_message VARCHAR(255),
    presence VARCHAR(32) DEFAULT 'online',
    signal_keys JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversations (
    id VARCHAR(128) PRIMARY KEY,
    type VARCHAR(32) NOT NULL,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    is_private BOOLEAN DEFAULT FALSE,
    e2ee_enabled BOOLEAN DEFAULT TRUE,
    retention_seconds INTEGER DEFAULT 0,
    invite_code VARCHAR(64),
    participants JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    conversation_id VARCHAR(128) NOT NULL,
    sender_id VARCHAR(128) NOT NULL,
    sender_name VARCHAR(128),
    sender_username VARCHAR(64),
    text TEXT,
    message_type VARCHAR(32) DEFAULT 'text',
    attachments JSONB DEFAULT '[]'::jsonb,
    reactions JSONB DEFAULT '{}'::jsonb,
    read_by JSONB DEFAULT '[]'::jsonb,
    e2ee BOOLEAN DEFAULT TRUE,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id VARCHAR(128),
    event_type VARCHAR(64) NOT NULL,
    details TEXT,
    ip VARCHAR(64),
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conv_id ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id);

