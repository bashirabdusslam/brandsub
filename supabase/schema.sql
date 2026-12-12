-- BrandSub database schema (structure only, no data)
-- Exported read-only from Supabase project dkxsoeikkhoyqbjfxvce on 2026-12-12

create extension if not exists pgcrypto;
create extension if not exists "uuid-ossp";
create extension if not exists pg_net;
create extension if not exists pg_cron;

create schema if not exists brandsub_login_security;
create schema if not exists brandsub_notify;


-- TABLES
create table brandsub_login_security."limits" (
  "bucket_key" text not null,
  "failures" integer default 0 not null,
  "locked_until" timestamp with time zone,
  "lease_id" uuid,
  "lease_until" timestamp with time zone,
  "updated_at" timestamp with time zone default clock_timestamp() not null,
  constraint "limits_pkey" PRIMARY KEY (bucket_key),
  constraint "limits_bucket_key_check" CHECK ((bucket_key ~ '^[0-9a-f]{64}$'::text)),
  constraint "limits_failures_check" CHECK (((failures >= 0) AND (failures <= 5)))
);
alter table brandsub_login_security."limits" enable row level security;

create table brandsub_notify."devices" (
  "installation_id" uuid not null,
  "token" text not null,
  "user_id" uuid not null,
  "customer_id" uuid not null,
  "business_id" uuid not null,
  "session_id" uuid not null,
  "generation" uuid default gen_random_uuid() not null,
  "enabled" boolean default true not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "devices_token_key" UNIQUE (token),
  constraint "devices_pkey" PRIMARY KEY (installation_id),
  constraint "devices_token_check" CHECK (((length(token) >= 20) AND (length(token) <= 4096)))
);
alter table brandsub_notify."devices" enable row level security;

create table brandsub_notify."jobs" (
  "id" uuid default gen_random_uuid() not null,
  "message_id" uuid not null,
  "installation_id" uuid not null,
  "device_generation" uuid not null,
  "state" text default 'pending'::text not null,
  "attempts" integer default 0 not null,
  "due_at" timestamp with time zone default now() not null,
  "lease_id" uuid,
  "lease_until" timestamp with time zone,
  "result_code" text,
  "created_at" timestamp with time zone default now() not null,
  constraint "jobs_message_id_installation_id_key" UNIQUE (message_id, installation_id),
  constraint "jobs_pkey" PRIMARY KEY (id),
  constraint "jobs_state_check" CHECK ((state = ANY (ARRAY['pending'::text, 'leased'::text, 'sent'::text, 'retry'::text, 'failed'::text, 'skipped'::text])))
);
alter table brandsub_notify."jobs" enable row level security;

create table brandsub_notify."messages" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "sender_id" uuid not null,
  "request_id" uuid not null,
  "title" text not null,
  "body" text not null,
  "target_id" uuid,
  "created_at" timestamp with time zone default now() not null,
  "image_path" text,
  "push_preview" boolean default false not null,
  constraint "messages_business_id_request_id_key" UNIQUE (business_id, request_id),
  constraint "messages_pkey" PRIMARY KEY (id),
  constraint "messages_body_check" CHECK (((length(body) >= 1) AND (length(body) <= 1000))),
  constraint "messages_title_check" CHECK (((length(title) >= 1) AND (length(title) <= 100)))
);
alter table brandsub_notify."messages" enable row level security;

create table brandsub_notify."receipts" (
  "message_id" uuid not null,
  "customer_id" uuid not null,
  "read_at" timestamp with time zone,
  constraint "receipts_pkey" PRIMARY KEY (message_id, customer_id)
);
alter table brandsub_notify."receipts" enable row level security;

create table public."brandsub_airtime_purchases" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "customer_account_id" uuid not null,
  "wallet_id" uuid not null,
  "credential_id" uuid not null,
  "client_request_id" uuid not null,
  "provider_code" text not null,
  "network_code" text not null,
  "airtime_type" text default 'VTU'::text not null,
  "phone_number" text not null,
  "amount_kobo" bigint not null,
  "provider_cost_kobo" bigint,
  "provider_request_reference" text not null,
  "status" text default 'created'::text not null,
  "debit_ledger_entry_id" uuid,
  "processing_token" uuid,
  "processing_attempts" integer default 0 not null,
  "processing_started_at" timestamp with time zone,
  "last_result_code" text,
  "review_reason" text,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  "completed_at" timestamp with time zone,
  "refund_ledger_entry_id" uuid,
  constraint "brandsub_airtime_purchases_customer_account_id_client_reque_key" UNIQUE (customer_account_id, client_request_id),
  constraint "brandsub_airtime_purchases_debit_ledger_entry_id_key" UNIQUE (debit_ledger_entry_id),
  constraint "brandsub_airtime_purchases_provider_request_reference_key" UNIQUE (provider_request_reference),
  constraint "brandsub_airtime_purchases_refund_ledger_entry_id_key" UNIQUE (refund_ledger_entry_id),
  constraint "brandsub_airtime_purchases_pkey" PRIMARY KEY (id),
  constraint "brandsub_airtime_purchases_airtime_type_check" CHECK ((airtime_type = 'VTU'::text)),
  constraint "brandsub_airtime_purchases_amount_kobo_check" CHECK ((((amount_kobo >= 100) AND (amount_kobo <= 10000000)) AND ((amount_kobo % (100)::bigint) = 0))),
  constraint "brandsub_airtime_purchases_check" CHECK (((provider_cost_kobo >= 0) AND (provider_cost_kobo <= amount_kobo))),
  constraint "brandsub_airtime_purchases_check1" CHECK (((status = ANY (ARRAY['created'::text, 'review'::text])) OR (debit_ledger_entry_id IS NOT NULL))),
  constraint "brandsub_airtime_purchases_network_code_check" CHECK ((network_code = ANY (ARRAY['mtn'::text, 'airtel'::text, 'glo'::text, '9mobile'::text]))),
  constraint "brandsub_airtime_purchases_phone_number_check" CHECK ((phone_number ~ '^0[789][0-9]{9}$'::text)),
  constraint "brandsub_airtime_purchases_processing_attempts_check" CHECK (((processing_attempts >= 0) AND (processing_attempts <= 1))),
  constraint "brandsub_airtime_purchases_provider_code_check" CHECK ((provider_code = 'mkkdata'::text)),
  constraint "brandsub_airtime_purchases_provider_request_reference_check" CHECK ((provider_request_reference ~ '^bsair_[0-9a-f]{32}$'::text)),
  constraint "brandsub_airtime_purchases_status_check" CHECK ((status = ANY (ARRAY['created'::text, 'queued'::text, 'processing'::text, 'successful'::text, 'review'::text, 'refunded'::text]))),
  constraint "brandsub_airtime_refund_shape" CHECK ((((status = 'refunded'::text) AND (refund_ledger_entry_id IS NOT NULL) AND (debit_ledger_entry_id IS NOT NULL) AND (refund_ledger_entry_id <> debit_ledger_entry_id)) OR ((status <> 'refunded'::text) AND (refund_ledger_entry_id IS NULL))))
);
alter table public."brandsub_airtime_purchases" enable row level security;

create table public."brandsub_airtime_settings" (
  "business_id" uuid not null,
  "is_enabled" boolean default false not null,
  "min_amount_kobo" bigint default 10000 not null,
  "max_amount_kobo" bigint default 500000 not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "brandsub_airtime_settings_pkey" PRIMARY KEY (business_id),
  constraint "brandsub_airtime_limits" CHECK (((min_amount_kobo >= 100) AND (max_amount_kobo <= 10000000) AND (min_amount_kobo <= max_amount_kobo) AND ((min_amount_kobo % (100)::bigint) = 0) AND ((max_amount_kobo % (100)::bigint) = 0)))
);
alter table public."brandsub_airtime_settings" enable row level security;

create table public."brandsub_application_requests" (
  "owner_id" uuid not null,
  "request_id" uuid not null,
  "request" jsonb not null,
  "business_id" uuid not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "brandsub_application_requests_pkey" PRIMARY KEY (owner_id, request_id)
);
alter table public."brandsub_application_requests" enable row level security;

create table public."brandsub_billstack_connect_attempts" (
  "business_id" uuid not null,
  "last_attempt_at" timestamp with time zone not null,
  constraint "brandsub_billstack_connect_attempts_pkey" PRIMARY KEY (business_id)
);
alter table public."brandsub_billstack_connect_attempts" enable row level security;

create table public."brandsub_billstack_connections" (
  "business_id" uuid not null,
  "credential_id" uuid not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "brandsub_billstack_connections_pkey" PRIMARY KEY (business_id)
);
alter table public."brandsub_billstack_connections" enable row level security;

create table public."brandsub_billstack_credentials" (
  "id" uuid not null,
  "business_id" uuid not null,
  "encrypted_secret" text not null,
  "encryption_iv" text not null,
  "key_version" integer not null,
  "key_digest" text not null,
  "verification_status" text default 'saved'::text not null,
  "verified_at" timestamp with time zone,
  "created_at" timestamp with time zone default now() not null,
  constraint "brandsub_billstack_credentials_id_business_id_key" UNIQUE (id, business_id),
  constraint "brandsub_billstack_credentials_key_digest_key" UNIQUE (key_digest),
  constraint "brandsub_billstack_credentials_pkey" PRIMARY KEY (id),
  constraint "brandsub_billstack_credentials_check" CHECK (((verification_status <> 'verified'::text) OR (verified_at IS NOT NULL))),
  constraint "brandsub_billstack_credentials_encrypted_secret_check" CHECK (((length(encrypted_secret) >= 40) AND (length(encrypted_secret) <= 2048))),
  constraint "brandsub_billstack_credentials_encryption_iv_check" CHECK ((octet_length(decode(encryption_iv, 'base64'::text)) = 12)),
  constraint "brandsub_billstack_credentials_key_digest_check" CHECK ((key_digest ~ '^[a-f0-9]{64}$'::text)),
  constraint "brandsub_billstack_credentials_key_version_check" CHECK ((key_version = 1)),
  constraint "brandsub_billstack_credentials_verification_status_check" CHECK ((verification_status = ANY (ARRAY['saved'::text, 'verified'::text, 'disabled'::text])))
);
alter table public."brandsub_billstack_credentials" enable row level security;

create table public."brandsub_billstack_payment_events" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "virtual_account_id" uuid not null,
  "transaction_reference" text not null,
  "merchant_reference" text not null,
  "interbank_reference" text,
  "account_number" text not null,
  "reported_amount" text not null,
  "status" text default 'received'::text not null,
  "review_reason" text,
  "ledger_entry_id" uuid,
  "received_at" timestamp with time zone default now() not null,
  "credited_at" timestamp with time zone,
  "updated_at" timestamp with time zone default now() not null,
  "verified_at" timestamp with time zone,
  "verified_amount_text" text,
  "processing_token" uuid,
  "processing_until" timestamp with time zone,
  "processing_attempts" integer default 0 not null,
  "next_attempt_at" timestamp with time zone default now() not null,
  "last_processing_result" text,
  "funding_gross_kobo" bigint,
  "funding_fee_kobo" bigint,
  "funding_net_kobo" bigint,
  constraint "brandsub_billstack_event_reference_unique" UNIQUE (business_id, transaction_reference),
  constraint "brandsub_billstack_payment_events_ledger_entry_id_key" UNIQUE (ledger_entry_id),
  constraint "brandsub_billstack_payment_events_pkey" PRIMARY KEY (id),
  constraint "brandsub_billstack_event_amount_check" CHECK (((length(btrim(reported_amount)) >= 1) AND (length(btrim(reported_amount)) <= 100))),
  constraint "brandsub_billstack_event_credit_check" CHECK ((((status = 'credited'::text) AND (ledger_entry_id IS NOT NULL) AND (credited_at IS NOT NULL)) OR ((status = ANY (ARRAY['received'::text, 'review'::text])) AND (ledger_entry_id IS NULL) AND (credited_at IS NULL)))),
  constraint "brandsub_billstack_event_interbank_check" CHECK (((interbank_reference IS NULL) OR ((length(btrim(interbank_reference)) >= 1) AND (length(btrim(interbank_reference)) <= 200)))),
  constraint "brandsub_billstack_event_merchant_check" CHECK (((length(btrim(merchant_reference)) >= 1) AND (length(btrim(merchant_reference)) <= 200))),
  constraint "brandsub_billstack_event_number_check" CHECK ((account_number ~ '^[0-9]{10}$'::text)),
  constraint "brandsub_billstack_event_reference_check" CHECK (((length(btrim(transaction_reference)) >= 1) AND (length(btrim(transaction_reference)) <= 200))),
  constraint "brandsub_billstack_event_review_check" CHECK (((review_reason IS NULL) OR ((length(btrim(review_reason)) >= 1) AND (length(btrim(review_reason)) <= 500)))),
  constraint "brandsub_billstack_event_status_check" CHECK ((status = ANY (ARRAY['received'::text, 'review'::text, 'credited'::text])))
);
alter table public."brandsub_billstack_payment_events" enable row level security;

create table public."brandsub_billstack_virtual_accounts" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "customer_account_id" uuid not null,
  "user_id" uuid not null,
  "wallet_id" uuid not null,
  "credential_id" uuid not null,
  "bank_code" text not null,
  "request_reference" text default ('bsva_'::text || replace((gen_random_uuid())::text, '-'::text, ''::text)) not null,
  "provider_reference" text,
  "provision_token" uuid default gen_random_uuid() not null,
  "status" text default 'creating'::text not null,
  "account_number" text,
  "account_name" text,
  "bank_name" text,
  "created_at" timestamp with time zone default now() not null,
  "activated_at" timestamp with time zone,
  "updated_at" timestamp with time zone default now() not null,
  "review_reason" text,
  constraint "brandsub_billstack_virtual_account_bank_code_account_number_key" UNIQUE (bank_code, account_number),
  constraint "brandsub_billstack_virtual_accounts_id_business_id_key" UNIQUE (id, business_id),
  constraint "brandsub_billstack_virtual_accounts_request_reference_key" UNIQUE (request_reference),
  constraint "brandsub_billstack_virtual_accounts_wallet_id_bank_code_key" UNIQUE (wallet_id, bank_code),
  constraint "brandsub_billstack_virtual_accounts_pkey" PRIMARY KEY (id),
  constraint "brandsub_billstack_virtual_accounts_account_name_check" CHECK (((length(btrim(account_name)) >= 1) AND (length(btrim(account_name)) <= 500))),
  constraint "brandsub_billstack_virtual_accounts_account_number_check" CHECK ((account_number ~ '^[0-9]{10}$'::text)),
  constraint "brandsub_billstack_virtual_accounts_bank_code_check" CHECK ((bank_code = ANY (ARRAY['9PSB'::text, 'SAFEHAVEN'::text, 'PROVIDUS'::text, 'BANKLY'::text, 'PALMPAY'::text]))),
  constraint "brandsub_billstack_virtual_accounts_bank_name_check" CHECK (((length(btrim(bank_name)) >= 1) AND (length(btrim(bank_name)) <= 200))),
  constraint "brandsub_billstack_virtual_accounts_check" CHECK (((status <> 'active'::text) OR ((account_number IS NOT NULL) AND (account_name IS NOT NULL) AND (bank_name IS NOT NULL) AND (provider_reference IS NOT NULL) AND (activated_at IS NOT NULL)))),
  constraint "brandsub_billstack_virtual_accounts_provider_reference_check" CHECK (((provider_reference IS NULL) OR ((length(btrim(provider_reference)) >= 1) AND (length(btrim(provider_reference)) <= 200)))),
  constraint "brandsub_billstack_virtual_accounts_status_check" CHECK ((status = ANY (ARRAY['creating'::text, 'active'::text, 'failed'::text, 'review'::text, 'disabled'::text])))
);
alter table public."brandsub_billstack_virtual_accounts" enable row level security;

create table public."brandsub_business_app_themes" (
  "business_id" uuid not null,
  "theme_code" text default 'brandsub'::text not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "brandsub_business_app_themes_pkey" PRIMARY KEY (business_id),
  constraint "brandsub_business_app_themes_theme_code_check" CHECK ((theme_code = ANY (ARRAY['brandsub'::text, 'lunosub'::text])))
);
alter table public."brandsub_business_app_themes" enable row level security;

create table public."brandsub_business_branding" (
  "business_id" uuid not null,
  "display_name" text not null,
  "tagline" text default ''::text not null,
  "primary_color" text default '#2563EB'::text not null,
  "secondary_color" text default '#0F172A'::text not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  "logo_path" text,
  constraint "brandsub_business_branding_pkey" PRIMARY KEY (business_id),
  constraint "brandsub_business_branding_display_name_check" CHECK (((char_length(TRIM(BOTH FROM display_name)) >= 3) AND (char_length(TRIM(BOTH FROM display_name)) <= 80))),
  constraint "brandsub_business_branding_primary_color_check" CHECK ((primary_color ~ '^#[0-9A-Fa-f]{6}$'::text)),
  constraint "brandsub_business_branding_secondary_color_check" CHECK ((secondary_color ~ '^#[0-9A-Fa-f]{6}$'::text)),
  constraint "brandsub_business_branding_tagline_check" CHECK ((char_length(tagline) <= 160))
);
alter table public."brandsub_business_branding" enable row level security;

create table public."brandsub_business_contacts" (
  "business_id" uuid not null,
  "whatsapp_number" text,
  "phone_number" text,
  "support_email" text,
  "updated_at" timestamp with time zone default now() not null,
  constraint "brandsub_business_contacts_pkey" PRIMARY KEY (business_id),
  constraint "brandsub_contacts_email_format" CHECK (((support_email IS NULL) OR ((length(support_email) <= 254) AND (support_email !~ '[[:cntrl:][:space:]]'::text) AND (support_email ~ '^[^@]+@[^@.]+(\.[^@.]+)+$'::text)))),
  constraint "brandsub_contacts_phone_format" CHECK (((phone_number IS NULL) OR (phone_number ~ '^\+[1-9][0-9]{7,14}$'::text))),
  constraint "brandsub_contacts_whatsapp_format" CHECK (((whatsapp_number IS NULL) OR (whatsapp_number ~ '^\+[1-9][0-9]{7,14}$'::text)))
);
alter table public."brandsub_business_contacts" enable row level security;

create table public."brandsub_business_funding_banks" (
  "business_id" uuid not null,
  "allowed_banks" text[] default ARRAY['9PSB'::text, 'SAFEHAVEN'::text, 'PROVIDUS'::text] not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "brandsub_business_funding_banks_pkey" PRIMARY KEY (business_id),
  constraint "brandsub_funding_bank_whitelist" CHECK (((allowed_banks <@ ARRAY['9PSB'::text, 'SAFEHAVEN'::text, 'PROVIDUS'::text]) AND (array_position(allowed_banks, NULL::text) IS NULL)))
);
alter table public."brandsub_business_funding_banks" enable row level security;

create table public."brandsub_business_provider_routes" (
  "business_id" uuid not null,
  "service_code" text not null,
  "provider_code" text not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "brandsub_business_provider_routes_pkey" PRIMARY KEY (business_id, service_code),
  constraint "brandsub_business_provider_routes_provider_code_check" CHECK ((provider_code = ANY (ARRAY['mkkdata'::text, 'smeplug'::text]))),
  constraint "brandsub_business_provider_routes_service_code_check" CHECK ((service_code = ANY (ARRAY['data'::text, 'airtime'::text, 'cable'::text, 'electricity'::text])))
);
alter table public."brandsub_business_provider_routes" enable row level security;

create table public."brandsub_business_services" (
  "business_id" uuid not null,
  "service_code" text not null,
  "is_enabled" boolean default false not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "brandsub_business_services_pkey" PRIMARY KEY (business_id, service_code),
  constraint "brandsub_business_services_service_code_check" CHECK ((service_code = ANY (ARRAY['data'::text, 'airtime'::text, 'cable'::text, 'electricity'::text])))
);
alter table public."brandsub_business_services" enable row level security;

create table public."brandsub_customer_accounts" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "user_id" uuid not null,
  "display_name" text not null,
  "account_status" text default 'active'::text not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  "username" text,
  "phone_number" text,
  constraint "brandsub_customer_accounts_business_id_user_id_key" UNIQUE (business_id, user_id),
  constraint "brandsub_customer_accounts_pkey" PRIMARY KEY (id),
  constraint "brandsub_customer_accounts_account_status_check" CHECK ((account_status = ANY (ARRAY['active'::text, 'blocked'::text]))),
  constraint "brandsub_customer_accounts_display_name_check" CHECK (((char_length(btrim(display_name)) >= 2) AND (char_length(btrim(display_name)) <= 80)))
);
alter table public."brandsub_customer_accounts" enable row level security;

create table public."brandsub_customer_login_limits" (
  "bucket_key" text not null,
  "window_started_at" timestamp with time zone default now() not null,
  "attempts" integer default 0 not null,
  constraint "brandsub_customer_login_limits_pkey" PRIMARY KEY (bucket_key),
  constraint "brandsub_customer_login_limits_attempts_check" CHECK ((attempts >= 0)),
  constraint "brandsub_customer_login_limits_bucket_key_check" CHECK ((bucket_key ~ '^[0-9a-f]{64}$'::text))
);
alter table public."brandsub_customer_login_limits" enable row level security;

create table public."brandsub_customer_phone_logins" (
  "phone_number" text not null,
  "customer_account_id" uuid not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "brandsub_customer_phone_logins_pkey" PRIMARY KEY (phone_number),
  constraint "brandsub_phone_login_number_check" CHECK ((phone_number ~ '^0[789][0-9]{9}$'::text))
);
alter table public."brandsub_customer_phone_logins" enable row level security;

create table public."brandsub_customer_tier_members" (
  "customer_account_id" uuid not null,
  "business_id" uuid not null,
  "tier_id" uuid not null,
  constraint "brandsub_customer_tier_members_pkey" PRIMARY KEY (customer_account_id)
);
alter table public."brandsub_customer_tier_members" enable row level security;

create table public."brandsub_customer_tiers" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "name" text not null,
  constraint "brandsub_customer_tiers_business_id_id_key" UNIQUE (business_id, id),
  constraint "brandsub_customer_tiers_pkey" PRIMARY KEY (id),
  constraint "brandsub_customer_tiers_name_check" CHECK (((length(btrim(name)) >= 1) AND (length(btrim(name)) <= 60)))
);
alter table public."brandsub_customer_tiers" enable row level security;

create table public."brandsub_customer_transaction_pins" (
  "customer_account_id" uuid not null,
  "pin_hash" text not null,
  "failed_attempts" integer default 0 not null,
  "locked_until" timestamp with time zone,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "brandsub_customer_transaction_pins_pkey" PRIMARY KEY (customer_account_id),
  constraint "brandsub_customer_transaction_pins_failed_attempts_check" CHECK ((failed_attempts >= 0)),
  constraint "brandsub_transaction_pin_hash_check" CHECK (((char_length(pin_hash) = 60) AND ("left"(pin_hash, 4) = ANY (ARRAY['$2a$'::text, '$2b$'::text, '$2y$'::text]))))
);
alter table public."brandsub_customer_transaction_pins" enable row level security;

create table public."brandsub_customer_wallets" (
  "id" uuid default gen_random_uuid() not null,
  "customer_account_id" uuid not null,
  "currency" text default 'NGN'::text not null,
  "status" text default 'pending'::text not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "brandsub_customer_wallets_customer_account_id_currency_key" UNIQUE (customer_account_id, currency),
  constraint "brandsub_customer_wallets_pkey" PRIMARY KEY (id),
  constraint "brandsub_customer_wallets_currency_check" CHECK ((currency = 'NGN'::text)),
  constraint "brandsub_customer_wallets_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'frozen'::text])))
);
alter table public."brandsub_customer_wallets" enable row level security;

create table public."brandsub_data_plans" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "provider_code" text not null,
  "provider_plan_id" text not null,
  "network_code" text not null,
  "plan_name" text not null,
  "plan_type" text default 'OTHER'::text not null,
  "validity" text,
  "provider_price" numeric(12,2),
  "selling_price" numeric(12,2),
  "is_enabled" boolean default false not null,
  "provider_verified_at" timestamp with time zone,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  "catalog_source" text default 'reference'::text not null,
  "manual_confirmed_at" timestamp with time zone,
  constraint "brandsub_data_plans_business_id_provider_code_network_code__key" UNIQUE (business_id, provider_code, network_code, provider_plan_id),
  constraint "brandsub_data_plans_pkey" PRIMARY KEY (id),
  constraint "brandsub_data_plans_catalog_source_check" CHECK ((catalog_source = ANY (ARRAY['reference'::text, 'manual'::text, 'provider_sync'::text]))),
  constraint "brandsub_data_plans_network_code_check" CHECK ((network_code = ANY (ARRAY['mtn'::text, 'airtel'::text, 'glo'::text, '9mobile'::text]))),
  constraint "brandsub_data_plans_plan_name_check" CHECK (((length(plan_name) >= 1) AND (length(plan_name) <= 160))),
  constraint "brandsub_data_plans_provider_code_check" CHECK ((provider_code = ANY (ARRAY['mkkdata'::text, 'smeplug'::text]))),
  constraint "brandsub_data_plans_provider_plan_id_check" CHECK (((length(provider_plan_id) >= 1) AND (length(provider_plan_id) <= 120))),
  constraint "brandsub_data_plans_provider_price_check" CHECK (((provider_price IS NULL) OR (provider_price >= (0)::numeric))),
  constraint "brandsub_data_plans_selling_price_check" CHECK (((selling_price IS NULL) OR (selling_price >= (0)::numeric)))
);
alter table public."brandsub_data_plans" enable row level security;

create table public."brandsub_data_purchases" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "customer_account_id" uuid not null,
  "wallet_id" uuid not null,
  "plan_id" uuid not null,
  "credential_id" uuid not null,
  "client_request_id" uuid not null,
  "provider_code" text not null,
  "provider_plan_id" text not null,
  "network_code" text not null,
  "plan_name" text not null,
  "phone_number" text not null,
  "amount_kobo" bigint not null,
  "provider_cost_kobo" bigint,
  "status" text default 'created'::text not null,
  "provider_request_reference" text not null,
  "provider_transaction_reference" text,
  "debit_ledger_entry_id" uuid,
  "refund_ledger_entry_id" uuid,
  "processing_token" uuid,
  "processing_started_at" timestamp with time zone,
  "processing_attempts" integer default 0 not null,
  "next_check_at" timestamp with time zone,
  "last_result_code" text,
  "review_reason" text,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  "completed_at" timestamp with time zone,
  constraint "brandsub_data_purchase_provider_ref_unique" UNIQUE (provider_request_reference),
  constraint "brandsub_data_purchase_request_unique" UNIQUE (customer_account_id, client_request_id),
  constraint "brandsub_data_purchases_debit_ledger_entry_id_key" UNIQUE (debit_ledger_entry_id),
  constraint "brandsub_data_purchases_refund_ledger_entry_id_key" UNIQUE (refund_ledger_entry_id),
  constraint "brandsub_data_purchases_pkey" PRIMARY KEY (id),
  constraint "brandsub_data_purchase_amount_check" CHECK (((amount_kobo > 0) AND (amount_kobo <= '9000000000000000'::bigint))),
  constraint "brandsub_data_purchase_attempts_check" CHECK ((processing_attempts >= 0)),
  constraint "brandsub_data_purchase_cost_check" CHECK (((provider_cost_kobo IS NULL) OR ((provider_cost_kobo >= 0) AND (provider_cost_kobo <= '9000000000000000'::bigint)))),
  constraint "brandsub_data_purchase_debit_check" CHECK (((status = ANY (ARRAY['created'::text, 'failed'::text, 'review'::text])) OR (debit_ledger_entry_id IS NOT NULL))),
  constraint "brandsub_data_purchase_distinct_entries_check" CHECK (((refund_ledger_entry_id IS NULL) OR (refund_ledger_entry_id <> debit_ledger_entry_id))),
  constraint "brandsub_data_purchase_phone_check" CHECK ((phone_number ~ '^0[789][0-9]{9}$'::text)),
  constraint "brandsub_data_purchase_refund_check" CHECK ((((status = 'refunded'::text) AND (debit_ledger_entry_id IS NOT NULL) AND (refund_ledger_entry_id IS NOT NULL)) OR ((status <> 'refunded'::text) AND (refund_ledger_entry_id IS NULL)))),
  constraint "brandsub_data_purchase_snapshot_check" CHECK ((((char_length(btrim(provider_code)) >= 1) AND (char_length(btrim(provider_code)) <= 80)) AND ((char_length(btrim(provider_plan_id)) >= 1) AND (char_length(btrim(provider_plan_id)) <= 200)) AND ((char_length(btrim(network_code)) >= 1) AND (char_length(btrim(network_code)) <= 80)) AND ((char_length(btrim(plan_name)) >= 1) AND (char_length(btrim(plan_name)) <= 500)) AND ((char_length(btrim(provider_request_reference)) >= 8) AND (char_length(btrim(provider_request_reference)) <= 200)))),
  constraint "brandsub_data_purchase_status_check" CHECK ((status = ANY (ARRAY['created'::text, 'queued'::text, 'processing'::text, 'pending'::text, 'successful'::text, 'failed'::text, 'refunded'::text, 'review'::text])))
);
alter table public."brandsub_data_purchases" enable row level security;

create table public."brandsub_flutterwave_connect_attempts" (
  "business_id" uuid not null,
  "last_attempt_at" timestamp with time zone not null,
  constraint "brandsub_flutterwave_connect_attempts_pkey" PRIMARY KEY (business_id)
);
alter table public."brandsub_flutterwave_connect_attempts" enable row level security;

create table public."brandsub_flutterwave_connections" (
  "business_id" uuid not null,
  "mode" text default 'test'::text not null,
  "encrypted_secret" text not null,
  "encryption_iv" text not null,
  "key_version" integer not null,
  "key_digest" text not null,
  "verified_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "brandsub_flutterwave_connections_key_digest_key" UNIQUE (key_digest),
  constraint "brandsub_flutterwave_connections_pkey" PRIMARY KEY (business_id),
  constraint "brandsub_flutterwave_connections_key_version_check" CHECK ((key_version = 1)),
  constraint "brandsub_flutterwave_connections_mode_check" CHECK ((mode = ANY (ARRAY['test'::text, 'live'::text])))
);
alter table public."brandsub_flutterwave_connections" enable row level security;

create table public."brandsub_flutterwave_funding" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "customer_account_id" uuid not null,
  "user_id" uuid not null,
  "wallet_id" uuid not null,
  "tx_ref" text default ('bsf_'::text || replace((gen_random_uuid())::text, '-'::text, ''::text)) not null,
  "request_id" uuid not null,
  "mode" text not null,
  "currency" text default 'NGN'::text not null,
  "amount_kobo" bigint not null,
  "status" text default 'created'::text not null,
  "checkout_url" text,
  "gateway_transaction_id" bigint,
  "encrypted_secret" text not null,
  "encryption_iv" text not null,
  "key_version" integer not null,
  "key_digest" text not null,
  "ledger_entry_id" uuid,
  "created_at" timestamp with time zone default now() not null,
  "initialized_at" timestamp with time zone,
  "verified_at" timestamp with time zone,
  "credited_at" timestamp with time zone,
  "updated_at" timestamp with time zone default now() not null,
  "verification_requested_at" timestamp with time zone,
  constraint "brandsub_flutterwave_funding_gateway_transaction_id_key" UNIQUE (gateway_transaction_id),
  constraint "brandsub_flutterwave_funding_ledger_entry_id_key" UNIQUE (ledger_entry_id),
  constraint "brandsub_flutterwave_funding_tx_ref_key" UNIQUE (tx_ref),
  constraint "brandsub_flw_funding_request_unique" UNIQUE (user_id, business_id, request_id),
  constraint "brandsub_flutterwave_funding_pkey" PRIMARY KEY (id),
  constraint "brandsub_flutterwave_funding_amount_kobo_check" CHECK (((amount_kobo > 0) AND (amount_kobo <= '9000000000000000'::bigint))),
  constraint "brandsub_flutterwave_funding_currency_check" CHECK ((currency = 'NGN'::text)),
  constraint "brandsub_flutterwave_funding_encrypted_secret_check" CHECK (((length(encrypted_secret) >= 40) AND (length(encrypted_secret) <= 2048))),
  constraint "brandsub_flutterwave_funding_encryption_iv_check" CHECK ((octet_length(decode(encryption_iv, 'base64'::text)) = 12)),
  constraint "brandsub_flutterwave_funding_gateway_transaction_id_check" CHECK ((gateway_transaction_id > 0)),
  constraint "brandsub_flutterwave_funding_key_digest_check" CHECK ((key_digest ~ '^[a-f0-9]{64}$'::text)),
  constraint "brandsub_flutterwave_funding_key_version_check" CHECK ((key_version = 1)),
  constraint "brandsub_flutterwave_funding_mode_check" CHECK ((mode = 'live'::text)),
  constraint "brandsub_flutterwave_funding_status_check" CHECK ((status = ANY (ARRAY['created'::text, 'initialized'::text, 'verified'::text, 'credited'::text, 'failed'::text]))),
  constraint "brandsub_flw_funding_credit_shape" CHECK ((((status = 'credited'::text) AND (ledger_entry_id IS NOT NULL) AND (credited_at IS NOT NULL)) OR ((status <> 'credited'::text) AND (ledger_entry_id IS NULL) AND (credited_at IS NULL)))),
  constraint "brandsub_flw_funding_verification_shape" CHECK (((status <> ALL (ARRAY['verified'::text, 'credited'::text])) OR ((gateway_transaction_id IS NOT NULL) AND (verified_at IS NOT NULL))))
);
alter table public."brandsub_flutterwave_funding" enable row level security;

create table public."brandsub_flutterwave_webhook_settings" (
  "business_id" uuid not null,
  "secret_digest" text not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "brandsub_flutterwave_webhook_settings_pkey" PRIMARY KEY (business_id),
  constraint "brandsub_flutterwave_webhook_settings_secret_digest_check" CHECK ((secret_digest ~ '^[a-f0-9]{64}$'::text))
);
alter table public."brandsub_flutterwave_webhook_settings" enable row level security;

create table public."brandsub_owner_actions" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "actor_id" uuid not null,
  "request_id" uuid not null,
  "customer_account_id" uuid,
  "action" text not null,
  "details" jsonb not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "brandsub_owner_actions_business_id_request_id_key" UNIQUE (business_id, request_id),
  constraint "brandsub_owner_actions_pkey" PRIMARY KEY (id)
);
alter table public."brandsub_owner_actions" enable row level security;

create table public."brandsub_paystack_connect_attempts" (
  "business_id" uuid not null,
  "last_attempt_at" timestamp with time zone not null,
  constraint "brandsub_paystack_connect_attempts_pkey" PRIMARY KEY (business_id)
);
alter table public."brandsub_paystack_connect_attempts" enable row level security;

create table public."brandsub_paystack_connections" (
  "business_id" uuid not null,
  "mode" text default 'test'::text not null,
  "encrypted_secret" text not null,
  "encryption_iv" text not null,
  "key_version" integer not null,
  "key_digest" text not null,
  "verified_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "brandsub_paystack_connections_key_digest_key" UNIQUE (key_digest),
  constraint "brandsub_paystack_connections_pkey" PRIMARY KEY (business_id),
  constraint "brandsub_paystack_connections_key_version_check" CHECK ((key_version = 1)),
  constraint "brandsub_paystack_connections_mode_check" CHECK ((mode = ANY (ARRAY['test'::text, 'live'::text])))
);
alter table public."brandsub_paystack_connections" enable row level security;

create table public."brandsub_pin_reset_limits" (
  "user_id" uuid not null,
  "window_started_at" timestamp with time zone default now() not null,
  "sends" integer default 0 not null,
  "attempts" integer default 0 not null,
  "last_sent_at" timestamp with time zone,
  constraint "brandsub_pin_reset_limits_pkey" PRIMARY KEY (user_id),
  constraint "brandsub_pin_reset_limits_attempts_check" CHECK ((attempts >= 0)),
  constraint "brandsub_pin_reset_limits_sends_check" CHECK ((sends >= 0))
);
alter table public."brandsub_pin_reset_limits" enable row level security;

create table public."brandsub_platform_audit" (
  "id" uuid default gen_random_uuid() not null,
  "actor_id" uuid,
  "business_id" uuid,
  "request_id" uuid,
  "action" text not null,
  "reason" text not null,
  "details" jsonb not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "brandsub_platform_audit_actor_id_request_id_key" UNIQUE (actor_id, request_id),
  constraint "brandsub_platform_audit_pkey" PRIMARY KEY (id)
);
alter table public."brandsub_platform_audit" enable row level security;

create table public."brandsub_platform_checkouts" (
  "payment_id" uuid not null,
  "mode" text default 'live'::text not null,
  "payer_email" text not null,
  "init_state" text default 'new'::text not null,
  "claim_token" uuid,
  "claimed_at" timestamp with time zone,
  "provider_transaction_id" text,
  "verified_live_at" timestamp with time zone,
  "applied_at" timestamp with time zone,
  "created_at" timestamp with time zone default now() not null,
  constraint "brandsub_platform_checkouts_provider_transaction_id_key" UNIQUE (provider_transaction_id),
  constraint "brandsub_platform_checkouts_pkey" PRIMARY KEY (payment_id),
  constraint "brandsub_platform_checkouts_init_state_check" CHECK ((init_state = ANY (ARRAY['new'::text, 'claimed'::text, 'ready'::text, 'review'::text]))),
  constraint "brandsub_platform_checkouts_mode_check" CHECK ((mode = 'live'::text))
);
alter table public."brandsub_platform_checkouts" enable row level security;

create table public."brandsub_provider_applications" (
  "business_id" uuid not null,
  "review_status" text default 'pending_review'::text not null,
  "moderation_status" text default 'normal'::text not null,
  "contact_name" text,
  "contact_phone" text,
  "contact_email" text,
  "business_address" text,
  "description" text,
  "terms_version" text,
  "completed_at" timestamp with time zone,
  "reviewed_at" timestamp with time zone,
  "reviewed_by" uuid,
  "review_reason" text,
  "moderation_reason" text,
  "legacy_approved" boolean default false not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "brandsub_provider_applications_pkey" PRIMARY KEY (business_id),
  constraint "brandsub_provider_applications_moderation_status_check" CHECK ((moderation_status = ANY (ARRAY['normal'::text, 'suspended'::text, 'blocked'::text]))),
  constraint "brandsub_provider_applications_review_status_check" CHECK ((review_status = ANY (ARRAY['pending_review'::text, 'approved'::text, 'rejected'::text])))
);
alter table public."brandsub_provider_applications" enable row level security;

create table public."brandsub_provider_credentials" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "provider_code" text not null,
  "encrypted_token" text not null,
  "encryption_iv" text not null,
  "key_version" integer default 1 not null,
  "connection_status" text default 'not_tested'::text not null,
  "last_tested_at" timestamp with time zone,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "brandsub_provider_credentials_business_id_provider_code_key" UNIQUE (business_id, provider_code),
  constraint "brandsub_provider_credentials_pkey" PRIMARY KEY (id),
  constraint "brandsub_provider_credentials_connection_status_check" CHECK ((connection_status = ANY (ARRAY['not_tested'::text, 'connected'::text, 'failed'::text]))),
  constraint "brandsub_provider_credentials_key_version_check" CHECK ((key_version > 0)),
  constraint "brandsub_provider_credentials_provider_code_check" CHECK ((provider_code = ANY (ARRAY['mkkdata'::text, 'smeplug'::text])))
);
alter table public."brandsub_provider_credentials" enable row level security;

create table public."brandsub_public_storefronts" (
  "business_id" uuid not null,
  "is_published" boolean default false not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "brandsub_public_storefronts_pkey" PRIMARY KEY (business_id)
);
alter table public."brandsub_public_storefronts" enable row level security;

create table public."brandsub_purchase_resolutions" (
  "business_id" uuid not null,
  "service" text not null,
  "purchase_id" uuid not null,
  "outcome" text not null,
  "action_id" uuid not null,
  constraint "brandsub_purchase_resolutions_action_id_key" UNIQUE (action_id),
  constraint "brandsub_purchase_resolutions_pkey" PRIMARY KEY (service, purchase_id),
  constraint "brandsub_purchase_resolutions_outcome_check" CHECK ((outcome = ANY (ARRAY['successful'::text, 'refunded'::text]))),
  constraint "brandsub_purchase_resolutions_service_check" CHECK ((service = ANY (ARRAY['data'::text, 'airtime'::text])))
);
alter table public."brandsub_purchase_resolutions" enable row level security;

create table public."brandsub_purchase_settings" (
  "business_id" uuid not null,
  "data_enabled" boolean default false not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "brandsub_purchase_settings_pkey" PRIMARY KEY (business_id)
);
alter table public."brandsub_purchase_settings" enable row level security;

create table public."brandsub_tier_data_prices" (
  "business_id" uuid not null,
  "tier_id" uuid not null,
  "plan_id" uuid not null,
  "selling_price" numeric(16,2) not null,
  constraint "brandsub_tier_data_prices_pkey" PRIMARY KEY (tier_id, plan_id),
  constraint "brandsub_tier_data_prices_selling_price_check" CHECK (((selling_price > (0)::numeric) AND ((selling_price)::text <> ALL (ARRAY['NaN'::text, 'Infinity'::text, '-Infinity'::text]))))
);
alter table public."brandsub_tier_data_prices" enable row level security;

create table public."brandsub_wallet_ledger" (
  "id" uuid default gen_random_uuid() not null,
  "wallet_id" uuid not null,
  "operation" text not null,
  "wallet_delta_kobo" bigint not null,
  "clearing_delta_kobo" bigint generated always as ((- wallet_delta_kobo)) stored,
  "clearing_account" text not null,
  "idempotency_key" text not null,
  "source" text not null,
  "external_reference" text not null,
  "original_entry_id" uuid,
  "created_at" timestamp with time zone default now() not null,
  constraint "brandsub_wallet_ledger_idempotency_key_key" UNIQUE (idempotency_key),
  constraint "brandsub_wallet_ledger_source_operation_external_reference_key" UNIQUE (source, operation, external_reference),
  constraint "brandsub_wallet_ledger_pkey" PRIMARY KEY (id),
  constraint "brandsub_wallet_ledger_clearing_account_check" CHECK ((clearing_account = ANY (ARRAY['payment_clearing'::text, 'purchase_clearing'::text]))),
  constraint "brandsub_wallet_ledger_external_reference_check" CHECK (((char_length(btrim(external_reference)) >= 1) AND (char_length(btrim(external_reference)) <= 200))),
  constraint "brandsub_wallet_ledger_idempotency_key_check" CHECK (((char_length(btrim(idempotency_key)) >= 8) AND (char_length(btrim(idempotency_key)) <= 200))),
  constraint "brandsub_wallet_ledger_operation_check" CHECK ((operation = ANY (ARRAY['funding'::text, 'purchase'::text, 'refund'::text]))),
  constraint "brandsub_wallet_ledger_posting_shape_check" CHECK ((((operation = 'funding'::text) AND (wallet_delta_kobo > 0) AND (clearing_account = 'payment_clearing'::text) AND (original_entry_id IS NULL)) OR ((operation = 'purchase'::text) AND (wallet_delta_kobo < 0) AND (clearing_account = 'purchase_clearing'::text) AND (original_entry_id IS NULL)) OR ((operation = 'refund'::text) AND (wallet_delta_kobo > 0) AND (clearing_account = 'purchase_clearing'::text) AND (original_entry_id IS NOT NULL)))),
  constraint "brandsub_wallet_ledger_source_check" CHECK (((char_length(btrim(source)) >= 2) AND (char_length(btrim(source)) <= 80))),
  constraint "brandsub_wallet_ledger_wallet_delta_kobo_check" CHECK ((((wallet_delta_kobo >= '-9000000000000000'::bigint) AND (wallet_delta_kobo <= '9000000000000000'::bigint)) AND (wallet_delta_kobo <> 0)))
);
alter table public."brandsub_wallet_ledger" enable row level security;

create table public."business_members" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "user_id" uuid not null,
  "role" text default 'staff'::text not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "business_members_business_id_user_id_key" UNIQUE (business_id, user_id),
  constraint "business_members_pkey" PRIMARY KEY (id),
  constraint "business_members_role_check" CHECK ((role = ANY (ARRAY['owner'::text, 'admin'::text, 'staff'::text])))
);
alter table public."business_members" enable row level security;

create table public."business_payments" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "user_id" uuid not null,
  "plan_id" uuid not null,
  "payment_type" text not null,
  "gateway" text default 'paystack'::text not null,
  "payment_reference" text not null,
  "amount_kobo" bigint not null,
  "currency" text default 'NGN'::text not null,
  "status" text default 'pending'::text not null,
  "verified_at" timestamp with time zone,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  "duration_months" integer,
  "authorization_url" text,
  "checkout_initialized_at" timestamp with time zone,
  constraint "business_payment_reference_unique" UNIQUE (gateway, payment_reference),
  constraint "business_payments_pkey" PRIMARY KEY (id),
  constraint "business_payment_verified_check" CHECK (((status <> 'verified'::text) OR (verified_at IS NOT NULL))),
  constraint "business_payments_amount_kobo_check" CHECK ((amount_kobo > 0)),
  constraint "business_payments_currency_check" CHECK ((currency = 'NGN'::text)),
  constraint "business_payments_duration_months_check" CHECK (((duration_months >= 1) AND (duration_months <= 120))),
  constraint "business_payments_gateway_check" CHECK ((gateway ~ '^[a-z][a-z0-9_-]{1,39}$'::text)),
  constraint "business_payments_payment_type_check" CHECK ((payment_type = ANY (ARRAY['registration'::text, 'renewal'::text]))),
  constraint "business_payments_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'verified'::text, 'failed'::text])))
);
alter table public."business_payments" enable row level security;

create table public."business_subscriptions" (
  "id" uuid default gen_random_uuid() not null,
  "business_id" uuid not null,
  "plan_id" uuid not null,
  "billing_type" text not null,
  "amount_kobo" bigint not null,
  "status" text default 'pending'::text not null,
  "payment_reference" text,
  "starts_at" timestamp with time zone,
  "expires_at" timestamp with time zone,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "business_subscriptions_payment_reference_key" UNIQUE (payment_reference),
  constraint "business_subscriptions_pkey" PRIMARY KEY (id),
  constraint "active_subscription_dates_check" CHECK (((status <> 'active'::text) OR ((starts_at IS NOT NULL) AND (expires_at IS NOT NULL) AND (expires_at > starts_at)))),
  constraint "business_subscriptions_amount_kobo_check" CHECK ((amount_kobo >= 0)),
  constraint "business_subscriptions_billing_type_check" CHECK ((billing_type = ANY (ARRAY['registration'::text, 'renewal'::text]))),
  constraint "business_subscriptions_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'expired'::text, 'cancelled'::text])))
);
alter table public."business_subscriptions" enable row level security;

create table public."businesses" (
  "id" uuid default gen_random_uuid() not null,
  "business_name" text not null,
  "business_slug" text not null,
  "owner_id" uuid not null,
  "status" text default 'pending'::text not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "businesses_business_slug_key" UNIQUE (business_slug),
  constraint "businesses_pkey" PRIMARY KEY (id),
  constraint "businesses_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'suspended'::text, 'disabled'::text])))
);
alter table public."businesses" enable row level security;

create table public."platform_admins" (
  "user_id" uuid not null,
  "created_at" timestamp with time zone default now() not null,
  constraint "platform_admins_pkey" PRIMARY KEY (user_id)
);
alter table public."platform_admins" enable row level security;

create table public."subscription_plans" (
  "id" uuid default gen_random_uuid() not null,
  "code" text not null,
  "name" text not null,
  "registration_price_kobo" bigint default 1000000 not null,
  "renewal_price_kobo" bigint default 1000000 not null,
  "duration_months" integer default 12 not null,
  "currency" text default 'NGN'::text not null,
  "is_active" boolean default true not null,
  "created_at" timestamp with time zone default now() not null,
  "updated_at" timestamp with time zone default now() not null,
  constraint "subscription_plans_code_key" UNIQUE (code),
  constraint "subscription_plans_pkey" PRIMARY KEY (id),
  constraint "subscription_plans_currency_check" CHECK ((currency = 'NGN'::text)),
  constraint "subscription_plans_duration_months_check" CHECK (((duration_months >= 1) AND (duration_months <= 120))),
  constraint "subscription_plans_registration_price_kobo_check" CHECK ((registration_price_kobo >= 0)),
  constraint "subscription_plans_renewal_price_kobo_check" CHECK ((renewal_price_kobo >= 0))
);
alter table public."subscription_plans" enable row level security;

-- FOREIGN KEYS
alter table public."businesses" add constraint "businesses_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id);
alter table public."business_members" add constraint "business_members_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."business_members" add constraint "business_members_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id);
alter table public."business_subscriptions" add constraint "business_subscriptions_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id);
alter table public."business_subscriptions" add constraint "business_subscriptions_plan_id_fkey" FOREIGN KEY (plan_id) REFERENCES subscription_plans(id);
alter table public."platform_admins" add constraint "platform_admins_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."business_payments" add constraint "business_payments_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id);
alter table public."business_payments" add constraint "business_payments_plan_id_fkey" FOREIGN KEY (plan_id) REFERENCES subscription_plans(id);
alter table public."business_payments" add constraint "business_payments_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id);
alter table public."brandsub_business_branding" add constraint "brandsub_business_branding_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."brandsub_business_services" add constraint "brandsub_business_services_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."brandsub_business_provider_routes" add constraint "brandsub_business_provider_routes_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."brandsub_provider_credentials" add constraint "brandsub_provider_credentials_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."brandsub_data_plans" add constraint "brandsub_data_plans_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."brandsub_customer_accounts" add constraint "brandsub_customer_accounts_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."brandsub_customer_accounts" add constraint "brandsub_customer_accounts_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."brandsub_public_storefronts" add constraint "brandsub_public_storefronts_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."brandsub_customer_wallets" add constraint "brandsub_customer_wallets_customer_account_id_fkey" FOREIGN KEY (customer_account_id) REFERENCES brandsub_customer_accounts(id) ON DELETE RESTRICT;
alter table public."brandsub_wallet_ledger" add constraint "brandsub_wallet_ledger_original_entry_id_fkey" FOREIGN KEY (original_entry_id) REFERENCES brandsub_wallet_ledger(id) ON DELETE RESTRICT;
alter table public."brandsub_wallet_ledger" add constraint "brandsub_wallet_ledger_wallet_id_fkey" FOREIGN KEY (wallet_id) REFERENCES brandsub_customer_wallets(id) ON DELETE RESTRICT;
alter table public."brandsub_paystack_connections" add constraint "brandsub_paystack_connections_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT;
alter table public."brandsub_paystack_connect_attempts" add constraint "brandsub_paystack_connect_attempts_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."brandsub_flutterwave_connections" add constraint "brandsub_flutterwave_connections_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT;
alter table public."brandsub_flutterwave_connect_attempts" add constraint "brandsub_flutterwave_connect_attempts_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."brandsub_flutterwave_funding" add constraint "brandsub_flutterwave_funding_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT;
alter table public."brandsub_flutterwave_funding" add constraint "brandsub_flutterwave_funding_customer_account_id_fkey" FOREIGN KEY (customer_account_id) REFERENCES brandsub_customer_accounts(id) ON DELETE RESTRICT;
alter table public."brandsub_flutterwave_funding" add constraint "brandsub_flutterwave_funding_ledger_entry_id_fkey" FOREIGN KEY (ledger_entry_id) REFERENCES brandsub_wallet_ledger(id) ON DELETE RESTRICT;
alter table public."brandsub_flutterwave_funding" add constraint "brandsub_flutterwave_funding_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;
alter table public."brandsub_flutterwave_funding" add constraint "brandsub_flutterwave_funding_wallet_id_fkey" FOREIGN KEY (wallet_id) REFERENCES brandsub_customer_wallets(id) ON DELETE RESTRICT;
alter table public."brandsub_flutterwave_webhook_settings" add constraint "brandsub_flutterwave_webhook_settings_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT;
alter table public."brandsub_billstack_credentials" add constraint "brandsub_billstack_credentials_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT;
alter table public."brandsub_billstack_connections" add constraint "brandsub_billstack_connections_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT;
alter table public."brandsub_billstack_connections" add constraint "brandsub_billstack_connections_credential_id_business_id_fkey" FOREIGN KEY (credential_id, business_id) REFERENCES brandsub_billstack_credentials(id, business_id) ON DELETE RESTRICT;
alter table public."brandsub_billstack_connect_attempts" add constraint "brandsub_billstack_connect_attempts_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."brandsub_billstack_virtual_accounts" add constraint "brandsub_billstack_virtual_accou_credential_id_business_id_fkey" FOREIGN KEY (credential_id, business_id) REFERENCES brandsub_billstack_credentials(id, business_id) ON DELETE RESTRICT;
alter table public."brandsub_billstack_virtual_accounts" add constraint "brandsub_billstack_virtual_accounts_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT;
alter table public."brandsub_billstack_virtual_accounts" add constraint "brandsub_billstack_virtual_accounts_customer_account_id_fkey" FOREIGN KEY (customer_account_id) REFERENCES brandsub_customer_accounts(id) ON DELETE RESTRICT;
alter table public."brandsub_billstack_virtual_accounts" add constraint "brandsub_billstack_virtual_accounts_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE RESTRICT;
alter table public."brandsub_billstack_virtual_accounts" add constraint "brandsub_billstack_virtual_accounts_wallet_id_fkey" FOREIGN KEY (wallet_id) REFERENCES brandsub_customer_wallets(id) ON DELETE RESTRICT;
alter table public."brandsub_billstack_payment_events" add constraint "brandsub_billstack_event_account_fk" FOREIGN KEY (virtual_account_id, business_id) REFERENCES brandsub_billstack_virtual_accounts(id, business_id) ON DELETE RESTRICT;
alter table public."brandsub_billstack_payment_events" add constraint "brandsub_billstack_payment_events_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT;
alter table public."brandsub_billstack_payment_events" add constraint "brandsub_billstack_payment_events_ledger_entry_id_fkey" FOREIGN KEY (ledger_entry_id) REFERENCES brandsub_wallet_ledger(id) ON DELETE RESTRICT;
alter table public."brandsub_customer_transaction_pins" add constraint "brandsub_customer_transaction_pins_customer_account_id_fkey" FOREIGN KEY (customer_account_id) REFERENCES brandsub_customer_accounts(id) ON DELETE CASCADE;
alter table public."brandsub_pin_reset_limits" add constraint "brandsub_pin_reset_limits_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public."brandsub_data_purchases" add constraint "brandsub_data_purchases_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT;
alter table public."brandsub_data_purchases" add constraint "brandsub_data_purchases_credential_id_fkey" FOREIGN KEY (credential_id) REFERENCES brandsub_provider_credentials(id) ON DELETE RESTRICT;
alter table public."brandsub_data_purchases" add constraint "brandsub_data_purchases_customer_account_id_fkey" FOREIGN KEY (customer_account_id) REFERENCES brandsub_customer_accounts(id) ON DELETE RESTRICT;
alter table public."brandsub_data_purchases" add constraint "brandsub_data_purchases_debit_ledger_entry_id_fkey" FOREIGN KEY (debit_ledger_entry_id) REFERENCES brandsub_wallet_ledger(id) ON DELETE RESTRICT;
alter table public."brandsub_data_purchases" add constraint "brandsub_data_purchases_plan_id_fkey" FOREIGN KEY (plan_id) REFERENCES brandsub_data_plans(id) ON DELETE RESTRICT;
alter table public."brandsub_data_purchases" add constraint "brandsub_data_purchases_refund_ledger_entry_id_fkey" FOREIGN KEY (refund_ledger_entry_id) REFERENCES brandsub_wallet_ledger(id) ON DELETE RESTRICT;
alter table public."brandsub_data_purchases" add constraint "brandsub_data_purchases_wallet_id_fkey" FOREIGN KEY (wallet_id) REFERENCES brandsub_customer_wallets(id) ON DELETE RESTRICT;
alter table public."brandsub_purchase_settings" add constraint "brandsub_purchase_settings_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT;
alter table public."brandsub_customer_phone_logins" add constraint "brandsub_customer_phone_logins_customer_account_id_fkey" FOREIGN KEY (customer_account_id) REFERENCES brandsub_customer_accounts(id) ON DELETE CASCADE;
alter table public."brandsub_business_contacts" add constraint "brandsub_business_contacts_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."brandsub_business_app_themes" add constraint "brandsub_business_app_themes_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."brandsub_business_funding_banks" add constraint "brandsub_business_funding_banks_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."brandsub_airtime_settings" add constraint "brandsub_airtime_settings_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE;
alter table public."brandsub_airtime_purchases" add constraint "brandsub_airtime_purchases_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE RESTRICT;
alter table public."brandsub_airtime_purchases" add constraint "brandsub_airtime_purchases_credential_id_fkey" FOREIGN KEY (credential_id) REFERENCES brandsub_provider_credentials(id) ON DELETE RESTRICT;
alter table public."brandsub_airtime_purchases" add constraint "brandsub_airtime_purchases_customer_account_id_fkey" FOREIGN KEY (customer_account_id) REFERENCES brandsub_customer_accounts(id) ON DELETE RESTRICT;
alter table public."brandsub_airtime_purchases" add constraint "brandsub_airtime_purchases_debit_ledger_entry_id_fkey" FOREIGN KEY (debit_ledger_entry_id) REFERENCES brandsub_wallet_ledger(id) ON DELETE RESTRICT;
alter table public."brandsub_airtime_purchases" add constraint "brandsub_airtime_purchases_refund_ledger_entry_id_fkey" FOREIGN KEY (refund_ledger_entry_id) REFERENCES brandsub_wallet_ledger(id);
alter table public."brandsub_airtime_purchases" add constraint "brandsub_airtime_purchases_wallet_id_fkey" FOREIGN KEY (wallet_id) REFERENCES brandsub_customer_wallets(id) ON DELETE RESTRICT;
alter table public."brandsub_customer_tiers" add constraint "brandsub_customer_tiers_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id);
alter table public."brandsub_customer_tier_members" add constraint "brandsub_customer_tier_members_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id);
alter table public."brandsub_customer_tier_members" add constraint "brandsub_customer_tier_members_business_id_tier_id_fkey" FOREIGN KEY (business_id, tier_id) REFERENCES brandsub_customer_tiers(business_id, id);
alter table public."brandsub_customer_tier_members" add constraint "brandsub_customer_tier_members_customer_account_id_fkey" FOREIGN KEY (customer_account_id) REFERENCES brandsub_customer_accounts(id);
alter table public."brandsub_tier_data_prices" add constraint "brandsub_tier_data_prices_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id);
alter table public."brandsub_tier_data_prices" add constraint "brandsub_tier_data_prices_business_id_tier_id_fkey" FOREIGN KEY (business_id, tier_id) REFERENCES brandsub_customer_tiers(business_id, id);
alter table public."brandsub_tier_data_prices" add constraint "brandsub_tier_data_prices_plan_id_fkey" FOREIGN KEY (plan_id) REFERENCES brandsub_data_plans(id);
alter table public."brandsub_owner_actions" add constraint "brandsub_owner_actions_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES auth.users(id);
alter table public."brandsub_owner_actions" add constraint "brandsub_owner_actions_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id);
alter table public."brandsub_owner_actions" add constraint "brandsub_owner_actions_customer_account_id_fkey" FOREIGN KEY (customer_account_id) REFERENCES brandsub_customer_accounts(id);
alter table public."brandsub_purchase_resolutions" add constraint "brandsub_purchase_resolutions_action_id_fkey" FOREIGN KEY (action_id) REFERENCES brandsub_owner_actions(id);
alter table public."brandsub_purchase_resolutions" add constraint "brandsub_purchase_resolutions_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id);
alter table public."brandsub_provider_applications" add constraint "brandsub_provider_applications_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id);
alter table public."brandsub_provider_applications" add constraint "brandsub_provider_applications_reviewed_by_fkey" FOREIGN KEY (reviewed_by) REFERENCES auth.users(id);
alter table public."brandsub_platform_checkouts" add constraint "brandsub_platform_checkouts_payment_id_fkey" FOREIGN KEY (payment_id) REFERENCES business_payments(id);
alter table public."brandsub_platform_audit" add constraint "brandsub_platform_audit_actor_id_fkey" FOREIGN KEY (actor_id) REFERENCES auth.users(id);
alter table public."brandsub_platform_audit" add constraint "brandsub_platform_audit_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id);
alter table public."brandsub_application_requests" add constraint "brandsub_application_requests_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id);
alter table public."brandsub_application_requests" add constraint "brandsub_application_requests_owner_id_fkey" FOREIGN KEY (owner_id) REFERENCES auth.users(id);
alter table brandsub_notify."messages" add constraint "messages_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id);
alter table brandsub_notify."messages" add constraint "messages_sender_id_fkey" FOREIGN KEY (sender_id) REFERENCES auth.users(id);
alter table brandsub_notify."messages" add constraint "messages_target_id_fkey" FOREIGN KEY (target_id) REFERENCES brandsub_customer_accounts(id);
alter table brandsub_notify."receipts" add constraint "receipts_customer_id_fkey" FOREIGN KEY (customer_id) REFERENCES brandsub_customer_accounts(id) ON DELETE CASCADE;
alter table brandsub_notify."receipts" add constraint "receipts_message_id_fkey" FOREIGN KEY (message_id) REFERENCES brandsub_notify.messages(id) ON DELETE CASCADE;
alter table brandsub_notify."devices" add constraint "devices_business_id_fkey" FOREIGN KEY (business_id) REFERENCES businesses(id);
alter table brandsub_notify."devices" add constraint "devices_customer_id_fkey" FOREIGN KEY (customer_id) REFERENCES brandsub_customer_accounts(id) ON DELETE CASCADE;
alter table brandsub_notify."devices" add constraint "devices_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table brandsub_notify."jobs" add constraint "jobs_installation_id_fkey" FOREIGN KEY (installation_id) REFERENCES brandsub_notify.devices(installation_id) ON DELETE CASCADE;
alter table brandsub_notify."jobs" add constraint "jobs_message_id_fkey" FOREIGN KEY (message_id) REFERENCES brandsub_notify.messages(id);

-- INDEXES
CREATE INDEX notification_queue_idx ON brandsub_notify.jobs USING btree (due_at) WHERE (state = ANY (ARRAY['pending'::text, 'retry'::text, 'leased'::text]));
CREATE INDEX notification_customer_idx ON brandsub_notify.receipts USING btree (customer_id, message_id);
CREATE INDEX brandsub_airtime_customer_created ON public.brandsub_airtime_purchases USING btree (customer_account_id, created_at DESC);
CREATE INDEX brandsub_billstack_event_account_idx ON public.brandsub_billstack_payment_events USING btree (virtual_account_id, received_at DESC);
CREATE INDEX brandsub_billstack_event_status_idx ON public.brandsub_billstack_payment_events USING btree (status, received_at);
CREATE INDEX brandsub_billstack_pending_processing_idx ON public.brandsub_billstack_payment_events USING btree (next_attempt_at, received_at) WHERE (status = 'received'::text);
CREATE INDEX brandsub_billstack_va_provider_reference_idx ON public.brandsub_billstack_virtual_accounts USING btree (business_id, provider_reference);
CREATE INDEX brandsub_customer_accounts_business_idx ON public.brandsub_customer_accounts USING btree (business_id);
CREATE INDEX brandsub_customer_accounts_user_idx ON public.brandsub_customer_accounts USING btree (user_id);
CREATE UNIQUE INDEX brandsub_customer_business_username_unique ON public.brandsub_customer_accounts USING btree (business_id, lower(username)) WHERE (username IS NOT NULL);
CREATE UNIQUE INDEX brandsub_customer_username_global_unique ON public.brandsub_customer_accounts USING btree (lower(btrim(username))) WHERE (NULLIF(btrim(username), ''::text) IS NOT NULL);
CREATE UNIQUE INDEX brandsub_tier_name_unique ON public.brandsub_customer_tiers USING btree (business_id, lower(btrim(name)));
CREATE INDEX brandsub_data_plans_business_idx ON public.brandsub_data_plans USING btree (business_id, network_code);
CREATE INDEX brandsub_data_purchases_customer_history_idx ON public.brandsub_data_purchases USING btree (customer_account_id, created_at DESC, id DESC);
CREATE INDEX brandsub_data_purchases_pending_idx ON public.brandsub_data_purchases USING btree (next_check_at, created_at) WHERE (status = ANY (ARRAY['queued'::text, 'processing'::text, 'pending'::text]));
CREATE INDEX brandsub_flw_funding_wallet_created_idx ON public.brandsub_flutterwave_funding USING btree (wallet_id, created_at DESC);
CREATE INDEX brandsub_wallet_ledger_wallet_date_idx ON public.brandsub_wallet_ledger USING btree (wallet_id, created_at DESC, id DESC);
CREATE INDEX idx_business_members_user ON public.business_members USING btree (user_id);
CREATE INDEX idx_business_payments_business ON public.business_payments USING btree (business_id, created_at DESC);
CREATE INDEX idx_business_payments_status ON public.business_payments USING btree (status);
CREATE UNIQUE INDEX idx_one_pending_registration_payment ON public.business_payments USING btree (business_id) WHERE ((payment_type = 'registration'::text) AND (status = 'pending'::text));
CREATE UNIQUE INDEX idx_one_verified_registration ON public.business_payments USING btree (business_id) WHERE ((payment_type = 'registration'::text) AND (status = 'verified'::text));
CREATE INDEX idx_business_subscriptions_business ON public.business_subscriptions USING btree (business_id);
CREATE INDEX idx_business_subscriptions_expiry ON public.business_subscriptions USING btree (expires_at);
CREATE UNIQUE INDEX idx_one_active_subscription_per_business ON public.business_subscriptions USING btree (business_id) WHERE (status = 'active'::text);
CREATE INDEX idx_businesses_owner ON public.businesses USING btree (owner_id);
CREATE UNIQUE INDEX idx_one_pending_business_per_owner ON public.businesses USING btree (owner_id) WHERE (status = 'pending'::text);

-- VIEWS
create or replace view public."brandsub_management_orders" as
 SELECT 'data'::text AS service,
    brandsub_data_purchases.id,
    brandsub_data_purchases.business_id,
    brandsub_data_purchases.customer_account_id,
    brandsub_data_purchases.client_request_id,
    brandsub_data_purchases.provider_request_reference,
    brandsub_data_purchases.provider_code,
    brandsub_data_purchases.phone_number,
    brandsub_data_purchases.plan_name AS description,
    brandsub_data_purchases.amount_kobo,
    brandsub_data_purchases.status,
    brandsub_data_purchases.review_reason,
    brandsub_data_purchases.created_at
   FROM brandsub_data_purchases
UNION ALL
 SELECT 'airtime'::text AS service,
    brandsub_airtime_purchases.id,
    brandsub_airtime_purchases.business_id,
    brandsub_airtime_purchases.customer_account_id,
    brandsub_airtime_purchases.client_request_id,
    brandsub_airtime_purchases.provider_request_reference,
    brandsub_airtime_purchases.provider_code,
    brandsub_airtime_purchases.phone_number,
    (brandsub_airtime_purchases.network_code || ' VTU'::text) AS description,
    brandsub_airtime_purchases.amount_kobo,
    brandsub_airtime_purchases.status,
    brandsub_airtime_purchases.review_reason,
    brandsub_airtime_purchases.created_at
   FROM brandsub_airtime_purchases;

-- FUNCTIONS
CREATE OR REPLACE FUNCTION brandsub_notify.backend_check()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Backend only' USING ERRCODE='42501'; END IF; END $function$;

CREATE OR REPLACE FUNCTION brandsub_notify.customer_check(p_business uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_id uuid;
BEGIN
 SELECT c.id INTO v_id FROM public.brandsub_customer_accounts c JOIN public.businesses b ON b.id=c.business_id
 WHERE c.user_id=auth.uid() AND c.business_id=p_business AND c.account_status='active' AND b.status='active';
 IF v_id IS NULL THEN RAISE EXCEPTION 'Active customer account required' USING ERRCODE='42501'; END IF;
 RETURN v_id;
END $function$;

CREATE OR REPLACE FUNCTION brandsub_notify.owner_check(p_business uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=auth.uid() AND u.email_confirmed_at IS NOT NULL) THEN
  RAISE EXCEPTION 'Confirmed owner login required' USING ERRCODE='42501'; END IF;
 PERFORM public.get_brandsub_owner_overview(p_business);
END $function$;

CREATE OR REPLACE FUNCTION public.activate_verified_registration(p_payment_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_payment public.business_payments%ROWTYPE;
  v_business public.businesses%ROWTYPE;
  v_subscription public.business_subscriptions%ROWTYPE;
  v_reference text;
  v_start timestamptz;
  v_expiry timestamptz;
BEGIN
  IF p_payment_id IS NULL THEN
    RAISE EXCEPTION 'Payment ID required';
  END IF;

  SELECT *
  INTO v_payment
  FROM public.business_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found';
  END IF;

  IF v_payment.status <> 'verified'
     OR v_payment.payment_type <> 'registration'
     OR v_payment.verified_at IS NULL
     OR v_payment.amount_kobo <= 0
     OR v_payment.currency <> 'NGN'
     OR v_payment.duration_months IS NULL
     OR v_payment.duration_months NOT BETWEEN 1 AND 120
  THEN
    RAISE EXCEPTION 'Invalid verified registration payment';
  END IF;

  v_reference := 'registration:' || v_payment.id::text;

  SELECT *
  INTO v_business
  FROM public.businesses
  WHERE id = v_payment.business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Business not found';
  END IF;

  IF v_business.owner_id <> v_payment.user_id THEN
    RAISE EXCEPTION 'Payment owner mismatch';
  END IF;

  -- Idempotency: the same payment cannot activate twice.
  SELECT *
  INTO v_subscription
  FROM public.business_subscriptions
  WHERE business_id = v_business.id
    AND payment_reference = v_reference
    AND billing_type = 'registration';

  IF FOUND THEN
    RETURN jsonb_build_object(
      'business_id', v_business.id,
      'subscription_id', v_subscription.id,
      'status', v_subscription.status,
      'expires_at', v_subscription.expires_at,
      'already_processed', true
    );
  END IF;

  IF v_business.status <> 'pending' THEN
    RAISE EXCEPTION 'Business is not pending activation';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.business_subscriptions
    WHERE business_id = v_business.id
      AND billing_type = 'registration'
  ) THEN
    RAISE EXCEPTION 'Registration already exists';
  END IF;

  -- Preserve the duration captured at checkout.
  v_start := now();

  v_expiry := v_start +
    make_interval(months => v_payment.duration_months);

  INSERT INTO public.business_subscriptions (
    business_id,
    plan_id,
    billing_type,
    amount_kobo,
    status,
    payment_reference,
    starts_at,
    expires_at
  )
  VALUES (
    v_business.id,
    v_payment.plan_id,
    'registration',
    v_payment.amount_kobo,
    'active',
    v_reference,
    v_start,
    v_expiry
  )
  RETURNING * INTO v_subscription;

  UPDATE public.businesses
  SET
    status = 'active',
    updated_at = now()
  WHERE id = v_business.id;

  RETURN jsonb_build_object(
    'business_id', v_business.id,
    'subscription_id', v_subscription.id,
    'status', 'active',
    'expires_at', v_expiry,
    'already_processed', false
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_admin_action(p_request_id uuid, p_action text, p_business_id uuid, p_payload jsonb, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE old public.brandsub_platform_audit%ROWTYPE;b public.businesses%ROWTYPE;a public.brandsub_provider_applications%ROWTYPE;plan public.subscription_plans%ROWTYPE;request jsonb;result jsonb;pay record;target text;before_application jsonb;
BEGIN
 PERFORM public.brandsub_require_super_admin();
 IF p_request_id IS NULL OR coalesce(length(btrim(p_reason)),0) NOT BETWEEN 5 AND 500 OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'A reason and request reference are required' USING ERRCODE='22023';END IF;
 request:=jsonb_build_object('business_id',p_business_id,'payload',p_payload,'reason',btrim(p_reason));
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text||':'||p_request_id::text,0));
 SELECT * INTO old FROM public.brandsub_platform_audit WHERE actor_id=auth.uid() AND request_id=p_request_id;
 IF FOUND THEN IF old.action IS DISTINCT FROM p_action OR old.details->'request' IS DISTINCT FROM request THEN RAISE EXCEPTION 'Request reference conflict' USING ERRCODE='22023';END IF;RETURN old.details->'result';END IF;
 IF p_action='plan_save' THEN
  SELECT * INTO plan FROM public.subscription_plans WHERE id=(p_payload->>'plan_id')::uuid FOR UPDATE;
  IF NOT FOUND OR coalesce(p_payload->>'registration_price_kobo','')!~'^[1-9][0-9]{0,11}$' OR coalesce(p_payload->>'renewal_price_kobo','')!~'^[1-9][0-9]{0,11}$'
  OR coalesce(p_payload->>'duration_months','')!~'^[0-9]{1,3}$' OR (p_payload->>'duration_months')::integer NOT BETWEEN 1 AND 120
  OR jsonb_typeof(p_payload->'is_active') IS DISTINCT FROM 'boolean' THEN RAISE EXCEPTION 'Invalid plan prices or duration' USING ERRCODE='22023';END IF;
  UPDATE public.subscription_plans SET registration_price_kobo=(p_payload->>'registration_price_kobo')::bigint,renewal_price_kobo=(p_payload->>'renewal_price_kobo')::bigint,
  duration_months=(p_payload->>'duration_months')::integer,is_active=(p_payload->>'is_active')::boolean,updated_at=now() WHERE id=plan.id;
  result:=jsonb_build_object('success',true,'plan_id',plan.id);
 ELSE
  SELECT * INTO b FROM public.businesses WHERE id=p_business_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Business unavailable' USING ERRCODE='22023';END IF;
  SELECT * INTO a FROM public.brandsub_provider_applications WHERE business_id=b.id FOR UPDATE;
  before_application:=to_jsonb(a);
  IF p_action='approve' THEN
   IF a.completed_at IS NULL AND NOT a.legacy_approved THEN RAISE EXCEPTION 'Provider must complete the application first' USING ERRCODE='22023';END IF;
   IF a.review_status<>'pending_review' THEN RAISE EXCEPTION 'Application is not awaiting review' USING ERRCODE='22023';END IF;
   UPDATE public.brandsub_provider_applications SET review_status='approved',reviewed_at=now(),reviewed_by=auth.uid(),review_reason=btrim(p_reason),updated_at=now() WHERE business_id=b.id;
  ELSIF p_action='reject' THEN
   IF a.review_status<>'pending_review' THEN RAISE EXCEPTION 'Application is not awaiting review' USING ERRCODE='22023';END IF;
   UPDATE public.brandsub_provider_applications SET review_status='rejected',reviewed_at=now(),reviewed_by=auth.uid(),review_reason=btrim(p_reason),updated_at=now() WHERE business_id=b.id;
  ELSIF p_action IN ('suspend','block','unblock') THEN
   UPDATE public.brandsub_provider_applications SET moderation_status=CASE p_action WHEN 'suspend' THEN 'suspended' WHEN 'block' THEN 'blocked' ELSE 'normal' END,
   moderation_reason=btrim(p_reason),updated_at=now() WHERE business_id=b.id;
  ELSE RAISE EXCEPTION 'Unknown admin action' USING ERRCODE='22023';END IF;
  FOR pay IN SELECT p.id FROM public.business_payments p JOIN public.brandsub_platform_checkouts c ON c.payment_id=p.id
   WHERE p.business_id=b.id AND p.status='verified' AND c.verified_live_at IS NOT NULL AND c.applied_at IS NULL ORDER BY p.created_at,p.id
  LOOP PERFORM public.brandsub_platform_apply_payment(pay.id);END LOOP;
  SELECT * INTO a FROM public.brandsub_provider_applications WHERE business_id=b.id;
  target:=CASE WHEN a.moderation_status='blocked' THEN 'disabled' WHEN a.moderation_status='suspended' THEN 'suspended'
    WHEN a.review_status='approved' AND (a.legacy_approved OR EXISTS(SELECT 1 FROM public.brandsub_platform_checkouts c JOIN public.business_payments p ON p.id=c.payment_id WHERE p.business_id=b.id AND c.applied_at IS NOT NULL)) AND EXISTS(SELECT 1 FROM public.business_subscriptions WHERE business_id=b.id AND status='active' AND starts_at<=now() AND expires_at>now()) THEN 'active' ELSE 'pending' END;
  UPDATE public.businesses SET status=target,updated_at=now() WHERE id=b.id;
  result:=jsonb_build_object('success',true,'business_id',b.id,'status',target);
 END IF;
 INSERT INTO public.brandsub_platform_audit(actor_id,business_id,request_id,action,reason,details)
 VALUES(auth.uid(),p_business_id,p_request_id,p_action,btrim(p_reason),jsonb_build_object('request',request,'result',result,'previous_business',to_jsonb(b),'previous_application',before_application,'previous_plan',to_jsonb(plan)));
 RETURN result;
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_admin_providers(p_search text DEFAULT ''::text, p_filter text DEFAULT ''::text, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$DECLARE rows jsonb;BEGIN
 PERFORM public.brandsub_require_super_admin();
 IF p_search IS NULL OR length(p_search)>100 OR p_filter IS NULL OR p_filter NOT IN ('','pending_review','approved','rejected','suspended','blocked') OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 1000000 THEN RAISE EXCEPTION 'Invalid filter' USING ERRCODE='22023';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO rows FROM(
 SELECT b.id,b.business_name,b.business_slug,b.status,b.created_at,u.email owner_email,to_jsonb(a) application,
 (SELECT max(expires_at) FROM public.business_subscriptions WHERE business_id=b.id AND status='active') expires_at
 FROM public.businesses b JOIN public.brandsub_provider_applications a ON a.business_id=b.id JOIN auth.users u ON u.id=b.owner_id
 WHERE (p_search='' OR strpos(lower(b.business_name||' '||b.business_slug||' '||coalesce(u.email,'')),lower(p_search))>0)
 AND (p_filter='' OR a.review_status=p_filter OR a.moderation_status=p_filter)
 ORDER BY b.created_at DESC,b.id LIMIT 50 OFFSET p_offset)x;
 RETURN rows;
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_admin_snapshot()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$BEGIN
 PERFORM public.brandsub_require_super_admin();
 RETURN jsonb_build_object('businesses',(SELECT count(*) FROM public.businesses),
 'pending_review',(SELECT count(*) FROM public.brandsub_provider_applications WHERE review_status='pending_review'),
 'suspended',(SELECT count(*) FROM public.brandsub_provider_applications WHERE moderation_status='suspended'),
 'blocked',(SELECT count(*) FROM public.brandsub_provider_applications WHERE moderation_status='blocked'),
 'live_revenue_kobo',(SELECT coalesce(sum(p.amount_kobo),0)::text FROM public.business_payments p JOIN public.brandsub_platform_checkouts c ON c.payment_id=p.id WHERE c.verified_live_at IS NOT NULL),
 'plans',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.created_at),'[]') FROM public.subscription_plans p));
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_admin_transactions(p_kind text, p_business_id uuid DEFAULT NULL::uuid, p_status text DEFAULT ''::text, p_offset integer DEFAULT 0, p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$DECLARE rows jsonb;BEGIN
 PERFORM public.brandsub_require_super_admin();
 IF p_kind NOT IN ('billing','orders','ledger','audit') OR p_kind IS NULL OR p_status IS NULL OR length(p_status)>40 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 1000000 OR (p_from IS NOT NULL AND p_to IS NOT NULL AND p_from>=p_to) THEN RAISE EXCEPTION 'Invalid filter' USING ERRCODE='22023';END IF;
 IF p_kind='billing' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO rows FROM(
  SELECT p.id,p.business_id,b.business_name,p.payment_type service,p.status,p.payment_reference reference,p.amount_kobo::text,p.created_at,c.mode,c.init_state,c.applied_at
  FROM public.business_payments p JOIN public.businesses b ON b.id=p.business_id LEFT JOIN public.brandsub_platform_checkouts c ON c.payment_id=p.id
  WHERE (p_business_id IS NULL OR p.business_id=p_business_id) AND (p_status='' OR p.status=p_status)
  AND (p_from IS NULL OR p.created_at>=p_from) AND (p_to IS NULL OR p.created_at<p_to) ORDER BY p.created_at DESC,p.id LIMIT 50 OFFSET p_offset)x;
 ELSIF p_kind='orders' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO rows FROM(
  SELECT o.id,o.business_id,b.business_name,c.username,c.display_name,o.service,o.status,o.provider_request_reference reference,o.amount_kobo::text,o.phone_number,o.review_reason,o.created_at
  FROM public.brandsub_management_orders o JOIN public.businesses b ON b.id=o.business_id JOIN public.brandsub_customer_accounts c ON c.id=o.customer_account_id AND c.business_id=o.business_id
  WHERE (p_business_id IS NULL OR o.business_id=p_business_id) AND (p_status='' OR (p_status='pending' AND o.status IN ('created','queued','processing','pending','review')) OR o.status=p_status)
  AND (p_from IS NULL OR o.created_at>=p_from) AND (p_to IS NULL OR o.created_at<p_to) ORDER BY o.created_at DESC,o.id LIMIT 50 OFFSET p_offset)x;
 ELSIF p_kind='ledger' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO rows FROM(
  SELECT l.id,c.business_id,b.business_name,c.username,c.display_name,l.operation service,'posted'::text status,l.external_reference reference,l.wallet_delta_kobo::text amount_kobo,l.source,l.created_at
  FROM public.brandsub_wallet_ledger l JOIN public.brandsub_customer_wallets w ON w.id=l.wallet_id JOIN public.brandsub_customer_accounts c ON c.id=w.customer_account_id JOIN public.businesses b ON b.id=c.business_id
  WHERE (p_business_id IS NULL OR c.business_id=p_business_id) AND (p_from IS NULL OR l.created_at>=p_from) AND (p_to IS NULL OR l.created_at<p_to) ORDER BY l.created_at DESC,l.id LIMIT 50 OFFSET p_offset)x;
 ELSE
  SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') INTO rows FROM(
  SELECT a.id,a.business_id,b.business_name,a.actor_id,a.action,a.reason,a.details,a.created_at
  FROM public.brandsub_platform_audit a LEFT JOIN public.businesses b ON b.id=a.business_id
  WHERE (p_business_id IS NULL OR a.business_id=p_business_id) AND (p_from IS NULL OR a.created_at>=p_from) AND (p_to IS NULL OR a.created_at<p_to) ORDER BY a.created_at DESC,a.id LIMIT 50 OFFSET p_offset)x;
 END IF;RETURN rows;
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_airtime_purchase_begin(p_user_id uuid, p_business_id uuid, p_network_code text, p_phone_number text, p_pin text, p_client_request_id uuid, p_amount_kobo bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_customer uuid;
  v_wallet public.brandsub_customer_wallets%ROWTYPE;
  v_pin public.brandsub_customer_transaction_pins%ROWTYPE;
  v_setting public.brandsub_airtime_settings%ROWTYPE;
  v_existing public.brandsub_airtime_purchases%ROWTYPE;

  v_credential_id uuid;
  v_route text;
  v_enabled boolean;
  v_amount bigint;
  v_balance numeric;
  v_attempts integer;
  v_now timestamptz;

  v_purchase_id uuid := gen_random_uuid();
  v_debit_id uuid := gen_random_uuid();
  v_reference text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL
     OR p_business_id IS NULL
     OR p_network_code IS NULL OR p_network_code NOT IN ('mtn','airtel','glo','9mobile')
     OR p_client_request_id IS NULL
     OR p_amount_kobo IS NULL
     OR p_amount_kobo < 100 OR p_amount_kobo > 10000000 OR p_amount_kobo % 100 <> 0
     OR p_phone_number IS NULL
     OR p_phone_number !~ '^0[789][0-9]{9}$'
     OR p_pin IS NULL
     OR p_pin !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'Invalid purchase request'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = p_user_id
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Verified customer required'
      USING ERRCODE = '42501';
  END IF;

  -- Serializes requests for this customer, including duplicate retries.
  SELECT a.id
  INTO v_customer
  FROM public.brandsub_customer_accounts a
  WHERE a.user_id = p_user_id
    AND a.business_id = p_business_id
    AND a.account_status = 'active'
  FOR UPDATE;

  IF v_customer IS NULL THEN
    RAISE EXCEPTION 'Customer account unavailable'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.brandsub_airtime_purchases
  WHERE customer_account_id = v_customer
    AND client_request_id = p_client_request_id;

  IF FOUND THEN
    IF v_existing.business_id <> p_business_id
       OR v_existing.network_code <> p_network_code
       OR v_existing.phone_number <> p_phone_number
       OR v_existing.amount_kobo <> p_amount_kobo THEN
      RETURN jsonb_build_object(
        'success', false,
        'code', 'request_conflict',
        'message', 'This request ID belongs to a different purchase.'
      );
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'already_exists', true,
      'purchase_id', v_existing.id,
      'status', v_existing.status,
      'amount_kobo', v_existing.amount_kobo::text
    );
  END IF;

  SELECT * INTO v_setting FROM public.brandsub_airtime_settings
  WHERE business_id=p_business_id FOR SHARE;
  IF NOT FOUND OR v_setting.is_enabled IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('success',false,'code','purchases_disabled','message','Airtime purchases are paused by your provider.');
  END IF;
  IF p_amount_kobo<v_setting.min_amount_kobo OR p_amount_kobo>v_setting.max_amount_kobo THEN
    RETURN jsonb_build_object('success',false,'code','amount_out_of_range','message','This amount is outside your provider airtime limits. Refresh and check the amount.');
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.brandsub_public_storefronts s
        WHERE s.business_id = b.id
          AND s.is_published = true
      )
      AND EXISTS (
        SELECT 1
        FROM public.business_subscriptions s
        WHERE s.business_id = b.id
          AND s.status = 'active'
          AND s.starts_at <= now()
          AND s.expires_at > now()
      )
  ) THEN
    RAISE EXCEPTION 'Provider is unavailable'
      USING ERRCODE = '42501';
  END IF;


  SELECT s.is_enabled INTO v_enabled FROM public.brandsub_business_services s
  WHERE s.business_id=p_business_id AND s.service_code='airtime' FOR SHARE;
  IF v_enabled IS DISTINCT FROM true THEN
    RETURN jsonb_build_object('success',false,'code','service_disabled','message','Airtime service is not enabled by your provider.');
  END IF;
  SELECT r.provider_code INTO v_route FROM public.brandsub_business_provider_routes r
  WHERE r.business_id=p_business_id AND r.service_code='airtime' FOR SHARE;
  IF v_route IS DISTINCT FROM 'mkkdata' THEN
    RETURN jsonb_build_object('success',false,'code','supplier_unavailable','message','Your provider needs to select MKKdata for Airtime.');
  END IF;
  SELECT k.id INTO v_credential_id FROM public.brandsub_provider_credentials k
  WHERE k.business_id=p_business_id AND k.provider_code='mkkdata' AND k.connection_status='connected'
    AND k.key_version=1 AND length(k.encrypted_token)>0 AND length(k.encryption_iv)>0 FOR SHARE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success',false,'code','supplier_unavailable','message','Your provider needs to reconnect MKKdata.');
  END IF;
  v_amount:=p_amount_kobo;

  SELECT *
  INTO v_pin
  FROM public.brandsub_customer_transaction_pins
  WHERE customer_account_id = v_customer
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'pin_required',
      'message', 'Create your transaction PIN first.'
    );
  END IF;

  v_now := clock_timestamp();

  IF v_pin.locked_until > v_now THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'pin_locked',
      'message', 'Too many incorrect PIN attempts. Try again later.',
      'locked_until', v_pin.locked_until
    );
  END IF;

  IF extensions.crypt(p_pin, v_pin.pin_hash)
     IS DISTINCT FROM v_pin.pin_hash THEN

    v_attempts := CASE
      WHEN v_pin.locked_until IS NOT NULL
        AND v_pin.locked_until <= v_now
      THEN 0
      ELSE v_pin.failed_attempts
    END + 1;

    UPDATE public.brandsub_customer_transaction_pins
    SET failed_attempts = v_attempts,
        locked_until = CASE
          WHEN v_attempts >= 5
          THEN v_now + interval '15 minutes'
          ELSE NULL
        END,
        updated_at = v_now
    WHERE customer_account_id = v_customer;

    -- Returning preserves the failed-attempt counter.
    RETURN jsonb_build_object(
      'success', false,
      'code', CASE
        WHEN v_attempts >= 5 THEN 'pin_locked'
        ELSE 'incorrect_pin'
      END,
      'message', 'Incorrect transaction PIN.',
      'attempts_remaining', greatest(0, 5 - v_attempts)
    );
  END IF;

  SELECT *
  INTO v_wallet
  FROM public.brandsub_customer_wallets
  WHERE customer_account_id = v_customer
    AND currency = 'NGN'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet unavailable';
  END IF;

  IF v_wallet.status <> 'active' THEN
    RAISE EXCEPTION 'Wallet is not available for purchases';
  END IF;

  SELECT coalesce(sum(wallet_delta_kobo), 0)
  INTO v_balance
  FROM public.brandsub_wallet_ledger
  WHERE wallet_id = v_wallet.id;

  IF v_balance < v_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'insufficient_balance',
      'message', 'Insufficient wallet balance.'
    );
  END IF;

  v_reference := 'bsair_' || replace(v_purchase_id::text,'-','');
  INSERT INTO public.brandsub_airtime_purchases(id,business_id,customer_account_id,wallet_id,credential_id,client_request_id,provider_code,network_code,phone_number,amount_kobo,provider_request_reference,status)
  VALUES(v_purchase_id,p_business_id,v_customer,v_wallet.id,v_credential_id,p_client_request_id,'mkkdata',p_network_code,p_phone_number,v_amount,v_reference,'created');
  INSERT INTO public.brandsub_wallet_ledger(id,wallet_id,operation,wallet_delta_kobo,clearing_account,idempotency_key,source,external_reference)
  VALUES(v_debit_id,v_wallet.id,'purchase',-v_amount,'purchase_clearing','airtime-purchase:'||v_purchase_id::text,'brandsub_airtime',v_purchase_id::text);
  UPDATE public.brandsub_airtime_purchases SET status='queued',debit_ledger_entry_id=v_debit_id,updated_at=clock_timestamp() WHERE id=v_purchase_id;

  UPDATE public.brandsub_customer_transaction_pins
  SET failed_attempts = 0,
      locked_until = NULL,
      updated_at = now()
  WHERE customer_account_id = v_customer;

  RETURN jsonb_build_object(
    'success', true,
    'already_exists', false,
    'purchase_id', v_purchase_id,
    'status', 'queued',
    'amount_kobo', v_amount::text
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_airtime_purchase_claim(p_purchase_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_purchase public.brandsub_airtime_purchases%ROWTYPE;
  v_credential public.brandsub_provider_credentials%ROWTYPE;
  v_token uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_purchase_id IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'Invalid purchase request';
  END IF;

  SELECT p.*
  INTO v_purchase
  FROM public.brandsub_airtime_purchases p
  JOIN public.brandsub_customer_accounts a
    ON a.id = p.customer_account_id
   AND a.business_id = p.business_id
  WHERE p.id = p_purchase_id
    AND a.user_id = p_user_id
    AND a.account_status = 'active'
  FOR UPDATE OF p;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase unavailable'
      USING ERRCODE = '42501';
  END IF;

  -- Never automatically resend an already-started purchase.
  IF v_purchase.status <> 'queued' THEN
    RETURN jsonb_build_object(
      'success', true,
      'claimed', false,
      'purchase_id', v_purchase.id,
      'status', v_purchase.status
    );
  END IF;

  IF v_purchase.processing_attempts <> 0
     OR v_purchase.processing_token IS NOT NULL
     OR v_purchase.debit_ledger_entry_id IS NULL THEN
    RAISE EXCEPTION 'Purchase requires review';
  END IF;

  -- Confirm that the recorded debit belongs to this purchase.
  IF NOT EXISTS (
    SELECT 1
    FROM public.brandsub_wallet_ledger l
    JOIN public.brandsub_customer_wallets w
      ON w.id = l.wallet_id
    WHERE l.id = v_purchase.debit_ledger_entry_id
      AND l.wallet_id = v_purchase.wallet_id
      AND w.customer_account_id =
          v_purchase.customer_account_id
      AND w.currency = 'NGN'
      AND l.operation = 'purchase'
      AND l.wallet_delta_kobo = -v_purchase.amount_kobo
      AND l.clearing_account = 'purchase_clearing'
      AND l.source = 'brandsub_airtime'
      AND l.external_reference = v_purchase.id::text
      AND l.original_entry_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Purchase debit does not match';
  END IF;

  SELECT c.*
  INTO v_credential
  FROM public.brandsub_provider_credentials c
  WHERE c.id = v_purchase.credential_id
    AND c.business_id = v_purchase.business_id
    AND c.provider_code = v_purchase.provider_code
    AND c.connection_status = 'connected'
  FOR SHARE;

  IF NOT FOUND
     OR v_credential.key_version <> 1
     OR v_purchase.provider_code IS NULL
     OR v_purchase.provider_code <> 'mkkdata' THEN
    RAISE EXCEPTION 'Supplier connection unavailable';
  END IF;

  v_token := gen_random_uuid();

  UPDATE public.brandsub_airtime_purchases
  SET status = 'processing',
      processing_token = v_token,
      processing_started_at = clock_timestamp(),
      processing_attempts = processing_attempts + 1,
      updated_at = now()
  WHERE id = v_purchase.id;

  -- Backend only: never return this context to the browser.
  RETURN jsonb_build_object(
    'success', true,
    'claimed', true,
    'purchase_id', v_purchase.id,
    'business_id', v_purchase.business_id,
    'processing_token', v_token,
    'provider_code', v_purchase.provider_code,
    'airtime_type', v_purchase.airtime_type,
    'network_code', v_purchase.network_code,
    'phone_number', v_purchase.phone_number,
    'provider_request_reference',
      v_purchase.provider_request_reference,
    'amount_kobo', v_purchase.amount_kobo::text,
    'provider_cost_kobo',
      v_purchase.provider_cost_kobo::text,
    'credential_id', v_credential.id,
    'encrypted_token', v_credential.encrypted_token,
    'encryption_iv', v_credential.encryption_iv,
    'key_version', v_credential.key_version
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_airtime_purchase_finish(p_purchase_id uuid, p_processing_token uuid, p_result text, p_result_code text, p_provider_cost_kobo bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_purchase public.brandsub_airtime_purchases%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_purchase_id IS NULL
     OR p_processing_token IS NULL
     OR p_result IS NULL
     OR p_result NOT IN (
       'successful',
       'review'
     )
     OR p_result_code IS NULL
     OR p_result_code !~ '^[a-z0-9_]{1,80}$' THEN
    RAISE EXCEPTION 'Invalid purchase result'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_purchase
  FROM public.brandsub_airtime_purchases
  WHERE id = p_purchase_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase unavailable';
  END IF;

  IF v_purchase.processing_token
     IS DISTINCT FROM p_processing_token THEN
    RAISE EXCEPTION 'Invalid processing token'
      USING ERRCODE = '42501';
  END IF;

  -- A repeated finish request cannot change a recorded result.
  IF v_purchase.status <> 'processing' THEN
    RETURN jsonb_build_object(
      'success', true,
      'updated', false,
      'purchase_id', v_purchase.id,
      'status', v_purchase.status,
      'amount_kobo', v_purchase.amount_kobo::text
    );
  END IF;

  IF v_purchase.debit_ledger_entry_id IS NULL
 THEN
    RAISE EXCEPTION 'Invalid purchase ledger state';
  END IF;

  IF p_provider_cost_kobo IS NOT NULL AND (p_provider_cost_kobo<0 OR p_provider_cost_kobo>v_purchase.amount_kobo) THEN
    RAISE EXCEPTION 'Invalid supplier cost' USING ERRCODE='22023';
  END IF;

  UPDATE public.brandsub_airtime_purchases
  SET
    status = p_result,
    last_result_code = p_result_code,

    review_reason = CASE
      WHEN p_result = 'review'
      THEN p_result_code
      ELSE NULL
    END,

    completed_at = CASE
      WHEN p_result = 'successful'
      THEN clock_timestamp()
      ELSE NULL
    END,

    provider_cost_kobo = CASE WHEN p_result='successful' THEN p_provider_cost_kobo ELSE NULL END,

    updated_at = clock_timestamp()

  WHERE id = p_purchase_id;

  RETURN jsonb_build_object(
    'success', true,
    'updated', true,
    'purchase_id', p_purchase_id,
    'status', p_result,
    'amount_kobo', v_purchase.amount_kobo::text
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_airtime_purchase_preflight(p_user_id uuid, p_business_id uuid, p_client_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_customer uuid; v_result jsonb;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Backend access required' USING ERRCODE='42501'; END IF;
 SELECT c.id INTO v_customer FROM public.brandsub_customer_accounts c JOIN auth.users u ON u.id=c.user_id AND u.email_confirmed_at IS NOT NULL WHERE c.business_id=p_business_id AND c.user_id=p_user_id AND c.account_status='active';
 IF v_customer IS NULL THEN RAISE EXCEPTION 'Active verified customer required' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.brandsub_airtime_purchases p WHERE p.customer_account_id=v_customer AND p.client_request_id=p_client_request_id) THEN RETURN jsonb_build_object('success',true,'existing',true); END IF;
 SELECT jsonb_build_object('success',true,'existing',false,'business_id',k.business_id,'provider_code',k.provider_code,'credential_id',k.id,'key_version',k.key_version,'encrypted_token',k.encrypted_token,'encryption_iv',k.encryption_iv)
 INTO v_result FROM public.brandsub_business_provider_routes r JOIN public.brandsub_provider_credentials k ON k.business_id=r.business_id AND k.provider_code=r.provider_code
 WHERE r.business_id=p_business_id AND r.service_code='airtime' AND r.provider_code='mkkdata' AND k.connection_status='connected' AND k.key_version=1;
 RETURN coalesce(v_result,jsonb_build_object('success',false,'existing',false));
END; $function$;

CREATE OR REPLACE FUNCTION public.brandsub_airtime_setup_snapshot(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT jsonb_build_object('business_id',p_business_id,
   'is_enabled',coalesce(s.is_enabled,false),
   'min_amount_kobo',coalesce(s.min_amount_kobo,10000)::text,
   'max_amount_kobo',coalesce(s.max_amount_kobo,500000)::text,
   'provider_code',r.provider_code,
   'connection_ready',EXISTS(SELECT 1 FROM public.brandsub_provider_credentials k WHERE k.business_id=p_business_id AND k.provider_code=r.provider_code AND k.connection_status='connected' AND k.key_version=1 AND length(k.encrypted_token)>0 AND length(k.encryption_iv)>0),
   'service_enabled',EXISTS(SELECT 1 FROM public.brandsub_business_services x WHERE x.business_id=p_business_id AND x.service_code='airtime' AND x.is_enabled=true),
   'published',EXISTS(SELECT 1 FROM public.brandsub_public_storefronts x WHERE x.business_id=p_business_id AND x.is_published=true))
 FROM (SELECT (SELECT x.provider_code FROM public.brandsub_business_provider_routes x WHERE x.business_id=p_business_id AND x.service_code='airtime') AS provider_code) r
 LEFT JOIN public.brandsub_airtime_settings s ON s.business_id=p_business_id;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_backend_auth_check()
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_billstack_account_prepare(p_business_id uuid, p_user_id uuid, p_bank text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_customer public.brandsub_customer_accounts%ROWTYPE;
  v_wallet public.brandsub_customer_wallets%ROWTYPE;
  v_credential public.brandsub_billstack_credentials%ROWTYPE;
  v_account public.brandsub_billstack_virtual_accounts%ROWTYPE;
  v_email text;
  v_bank text;
  v_local_retry boolean := false;
  v_name text;
  v_phone text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  v_bank := upper(btrim(p_bank));

  IF p_business_id IS NULL
     OR p_user_id IS NULL
     OR p_bank IS NULL
     OR v_bank NOT IN (
       '9PSB', 'SAFEHAVEN', 'PROVIDUS', 'BANKLY', 'PALMPAY'
     )
  THEN
    RAISE EXCEPTION 'Invalid virtual account request';
  END IF;

  SELECT u.email
  INTO v_email
  FROM auth.users u
  WHERE u.id = p_user_id
    AND u.email_confirmed_at IS NOT NULL;

  IF NOT FOUND OR v_email IS NULL THEN
    RAISE EXCEPTION 'Verified customer required'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_customer
  FROM public.brandsub_customer_accounts
  WHERE business_id = p_business_id
    AND user_id = p_user_id
    AND account_status = 'active'
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active customer account required'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.business_subscriptions s
        WHERE s.business_id = b.id
          AND s.status = 'active'
          AND s.starts_at <= now()
          AND s.expires_at > now()
      )
  ) THEN
    RAISE EXCEPTION 'Provider is unavailable'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_wallet
  FROM public.brandsub_customer_wallets
  WHERE customer_account_id = v_customer.id
    AND currency = 'NGN'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Set up your wallet first';
  END IF;

  IF v_wallet.status NOT IN ('pending', 'active') THEN
    RAISE EXCEPTION 'Wallet is unavailable for account creation';
  END IF;

  SELECT *
  INTO v_account
  FROM public.brandsub_billstack_virtual_accounts
  WHERE wallet_id = v_wallet.id
    AND bank_code = v_bank
  FOR UPDATE;

  IF FOUND THEN
    IF v_account.business_id IS DISTINCT FROM p_business_id
       OR v_account.user_id IS DISTINCT FROM p_user_id
       OR v_account.customer_account_id
         IS DISTINCT FROM v_customer.id
    THEN
      RAISE EXCEPTION 'Virtual account ownership mismatch';
    END IF;

    -- Do not issue another provider request for the
    -- same wallet and bank.
    IF v_account.status = 'active' THEN
      RETURN jsonb_build_object(
        'create_required', false,
        'status', 'active',
        'virtual_account_id', v_account.id,
        'bank_code', v_account.bank_code,
        'account_number', v_account.account_number,
        'account_name', v_account.account_name,
        'bank_name', v_account.bank_name
      );
    END IF;

    -- LOCAL_VALIDATION_FAILED is written only by the executor before its
    -- Billstack POST. Revalidate this reservation without deleting its history.
    v_local_retry := v_account.status = 'review'
      AND v_account.review_reason = 'LOCAL_VALIDATION_FAILED'
      AND nullif(btrim(v_account.account_number),'') IS NULL
      AND nullif(btrim(v_account.provider_reference),'') IS NULL;
    IF v_local_retry IS DISTINCT FROM true THEN
      RETURN jsonb_build_object(
        'create_required', false,
        'status', v_account.status,
        'virtual_account_id', v_account.id
      );
    END IF;
  END IF;

  -- Match the executor's profile checks before reserving or reclaiming a row.
  v_name := btrim(regexp_replace(coalesce(v_customer.display_name,''),'[[:space:]]+',' ','g'));
  v_phone := regexp_replace(coalesce(v_customer.phone_number,''),'[-[:space:]()]','','g');
  IF v_phone ~ '^\+?234[789][0-9]{9}$' THEN
    v_phone := '0' || regexp_replace(v_phone,'^\+?234','');
  END IF;
  IF v_name !~ '^[^ ]+ [^ ].*$' OR length(v_name)>200
     OR v_phone !~ '^0[789][0-9]{9}$'
     OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
     OR length(v_email)>254 THEN
    RAISE EXCEPTION 'Complete your full name and a valid Nigerian phone number in Profile first'
      USING ERRCODE='22023';
  END IF;
  -- Bank settings apply to new creation, including a local-only retry.
  IF EXISTS(SELECT 1 FROM public.brandsub_business_funding_banks f
      WHERE f.business_id=p_business_id AND NOT(v_bank=ANY(f.allowed_banks))) THEN
    RAISE EXCEPTION 'This bank is not enabled by your provider'
      USING ERRCODE='22023';
  END IF;

  SELECT k.*
  INTO v_credential
  FROM public.brandsub_billstack_connections c
  JOIN public.brandsub_billstack_credentials k
    ON k.id = c.credential_id
    AND k.business_id = c.business_id
  WHERE c.business_id = p_business_id
    AND k.verification_status IN ('saved', 'verified')
  FOR SHARE OF c, k;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Provider has not configured Billstack';
  END IF;

  IF v_credential.key_version IS DISTINCT FROM 1
     OR nullif(btrim(v_credential.encrypted_secret),'') IS NULL
     OR nullif(btrim(v_credential.encryption_iv),'') IS NULL THEN
    RAISE EXCEPTION 'Reconnect Billstack in your provider Payment Gateway settings'
      USING ERRCODE='22023';
  END IF;

  IF v_local_retry THEN
    UPDATE public.brandsub_billstack_virtual_accounts
    SET status='creating', review_reason=NULL,
      credential_id=v_credential.id,
      provision_token=gen_random_uuid(),
      updated_at=clock_timestamp()
    WHERE id=v_account.id
      AND status='review' AND review_reason='LOCAL_VALIDATION_FAILED'
      AND nullif(btrim(account_number),'') IS NULL
      AND nullif(btrim(provider_reference),'') IS NULL
    RETURNING * INTO v_account;
    IF NOT FOUND THEN RAISE EXCEPTION 'Account request changed. Refresh and try again'; END IF;
  ELSE
  INSERT INTO public.brandsub_billstack_virtual_accounts (
    business_id,
    customer_account_id,
    user_id,
    wallet_id,
    credential_id,
    bank_code
  )
  VALUES (
    p_business_id,
    v_customer.id,
    p_user_id,
    v_wallet.id,
    v_credential.id,
    v_bank
  )
  RETURNING * INTO v_account;
  END IF;

  -- Backend-only response.
  -- Credential fields must never be sent to the customer.
  RETURN jsonb_build_object(
    'create_required', true,
    'status', v_account.status,
    'virtual_account_id', v_account.id,
    'business_id', v_account.business_id,
    'credential_id', v_account.credential_id,
    'bank_code', v_account.bank_code,
    'request_reference', v_account.request_reference,
    'provision_token', v_account.provision_token,
    'email', v_email,
    'display_name', v_name,
    'phone_number', v_phone,
    'encrypted_secret', v_credential.encrypted_secret,
    'encryption_iv', v_credential.encryption_iv,
    'key_version', v_credential.key_version
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_billstack_account_review(p_virtual_account_id uuid, p_user_id uuid, p_provision_token uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_count integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_virtual_account_id IS NULL
     OR p_user_id IS NULL
     OR p_provision_token IS NULL
     OR p_reason IS NULL
     OR p_reason NOT IN (
       'PROVIDER_REJECTED',
       'OUTCOME_UNKNOWN',
       'RESPONSE_MISMATCH',
       'SAVE_FAILED',
       'LOCAL_VALIDATION_FAILED'
     )
  THEN
    RAISE EXCEPTION 'Invalid review details'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.brandsub_billstack_virtual_accounts
  SET status = 'review',
      review_reason = p_reason,
      updated_at = now()
  WHERE id = p_virtual_account_id
    AND user_id = p_user_id
    AND provision_token = p_provision_token
    AND status = 'creating';

  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN jsonb_build_object(
    'review_recorded', v_count = 1
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_billstack_account_save(p_virtual_account_id uuid, p_user_id uuid, p_provision_token uuid, p_request_reference text, p_credential_id uuid, p_bank_code text, p_provider_reference text, p_account_number text, p_account_name text, p_bank_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_account public.brandsub_billstack_virtual_accounts%ROWTYPE;
  v_credential public.brandsub_billstack_credentials%ROWTYPE;
  v_bank text;
  v_already_saved boolean := false;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  v_bank := upper(btrim(p_bank_code));

  IF p_virtual_account_id IS NULL
     OR p_user_id IS NULL
     OR p_provision_token IS NULL
     OR p_credential_id IS NULL
     OR p_request_reference IS NULL
     OR p_bank_code IS NULL
     OR v_bank NOT IN (
       '9PSB', 'SAFEHAVEN', 'PROVIDUS', 'BANKLY', 'PALMPAY'
     )
     OR p_provider_reference IS NULL
     OR length(btrim(p_provider_reference)) NOT BETWEEN 1 AND 200
     OR p_account_number IS NULL
     OR p_account_number !~ '^[0-9]{10}$'
     OR p_account_name IS NULL
     OR length(btrim(p_account_name)) NOT BETWEEN 1 AND 500
     OR p_bank_name IS NULL
     OR length(btrim(p_bank_name)) NOT BETWEEN 1 AND 200
  THEN
    RAISE EXCEPTION 'Invalid account details'
      USING ERRCODE = '22023';
  END IF;

  SELECT a.*
  INTO v_account
  FROM public.brandsub_billstack_virtual_accounts AS a
  WHERE a.id = p_virtual_account_id
    AND a.user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account request not found'
      USING ERRCODE = '42501';
  END IF;

  IF v_account.provision_token IS DISTINCT FROM p_provision_token
     OR v_account.request_reference IS DISTINCT FROM p_request_reference
     OR v_account.credential_id IS DISTINCT FROM p_credential_id
     OR v_account.bank_code IS DISTINCT FROM v_bank
  THEN
    RAISE EXCEPTION 'Account request mismatch'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.brandsub_customer_accounts AS c
    JOIN public.brandsub_customer_wallets AS w
      ON w.customer_account_id = c.id
    WHERE c.id = v_account.customer_account_id
      AND c.business_id = v_account.business_id
      AND c.user_id = v_account.user_id
      AND w.id = v_account.wallet_id
      AND w.currency = 'NGN'
  ) THEN
    RAISE EXCEPTION 'Account ownership mismatch'
      USING ERRCODE = '42501';
  END IF;

  IF v_account.status = 'active' THEN
    IF v_account.account_number IS DISTINCT FROM p_account_number
       OR v_account.provider_reference
          IS DISTINCT FROM btrim(p_provider_reference)
    THEN
      RAISE EXCEPTION 'Saved account mismatch'
        USING ERRCODE = '22023';
    END IF;

    v_already_saved := true;
  ELSE
    IF v_account.status IS DISTINCT FROM 'creating' THEN
      RAISE EXCEPTION 'Account request requires review'
        USING ERRCODE = '55000';
    END IF;

    SELECT c.*
    INTO v_credential
    FROM public.brandsub_billstack_credentials AS c
    WHERE c.id = v_account.credential_id
      AND c.business_id = v_account.business_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Credential not found'
        USING ERRCODE = '42501';
    END IF;

    IF v_credential.verification_status
       NOT IN ('saved', 'verified')
    THEN
      RAISE EXCEPTION 'Credential is unavailable'
        USING ERRCODE = '42501';
    END IF;

    UPDATE public.brandsub_billstack_virtual_accounts AS a
    SET provider_reference = btrim(p_provider_reference),
        account_number = p_account_number,
        account_name = btrim(p_account_name),
        bank_name = btrim(p_bank_name),
        status = 'active',
        activated_at = now(),
        updated_at = now(),
        review_reason = NULL
    WHERE a.id = v_account.id
    RETURNING a.* INTO v_account;

    UPDATE public.brandsub_billstack_credentials
    SET verification_status = 'verified',
        verified_at = now()
    WHERE id = v_credential.id
      AND business_id = v_account.business_id;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'already_saved', v_already_saved,
    'virtual_account_id', v_account.id,
    'status', v_account.status,
    'bank_code', v_account.bank_code,
    'account_number', v_account.account_number,
    'account_name', v_account.account_name,
    'bank_name', v_account.bank_name
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_billstack_connect_begin(p_business_id uuid, p_owner_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     OR NOT public.brandsub_billstack_owner_eligible(
       p_business_id, p_owner_id
     )
  THEN
    RAISE EXCEPTION 'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.brandsub_billstack_connect_attempts AS a (
    business_id,
    last_attempt_at
  )
  VALUES (
    p_business_id,
    clock_timestamp()
  )
  ON CONFLICT (business_id)
  DO UPDATE SET
    last_attempt_at = EXCLUDED.last_attempt_at
  WHERE a.last_attempt_at <
    clock_timestamp() - interval '30 seconds';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wait 30 seconds before trying again'
      USING ERRCODE = 'P0001';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_billstack_connect_save(p_business_id uuid, p_owner_id uuid, p_credential_id uuid, p_encrypted_secret text, p_iv text, p_digest text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_credential public.brandsub_billstack_credentials%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     OR NOT public.brandsub_billstack_owner_eligible(
       p_business_id, p_owner_id
     )
  THEN
    RAISE EXCEPTION 'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_credential_id IS NULL
     OR p_encrypted_secret IS NULL
     OR length(p_encrypted_secret) NOT BETWEEN 40 AND 2048
     OR p_iv IS NULL
     OR octet_length(decode(p_iv, 'base64')) <> 12
     OR p_digest IS NULL
     OR p_digest !~ '^[a-f0-9]{64}$'
  THEN
    RAISE EXCEPTION 'Invalid encrypted credential';
  END IF;

  SELECT *
  INTO v_credential
  FROM public.brandsub_billstack_credentials
  WHERE key_digest = p_digest
  FOR UPDATE;

  IF FOUND THEN
    IF v_credential.business_id IS DISTINCT FROM p_business_id THEN
      RAISE EXCEPTION 'Key belongs to another business'
        USING ERRCODE = '23505';
    END IF;

    IF v_credential.verification_status = 'disabled' THEN
      RAISE EXCEPTION 'This credential is disabled'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    INSERT INTO public.brandsub_billstack_credentials (
      id,
      business_id,
      encrypted_secret,
      encryption_iv,
      key_version,
      key_digest
    )
    VALUES (
      p_credential_id,
      p_business_id,
      p_encrypted_secret,
      p_iv,
      1,
      p_digest
    )
    RETURNING * INTO v_credential;
  END IF;

  INSERT INTO public.brandsub_billstack_connections (
    business_id,
    credential_id
  )
  VALUES (
    p_business_id,
    v_credential.id
  )
  ON CONFLICT (business_id)
  DO UPDATE SET
    credential_id = EXCLUDED.credential_id,
    updated_at = now();

  RETURN jsonb_build_object(
    'business_id', p_business_id,
    'configured', true,
    'connected', v_credential.verification_status = 'verified',
    'verification_status', v_credential.verification_status,
    'verified_at', v_credential.verified_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_billstack_event_record(p_business_id uuid, p_virtual_account_id uuid, p_transaction_reference text, p_merchant_reference text, p_interbank_reference text, p_account_number text, p_reported_amount text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_account public.brandsub_billstack_virtual_accounts%ROWTYPE;
  v_event public.brandsub_billstack_payment_events%ROWTYPE;
  v_interbank text;
  v_inserted boolean;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  v_interbank := nullif(btrim(p_interbank_reference), '');

  IF p_business_id IS NULL
     OR p_virtual_account_id IS NULL
     OR p_transaction_reference IS NULL
     OR length(btrim(p_transaction_reference)) NOT BETWEEN 1 AND 200
     OR p_merchant_reference IS NULL
     OR length(btrim(p_merchant_reference)) NOT BETWEEN 1 AND 200
     OR p_account_number IS NULL
     OR p_account_number !~ '^[0-9]{10}$'
     OR p_reported_amount IS NULL
     OR length(btrim(p_reported_amount)) NOT BETWEEN 1 AND 100
     OR (
       v_interbank IS NOT NULL
       AND length(v_interbank) > 200
     )
  THEN
    RAISE EXCEPTION 'Invalid payment event'
      USING ERRCODE = '22023';
  END IF;

  SELECT a.*
  INTO v_account
  FROM public.brandsub_billstack_virtual_accounts AS a
  WHERE a.id = p_virtual_account_id
    AND a.business_id = p_business_id
    AND a.request_reference = p_merchant_reference
    AND a.account_number = p_account_number
    AND a.status = 'active'
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment account mismatch'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.brandsub_billstack_payment_events (
    business_id,
    virtual_account_id,
    transaction_reference,
    merchant_reference,
    interbank_reference,
    account_number,
    reported_amount
  )
  VALUES (
    p_business_id,
    v_account.id,
    btrim(p_transaction_reference),
    p_merchant_reference,
    v_interbank,
    p_account_number,
    btrim(p_reported_amount)
  )
  ON CONFLICT (business_id, transaction_reference)
  DO NOTHING
  RETURNING * INTO v_event;

  v_inserted := FOUND;

  IF NOT v_inserted THEN
    SELECT e.*
    INTO v_event
    FROM public.brandsub_billstack_payment_events AS e
    WHERE e.business_id = p_business_id
      AND e.transaction_reference = btrim(p_transaction_reference)
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Payment event could not be loaded'
        USING ERRCODE = '40001';
    END IF;

    -- A repeated reference must describe the same payment.
    IF v_event.virtual_account_id IS DISTINCT FROM v_account.id
       OR v_event.merchant_reference IS DISTINCT FROM p_merchant_reference
       OR v_event.account_number IS DISTINCT FROM p_account_number
       OR v_event.reported_amount IS DISTINCT FROM btrim(p_reported_amount)
       OR v_event.interbank_reference IS DISTINCT FROM v_interbank
    THEN
      RAISE EXCEPTION 'Duplicate payment reference mismatch'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'event_id', v_event.id,
    'status', v_event.status,
    'already_recorded', NOT v_inserted
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_billstack_job_finish(p_event_id uuid, p_processing_token uuid, p_result text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_event public.brandsub_billstack_payment_events%ROWTYPE;
  v_delay_seconds integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_event_id IS NULL
     OR p_processing_token IS NULL
     OR p_result IS NULL
     OR p_result NOT IN ('credited', 'pending', 'retry', 'review')
  THEN
    RAISE EXCEPTION 'Invalid processing result'
      USING ERRCODE = '22023';
  END IF;

  SELECT e.*
  INTO v_event
  FROM public.brandsub_billstack_payment_events AS e
  WHERE e.id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment event not found'
      USING ERRCODE = '22023';
  END IF;

  -- An expired worker must not overwrite a newer worker's result.
  IF v_event.processing_token
       IS DISTINCT FROM p_processing_token
  THEN
    RETURN jsonb_build_object(
      'updated', false,
      'reason', 'stale_claim'
    );
  END IF;

  -- Only the credit function may mark a payment as credited.
  -- Trust the database state, not the worker's response alone.
  IF v_event.status = 'credited' THEN
    UPDATE public.brandsub_billstack_payment_events
    SET processing_token = NULL,
        processing_until = NULL,
        last_processing_result = 'credited',
        updated_at = now()
    WHERE id = v_event.id;

    RETURN jsonb_build_object(
      'updated', true,
      'status', 'credited'
    );
  END IF;

  IF v_event.status <> 'received' THEN
    UPDATE public.brandsub_billstack_payment_events
    SET processing_token = NULL,
        processing_until = NULL,
        updated_at = now()
    WHERE id = v_event.id;

    RETURN jsonb_build_object(
      'updated', true,
      'status', v_event.status
    );
  END IF;

  IF p_result = 'credited' THEN
    RAISE EXCEPTION 'Credit has not been recorded'
      USING ERRCODE = '55000';
  END IF;

  IF p_result = 'review' THEN
    UPDATE public.brandsub_billstack_payment_events
    SET status = 'review',
        review_reason = 'Verification requires manual review',
        processing_token = NULL,
        processing_until = NULL,
        last_processing_result = 'review',
        updated_at = now()
    WHERE id = v_event.id;

    RETURN jsonb_build_object(
      'updated', true,
      'status', 'review'
    );
  END IF;

  -- Increase the retry delay, up to one hour.
  v_delay_seconds := least(
    3600,
    (
      30 * power(
        2::numeric,
        least(v_event.processing_attempts, 7)
      )
    )::integer
  );

  UPDATE public.brandsub_billstack_payment_events
  SET processing_token = NULL,
      processing_until = NULL,
      next_attempt_at = now()
        + make_interval(secs => v_delay_seconds),
      last_processing_result = p_result,
      updated_at = now()
  WHERE id = v_event.id;

  RETURN jsonb_build_object(
    'updated', true,
    'status', 'received',
    'retry_after_seconds', v_delay_seconds
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_billstack_jobs_claim(p_limit integer DEFAULT 5)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_jobs jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_limit IS NULL OR p_limit < 1 OR p_limit > 10 THEN
    RAISE EXCEPTION 'Batch size must be between 1 and 10'
      USING ERRCODE = '22023';
  END IF;

  WITH candidates AS (
    SELECT e.id
    FROM public.brandsub_billstack_payment_events AS e
    WHERE e.status = 'received'
      AND e.next_attempt_at <= now()
      AND (
        e.processing_until IS NULL
        OR e.processing_until <= now()
      )
    ORDER BY e.next_attempt_at, e.received_at, e.id
    LIMIT p_limit
    FOR UPDATE SKIP LOCKED
  ),
  claimed AS (
    UPDATE public.brandsub_billstack_payment_events AS e
    SET processing_token = gen_random_uuid(),
        processing_until = now() + interval '5 minutes',
        processing_attempts = least(
          e.processing_attempts, 999999
        ) + 1,
        updated_at = now()
    FROM candidates AS c
    WHERE e.id = c.id
    RETURNING
      e.id,
      e.processing_token,
      e.processing_attempts
  )
  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'event_id', id,
        'processing_token', processing_token,
        'attempt', processing_attempts
      )
    ),
    '[]'::jsonb
  )
  INTO v_jobs
  FROM claimed;

  RETURN v_jobs;
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_billstack_owner_eligible(p_business_id uuid, p_owner_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.businesses b
    JOIN auth.users u ON u.id = b.owner_id
    WHERE b.id = p_business_id
      AND b.owner_id = p_owner_id
      AND b.status = 'active'
      AND u.email_confirmed_at IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.business_subscriptions s
        WHERE s.business_id = b.id
          AND s.status = 'active'
          AND s.starts_at <= now()
          AND s.expires_at > now()
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_billstack_payment_credit(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_event public.brandsub_billstack_payment_events%ROWTYPE;
  v_account public.brandsub_billstack_virtual_accounts%ROWTYPE;
  v_wallet public.brandsub_customer_wallets%ROWTYPE;
  v_customer public.brandsub_customer_accounts%ROWTYPE;
  v_ledger public.brandsub_wallet_ledger%ROWTYPE;
  v_naira numeric;
  v_kobo bigint;
  v_ledger_id uuid;
  v_idempotency text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_event_id IS NULL THEN
    RAISE EXCEPTION 'Payment event ID required'
      USING ERRCODE = '22023';
  END IF;

  SELECT e.*
  INTO v_event
  FROM public.brandsub_billstack_payment_events AS e
  WHERE e.id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment event not found'
      USING ERRCODE = '22023';
  END IF;

  IF v_event.status IS NULL
     OR v_event.status NOT IN ('received', 'credited')
  THEN
    RAISE EXCEPTION 'Payment requires review'
      USING ERRCODE = '55000';
  END IF;

  IF v_event.verified_at IS NULL
     OR v_event.verified_amount_text IS NULL
     OR v_event.reported_amount IS NULL
  THEN
    RAISE EXCEPTION 'Verified payment required'
      USING ERRCODE = '42501';
  END IF;

  -- Incoming amounts are in naira, with at most two decimals.
  IF v_event.verified_amount_text
       !~ '^(0|[1-9][0-9]{0,13})([.][0-9]{1,2})?$'
     OR v_event.reported_amount
       !~ '^(0|[1-9][0-9]{0,13})([.][0-9]{1,2})?$'
  THEN
    RAISE EXCEPTION 'Invalid naira amount'
      USING ERRCODE = '22023';
  END IF;

  v_naira := v_event.verified_amount_text::numeric;

  IF v_naira <= 0
     OR v_naira * 100 > 9000000000000000
     OR v_naira <> v_event.reported_amount::numeric
  THEN
    RAISE EXCEPTION 'Payment amount mismatch or outside limits'
      USING ERRCODE = '22023';
  END IF;

  -- Exact conversion: 100 naira becomes 10000 kobo.
  
  v_kobo := (v_naira * 100)::bigint;

  -- brandsub_funding_fee_v1: 0.5%, rounded to nearest kobo.
  -- Existing credited payments retain their original gross credit
  -- when no fee snapshot exists.
  IF v_event.funding_gross_kobo IS NULL
     AND v_event.funding_fee_kobo IS NULL
     AND v_event.funding_net_kobo IS NULL
  THEN
    v_event.funding_gross_kobo := v_kobo;

    IF v_event.status = 'credited' THEN
      v_event.funding_fee_kobo := 0;
    ELSE
      v_event.funding_fee_kobo :=
        round(v_kobo::numeric / 200)::bigint;
    END IF;

    v_event.funding_net_kobo :=
      v_event.funding_gross_kobo
      - v_event.funding_fee_kobo;

  ELSIF v_event.funding_gross_kobo IS NULL
     OR v_event.funding_fee_kobo IS NULL
     OR v_event.funding_net_kobo IS NULL
  THEN
    RAISE EXCEPTION 'Incomplete funding fee snapshot'
      USING ERRCODE = '55000';
  END IF;

  IF v_event.funding_gross_kobo IS DISTINCT FROM v_kobo
     OR v_event.funding_fee_kobo < 0
     OR v_event.funding_net_kobo <= 0
     OR v_event.funding_net_kobo IS DISTINCT FROM
        (
          v_event.funding_gross_kobo
          - v_event.funding_fee_kobo
        )
  THEN
    RAISE EXCEPTION 'Funding fee snapshot mismatch'
      USING ERRCODE = '55000';
  END IF;

  UPDATE public.brandsub_billstack_payment_events
  SET funding_gross_kobo = v_event.funding_gross_kobo,
      funding_fee_kobo = v_event.funding_fee_kobo,
      funding_net_kobo = v_event.funding_net_kobo
  WHERE id = v_event.id;

  -- Only the net amount is credited to the customer wallet.
  v_kobo := v_event.funding_net_kobo;


  SELECT a.*
  INTO v_account
  FROM public.brandsub_billstack_virtual_accounts AS a
  WHERE a.id = v_event.virtual_account_id
    AND a.business_id = v_event.business_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment account not found'
      USING ERRCODE = '42501';
  END IF;

  IF v_account.account_number
       IS DISTINCT FROM v_event.account_number
     OR v_account.request_reference
       IS DISTINCT FROM v_event.merchant_reference
     OR v_event.interbank_reference IS NULL
     OR v_event.transaction_reference
       IS DISTINCT FROM v_event.interbank_reference
  THEN
    RAISE EXCEPTION 'Payment account mismatch'
      USING ERRCODE = '42501';
  END IF;

  v_idempotency := 'billstack:funding:' || v_event.id::text;

  IF v_event.status = 'credited' THEN
    SELECT l.*
    INTO v_ledger
    FROM public.brandsub_wallet_ledger AS l
    WHERE l.id = v_event.ledger_entry_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Credit record missing'
        USING ERRCODE = '55000';
    END IF;

    IF v_ledger.wallet_id IS DISTINCT FROM v_account.wallet_id
       OR v_ledger.operation IS DISTINCT FROM 'funding'
       OR v_ledger.wallet_delta_kobo IS DISTINCT FROM v_kobo
       OR v_ledger.clearing_account
          IS DISTINCT FROM 'payment_clearing'
       OR v_ledger.source IS DISTINCT FROM 'billstack'
       OR v_ledger.external_reference
          IS DISTINCT FROM v_event.id::text
       OR v_ledger.idempotency_key IS DISTINCT FROM v_idempotency
       OR v_ledger.original_entry_id IS NOT NULL
    THEN
      RAISE EXCEPTION 'Existing credit mismatch; review required'
        USING ERRCODE = '55000';
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'already_credited', true,
      'event_id', v_event.id,
      'ledger_entry_id', v_ledger.id,
      'amount_kobo', v_kobo::text,
      'gross_amount_kobo', v_event.funding_gross_kobo::text,
      'fee_kobo', v_event.funding_fee_kobo::text
    );
  END IF;

  SELECT w.*
  INTO v_wallet
  FROM public.brandsub_customer_wallets AS w
  WHERE w.id = v_account.wallet_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet not found'
      USING ERRCODE = '42501';
  END IF;

  SELECT c.*
  INTO v_customer
  FROM public.brandsub_customer_accounts AS c
  WHERE c.id = v_account.customer_account_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer account not found'
      USING ERRCODE = '42501';
  END IF;

  IF v_wallet.customer_account_id IS DISTINCT FROM v_customer.id
     OR v_customer.business_id IS DISTINCT FROM v_event.business_id
     OR v_customer.user_id IS DISTINCT FROM v_account.user_id
     OR v_wallet.currency IS DISTINCT FROM 'NGN'
  THEN
    RAISE EXCEPTION 'Wallet ownership mismatch'
      USING ERRCODE = '42501';
  END IF;

  IF v_wallet.status IS NULL
     OR v_wallet.status NOT IN ('pending', 'active', 'frozen')
  THEN
    RAISE EXCEPTION 'Wallet requires review'
      USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.brandsub_wallet_ledger (
    wallet_id,
    operation,
    wallet_delta_kobo,
    clearing_account,
    idempotency_key,
    source,
    external_reference,
    original_entry_id
  )
  VALUES (
    v_wallet.id,
    'funding',
    v_kobo,
    'payment_clearing',
    v_idempotency,
    'billstack',
    v_event.id::text,
    NULL
  )
  RETURNING id INTO v_ledger_id;

  UPDATE public.brandsub_billstack_payment_events
  SET status = 'credited',
      ledger_entry_id = v_ledger_id,
      credited_at = now(),
      updated_at = now()
  WHERE id = v_event.id;

  UPDATE public.brandsub_customer_wallets
  SET status = 'active'
  WHERE id = v_wallet.id
    AND status = 'pending';

  RETURN jsonb_build_object(
    'success', true,
    'already_credited', false,
    'event_id', v_event.id,
    'ledger_entry_id', v_ledger_id,
    'amount_kobo', v_kobo::text,
      'gross_amount_kobo', v_event.funding_gross_kobo::text,
      'fee_kobo', v_event.funding_fee_kobo::text
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_billstack_verification_context(p_event_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_event public.brandsub_billstack_payment_events%ROWTYPE;
  v_account public.brandsub_billstack_virtual_accounts%ROWTYPE;
  v_credential public.brandsub_billstack_credentials%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  SELECT e.*
  INTO v_event
  FROM public.brandsub_billstack_payment_events AS e
  WHERE e.id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment event not found'
      USING ERRCODE = '22023';
  END IF;

  IF v_event.status = 'credited' THEN
    RETURN jsonb_build_object(
      'event_id', v_event.id,
      'status', 'credited',
      'ledger_entry_id', v_event.ledger_entry_id
    );
  END IF;

  IF v_event.status <> 'received' THEN
    RAISE EXCEPTION 'Payment requires review'
      USING ERRCODE = '55000';
  END IF;

  SELECT a.*
  INTO v_account
  FROM public.brandsub_billstack_virtual_accounts AS a
  WHERE a.id = v_event.virtual_account_id
    AND a.business_id = v_event.business_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment account not found'
      USING ERRCODE = '42501';
  END IF;

  IF v_account.account_number
       IS DISTINCT FROM v_event.account_number
     OR v_account.request_reference
       IS DISTINCT FROM v_event.merchant_reference
     OR v_event.interbank_reference
       IS DISTINCT FROM v_event.transaction_reference
     OR v_account.provider_reference IS NULL
  THEN
    RAISE EXCEPTION 'Payment account mismatch'
      USING ERRCODE = '42501';
  END IF;

  SELECT c.*
  INTO v_credential
  FROM public.brandsub_billstack_credentials AS c
  WHERE c.id = v_account.credential_id
    AND c.business_id = v_account.business_id
    AND c.verification_status = 'verified';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment credential unavailable'
      USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'event_id', v_event.id,
    'status', v_event.status,
    'business_id', v_event.business_id,
    'virtual_account_id', v_account.id,
    'session_id', v_event.transaction_reference,
    'provider_reference', v_account.provider_reference,
    'account_number', v_account.account_number,
    'bank_code', v_account.bank_code,
    'reported_amount', v_event.reported_amount,
    'verified_at', v_event.verified_at,
    'credential_id', v_credential.id,
    'encrypted_secret', v_credential.encrypted_secret,
    'encryption_iv', v_credential.encryption_iv,
    'key_version', v_credential.key_version
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_billstack_verification_save(p_event_id uuid, p_session_id text, p_provider_reference text, p_account_number text, p_bank_code text, p_amount_text text, p_payment_status text, p_is_settled boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_event public.brandsub_billstack_payment_events%ROWTYPE;
  v_account public.brandsub_billstack_virtual_accounts%ROWTYPE;
  v_amount numeric;
  v_reported numeric;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_event_id IS NULL
     OR p_session_id IS NULL
     OR p_provider_reference IS NULL
     OR p_account_number IS NULL
     OR p_bank_code IS NULL
     OR p_payment_status IS DISTINCT FROM 'SUCCESS'
     OR p_is_settled IS DISTINCT FROM true
     OR p_amount_text IS NULL
  THEN
    RAISE EXCEPTION 'Successful settled payment required'
      USING ERRCODE = '22023';
  END IF;

  IF p_amount_text !~ '^(0|[1-9][0-9]{0,13})([.][0-9]{1,2})?$' THEN
    RAISE EXCEPTION 'Invalid verified amount'
      USING ERRCODE = '22023';
  END IF;

  v_amount := p_amount_text::numeric;

  IF v_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be positive'
      USING ERRCODE = '22023';
  END IF;

  SELECT e.*
  INTO v_event
  FROM public.brandsub_billstack_payment_events AS e
  WHERE e.id = p_event_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment event not found'
      USING ERRCODE = '22023';
  END IF;

  IF v_event.status NOT IN ('received', 'credited') THEN
    RAISE EXCEPTION 'Payment requires review'
      USING ERRCODE = '55000';
  END IF;

  SELECT a.*
  INTO v_account
  FROM public.brandsub_billstack_virtual_accounts AS a
  WHERE a.id = v_event.virtual_account_id
    AND a.business_id = v_event.business_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment account not found'
      USING ERRCODE = '42501';
  END IF;

  IF v_event.transaction_reference IS DISTINCT FROM p_session_id
     OR v_event.interbank_reference IS DISTINCT FROM p_session_id
     OR v_account.provider_reference
       IS DISTINCT FROM p_provider_reference
     OR v_account.account_number IS DISTINCT FROM p_account_number
     OR v_event.account_number IS DISTINCT FROM p_account_number
     OR v_account.bank_code IS DISTINCT FROM p_bank_code
     OR v_account.request_reference
       IS DISTINCT FROM v_event.merchant_reference
  THEN
    RAISE EXCEPTION 'Verified payment does not match stored event'
      USING ERRCODE = '22023';
  END IF;

  IF v_event.reported_amount
     !~ '^(0|[1-9][0-9]{0,13})([.][0-9]{1,2})?$'
  THEN
    RAISE EXCEPTION 'Stored payment amount requires review'
      USING ERRCODE = '22023';
  END IF;

  v_reported := v_event.reported_amount::numeric;

  IF v_amount <> v_reported THEN
    RAISE EXCEPTION 'Payment amount mismatch'
      USING ERRCODE = '22023';
  END IF;

  IF v_event.verified_at IS NOT NULL THEN
    IF v_event.verified_amount_text IS NULL
       OR v_event.verified_amount_text::numeric <> v_amount
    THEN
      RAISE EXCEPTION 'Previous verification mismatch'
        USING ERRCODE = '22023';
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'event_id', v_event.id,
      'already_verified', true,
      'status', v_event.status
    );
  END IF;

  IF v_event.status = 'credited' THEN
    RAISE EXCEPTION 'Credited payment has no verification record'
      USING ERRCODE = '55000';
  END IF;

  UPDATE public.brandsub_billstack_payment_events
  SET verified_at = now(),
      verified_amount_text = v_amount::text,
      updated_at = now()
  WHERE id = v_event.id;

  RETURN jsonb_build_object(
    'success', true,
    'event_id', v_event.id,
    'already_verified', false,
    'status', v_event.status
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_billstack_webhook_context(p_business_id uuid, p_merchant_reference text, p_account_number text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_account public.brandsub_billstack_virtual_accounts%ROWTYPE;
  v_credential public.brandsub_billstack_credentials%ROWTYPE;
  v_matches integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_business_id IS NULL
     OR p_merchant_reference IS NULL
     OR length(btrim(p_merchant_reference)) NOT BETWEEN 1 AND 200
     OR p_account_number IS NULL
     OR p_account_number !~ '^[0-9]{10}$'
  THEN
    RAISE EXCEPTION 'Invalid webhook details'
      USING ERRCODE = '22023';
  END IF;

  -- The parameter name is retained for compatibility.
  -- Its value must now be the BillStack account reference
  -- received in the webhook, not our original request reference.
  SELECT count(*)
  INTO v_matches
  FROM public.brandsub_billstack_virtual_accounts AS a
  WHERE a.business_id = p_business_id
    AND a.provider_reference = p_merchant_reference
    AND a.account_number = p_account_number
    AND a.status = 'active';

  IF v_matches <> 1 THEN
    RAISE EXCEPTION 'Payment account could not be uniquely resolved'
      USING ERRCODE = '42501';
  END IF;

  SELECT a.*
  INTO v_account
  FROM public.brandsub_billstack_virtual_accounts AS a
  WHERE a.business_id = p_business_id
    AND a.provider_reference = p_merchant_reference
    AND a.account_number = p_account_number
    AND a.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Matching account not found'
      USING ERRCODE = '42501';
  END IF;

  SELECT c.*
  INTO v_credential
  FROM public.brandsub_billstack_credentials AS c
  WHERE c.id = v_account.credential_id
    AND c.business_id = v_account.business_id
    AND c.verification_status = 'verified';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Account credential unavailable'
      USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'business_id', v_account.business_id,
    'virtual_account_id', v_account.id,
    'credential_id', v_credential.id,
    'request_reference', v_account.request_reference,
    'provider_reference', v_account.provider_reference,
    'bank_code', v_account.bank_code,
    'account_number', v_account.account_number,
    'encrypted_secret', v_credential.encrypted_secret,
    'encryption_iv', v_credential.encryption_iv,
    'key_version', v_credential.key_version
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_can_manage_logo(p_object_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT
    auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.businesses b
      WHERE p_object_name = b.id::text || '/logo'
        AND b.owner_id = auth.uid()
        AND b.status = 'active'
        AND EXISTS (
          SELECT 1
          FROM public.business_subscriptions s
          WHERE s.business_id = b.id
            AND s.status = 'active'
            AND s.starts_at <= now()
            AND s.expires_at > now()
        )
    );
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_can_manage_services(p_business_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT auth.uid() IS NOT NULL
  AND EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.owner_id = auth.uid()
      AND b.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.business_subscriptions s
        WHERE s.business_id = b.id
          AND s.status = 'active'
          AND s.starts_at <= now()
          AND s.expires_at > now()
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_can_read_published_logo(p_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.brandsub_business_branding br
    JOIN public.businesses b ON b.id = br.business_id
    WHERE br.logo_path = p_path
      AND split_part(p_path, '/', 1) = b.id::text
      AND b.status = 'active'
      AND EXISTS (SELECT 1 FROM public.brandsub_public_storefronts s
        WHERE s.business_id = b.id AND s.is_published = true)
      AND EXISTS (SELECT 1 FROM public.business_subscriptions s
        WHERE s.business_id = b.id AND s.status = 'active'
          AND s.starts_at <= now() AND s.expires_at > now())
  );
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_contact_phone_normalize(p_value text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare
  v text;
begin
  if p_value is null or btrim(p_value) = '' then
    return null;
  end if;

  if length(p_value) > 80 then
    raise exception 'Phone number is too long'
      using errcode = '22023';
  end if;

  v := regexp_replace(
    btrim(p_value),
    '[ ()-]',
    '',
    'g'
  );

  if v ~ '^0[789][0-9]{9}$' then
    v := '+234' || substr(v, 2);

  elsif v ~ '^234[789][0-9]{9}$' then
    v := '+' || v;
  end if;

  if v !~ '^\+[1-9][0-9]{7,14}$' then
    raise exception
      'Use a Nigerian mobile number or an international number starting with +'
      using errcode = '22023';
  end if;

  return v;
end;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_airtime_purchase_status(p_business_id uuid, p_client_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_customer uuid; v_purchase public.brandsub_airtime_purchases%ROWTYPE;
BEGIN
 SELECT c.id INTO v_customer FROM public.brandsub_customer_accounts c JOIN auth.users u ON u.id=c.user_id AND u.email_confirmed_at IS NOT NULL WHERE c.business_id=p_business_id AND c.user_id=auth.uid() AND c.account_status='active';
 IF v_customer IS NULL THEN RAISE EXCEPTION 'Active verified customer required' USING ERRCODE='42501'; END IF;
 SELECT * INTO v_purchase FROM public.brandsub_airtime_purchases WHERE customer_account_id=v_customer AND business_id=p_business_id AND client_request_id=p_client_request_id;
 IF NOT FOUND THEN RETURN jsonb_build_object('success',true,'business_id',p_business_id,'client_request_id',p_client_request_id,'found',false); END IF;
 RETURN jsonb_build_object('success',true,'business_id',p_business_id,'client_request_id',p_client_request_id,'found',true,'purchase_id',v_purchase.id,'network_code',v_purchase.network_code,'phone_number',v_purchase.phone_number,'amount_kobo',v_purchase.amount_kobo::text,'status',v_purchase.status,'reference',v_purchase.provider_request_reference,'created_at',v_purchase.created_at,'completed_at',v_purchase.completed_at);
END; $function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_airtime_settings(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_setup jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT EXISTS(SELECT 1 FROM public.brandsub_customer_accounts c JOIN auth.users u ON u.id=c.user_id AND u.email_confirmed_at IS NOT NULL WHERE c.business_id=p_business_id AND c.user_id=auth.uid() AND c.account_status='active') THEN
  RAISE EXCEPTION 'Active verified customer required' USING ERRCODE='42501';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.businesses b WHERE b.id=p_business_id AND b.status='active' AND EXISTS(SELECT 1 FROM public.business_subscriptions s WHERE s.business_id=b.id AND s.status='active' AND s.starts_at<=now() AND s.expires_at>now())) THEN
  RAISE EXCEPTION 'Provider unavailable' USING ERRCODE='42501';
 END IF;
 v_setup:=public.brandsub_airtime_setup_snapshot(p_business_id);
 RETURN jsonb_build_object('business_id',p_business_id,
   'is_enabled',coalesce((v_setup->>'is_enabled')::boolean AND v_setup->>'provider_code'='mkkdata' AND (v_setup->>'connection_ready')::boolean AND (v_setup->>'service_enabled')::boolean AND (v_setup->>'published')::boolean,false),
   'min_amount_kobo',v_setup->>'min_amount_kobo','max_amount_kobo',v_setup->>'max_amount_kobo');
END; $function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_billstack_accounts(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid;
  v_customer_id uuid;
  v_accounts jsonb;
BEGIN
  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Please sign in again'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users AS u
    WHERE u.id = v_user_id
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Verified email required'
      USING ERRCODE = '42501';
  END IF;

  SELECT c.id
  INTO v_customer_id
  FROM public.brandsub_customer_accounts AS c
  WHERE c.business_id = p_business_id
    AND c.user_id = v_user_id
    AND c.account_status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active customer account required'
      USING ERRCODE = '42501';
  END IF;

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', a.id,
        'bank_code', a.bank_code,
        'status', a.status,
        'account_number',
          CASE WHEN a.status = 'active'
            THEN a.account_number ELSE NULL END,
        'account_name',
          CASE WHEN a.status = 'active'
            THEN a.account_name ELSE NULL END,
        'bank_name',
          CASE WHEN a.status = 'active'
            THEN a.bank_name ELSE NULL END
      )
      ORDER BY a.created_at, a.id
    ),
    '[]'::jsonb
  )
  INTO v_accounts
  FROM public.brandsub_billstack_virtual_accounts AS a
  JOIN public.brandsub_customer_wallets AS w
    ON w.id = a.wallet_id
    AND w.customer_account_id = v_customer_id
    AND w.currency = 'NGN'
  WHERE a.business_id = p_business_id
    AND a.customer_account_id = v_customer_id
    AND a.user_id = v_user_id;

  RETURN jsonb_build_object(
    'business_id', p_business_id,
    'accounts', v_accounts,
    'allowed_banks', coalesce((SELECT to_jsonb(f.allowed_banks)
      FROM public.brandsub_business_funding_banks f
      WHERE f.business_id = p_business_id), '["9PSB","SAFEHAVEN","PROVIDUS"]'::jsonb)
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_catalog(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_services jsonb;
  v_customer uuid;
  v_plans jsonb;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.brandsub_customer_accounts c
    JOIN auth.users u ON u.id = c.user_id
    WHERE c.business_id = p_business_id
      AND c.user_id = v_user
      AND c.account_status = 'active'
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Active customer account required'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.brandsub_public_storefronts s
        WHERE s.business_id = b.id
          AND s.is_published = true
      )
      AND EXISTS (
        SELECT 1
        FROM public.business_subscriptions s
        WHERE s.business_id = b.id
          AND s.status = 'active'
          AND s.starts_at <= now()
          AND s.expires_at > now()
      )
  ) THEN
    RAISE EXCEPTION 'Provider is unavailable'
      USING ERRCODE = '42501';
  END IF;

  SELECT id
  INTO v_customer
  FROM public.brandsub_customer_accounts
  WHERE business_id = p_business_id
    AND user_id = v_user
    AND account_status = 'active';

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'service_code', v.code,
        'is_enabled', EXISTS (
          SELECT 1
          FROM public.brandsub_business_services s
          WHERE s.business_id = p_business_id
            AND s.service_code = v.code
            AND s.is_enabled = true
        )
      )
      ORDER BY v.position
    ),
    '[]'::jsonb
  )
  INTO v_services
  FROM (
    VALUES
      ('data', 1),
      ('airtime', 2),
      ('cable', 3),
      ('electricity', 4)
  ) v(code, position);

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', p.id,
        'network_code', p.network_code,
        'plan_name', p.plan_name,
        'plan_type', p.plan_type,
        'validity', p.validity,
        'selling_price',
          public.brandsub_effective_data_price(
            p_business_id,
            v_customer,
            p.id,
            p.selling_price
          )::text
      )
      ORDER BY
        p.network_code,
        public.brandsub_effective_data_price(
          p_business_id,
          v_customer,
          p.id,
          p.selling_price
        ),
        p.plan_name,
        p.id
    ),
    '[]'::jsonb
  )
  INTO v_plans
  FROM public.brandsub_data_plans p
  WHERE p.business_id = p_business_id
    AND p.is_enabled = true
    AND p.provider_code IN ('mkkdata', 'smeplug')
    AND p.network_code IN ('mtn', 'airtel', 'glo', '9mobile')
    AND (
      (
        p.provider_code = 'mkkdata'
        AND p.provider_plan_id ~ '^[1-9][0-9]{0,14}$'
      )
      OR
      (
        p.provider_code = 'smeplug'
        AND p.provider_plan_id
          ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$'
      )
    )
    AND public.brandsub_effective_data_price(
      p_business_id, v_customer, p.id, p.selling_price
    ) <= 90000000000000
    AND p.provider_price <= 90000000000000
    AND public.brandsub_effective_data_price(
      p_business_id, v_customer, p.id, p.selling_price
    ) * 100 = trunc(
      public.brandsub_effective_data_price(
        p_business_id, v_customer, p.id, p.selling_price
      ) * 100
    )
    AND p.provider_price * 100 = trunc(p.provider_price * 100)
    AND public.brandsub_effective_data_price(
      p_business_id, v_customer, p.id, p.selling_price
    ) > 0
    AND public.brandsub_effective_data_price(
      p_business_id, v_customer, p.id, p.selling_price
    )::text NOT IN ('NaN', 'Infinity', '-Infinity')
    AND (
      p.provider_verified_at IS NOT NULL
      OR (
        p.catalog_source = 'manual'
        AND p.manual_confirmed_at IS NOT NULL
      )
    )
    AND p.provider_price > 0
    AND public.brandsub_effective_data_price(
      p_business_id, v_customer, p.id, p.selling_price
    ) >= p.provider_price
    AND p.provider_price::text NOT IN (
      'NaN', 'Infinity', '-Infinity'
    )
    AND EXISTS (
      SELECT 1
      FROM public.brandsub_business_provider_routes r
      WHERE r.business_id = p_business_id
        AND r.service_code = 'data'
        AND r.provider_code = p.provider_code
    )
    AND EXISTS (
      SELECT 1
      FROM public.brandsub_provider_credentials k
      WHERE k.business_id = p_business_id
        AND k.provider_code = p.provider_code
        AND k.connection_status = 'connected'
        AND k.key_version = 1
        AND length(k.encrypted_token) > 0
        AND length(k.encryption_iv) > 0
    )
    AND EXISTS (
      SELECT 1
      FROM public.brandsub_business_services s
      WHERE s.business_id = p_business_id
        AND s.service_code = 'data'
        AND s.is_enabled = true
    );

  RETURN jsonb_build_object(
    'business_id', p_business_id,
    'services', v_services,
    'plans', v_plans
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_data_purchase_status(p_business_id uuid, p_client_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_customer uuid;
  v_purchase public.brandsub_data_purchases%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated'
     OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Please sign in again'
      USING ERRCODE = '42501';
  END IF;

  IF p_business_id IS NULL
     OR p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'Invalid purchase status request'
      USING ERRCODE = '22023';
  END IF;

  SELECT a.id
  INTO v_customer
  FROM public.brandsub_customer_accounts a
  JOIN auth.users u ON u.id = a.user_id
  WHERE a.business_id = p_business_id
    AND a.user_id = auth.uid()
    AND a.account_status = 'active'
    AND u.email_confirmed_at IS NOT NULL;

  IF v_customer IS NULL THEN
    RAISE EXCEPTION 'Customer account unavailable'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_purchase
  FROM public.brandsub_data_purchases
  WHERE business_id = p_business_id
    AND customer_account_id = v_customer
    AND client_request_id = p_client_request_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', true,
      'found', false,
      'business_id', p_business_id,
      'client_request_id', p_client_request_id
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'found', true,
    'business_id', p_business_id,
    'client_request_id', p_client_request_id,
    'purchase_id', v_purchase.id,
    'status', v_purchase.status,
    'plan_name', v_purchase.plan_name,
    'network_code', v_purchase.network_code,
    'phone_number', v_purchase.phone_number,
    'amount_kobo', v_purchase.amount_kobo::text,
    'created_at', v_purchase.created_at,
    'completed_at', v_purchase.completed_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_finish_registration(p_business_id uuid, p_display_name text, p_username text, p_phone_number text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid;
  v_id uuid;
  v_name text;
  v_username text;
  v_phone text;
BEGIN

  v_user_id := auth.uid();
  v_name := btrim(COALESCE(p_display_name, ''));
  v_username := lower(
    btrim(COALESCE(p_username, ''))
  );
  v_phone := regexp_replace(
    COALESCE(p_phone_number, ''),
    '[^0-9]', '', 'g'
  );

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = v_user_id
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Verify your email first';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.brandsub_public_storefronts s
    WHERE s.business_id = p_business_id
      AND s.is_published = true
  ) THEN
    RAISE EXCEPTION 'Provider is unavailable';
  END IF;

  IF char_length(v_name) NOT BETWEEN 2 AND 80
  THEN
    RAISE EXCEPTION
      'Full name must be 2 to 80 characters';
  END IF;

  IF v_username !~ '^[a-z0-9_]{3,24}$'
  THEN
    RAISE EXCEPTION
      'Username must be 3 to 24 letters, numbers or underscores';
  END IF;

  -- Accept Nigerian numbers starting with
  -- 070, 080, 081, 090, 091, etc.

  IF v_phone ~ '^0[789][01][0-9]{8}$' THEN
    v_phone := '234' || substring(v_phone FROM 2);
  ELSIF v_phone !~ '^234[789][01][0-9]{8}$'
  THEN
    RAISE EXCEPTION
      'Enter a valid Nigerian phone number';
  END IF;

  -- Preserve blocked-account status.

  IF EXISTS (
    SELECT 1
    FROM public.brandsub_customer_accounts c
    WHERE c.business_id = p_business_id
      AND c.user_id = v_user_id
      AND c.account_status = 'blocked'
  ) THEN
    RAISE EXCEPTION 'Customer account is blocked';
  END IF;

  INSERT INTO public.brandsub_customer_accounts (
    business_id,
    user_id,
    display_name,
    username,
    phone_number
  )
  VALUES (
    p_business_id,
    v_user_id,
    v_name,
    v_username,
    v_phone
  )

  ON CONFLICT (business_id, user_id)
  DO UPDATE SET
    display_name = EXCLUDED.display_name,
    username = EXCLUDED.username,
    phone_number = EXCLUDED.phone_number,
    updated_at = now()
  WHERE
    public.brandsub_customer_accounts.account_status
      = 'active'

  RETURNING id INTO v_id;

  IF v_id IS NULL THEN
    RAISE EXCEPTION
      'Registration could not be completed';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'business_id', p_business_id,
    'account_id', v_id
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_join(p_business_id uuid, p_display_name text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE

  v_user_id uuid;
  v_account_id uuid;
  v_status text;
  v_name text;

BEGIN

  v_user_id := auth.uid();
  v_name := btrim(p_display_name);

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION
      'Authentication required';
  END IF;

  IF p_business_id IS NULL THEN
    RAISE EXCEPTION
      'Business ID is required';
  END IF;

  IF v_name IS NULL OR
     char_length(v_name) NOT BETWEEN 2 AND 80
  THEN
    RAISE EXCEPTION
      'Name must contain 2 to 80 characters';
  END IF;

  -- Require a confirmed email.

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = v_user_id
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION
      'Please verify your email address';
  END IF;

  -- Confirm business exists.

  IF NOT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
  ) THEN
    RAISE EXCEPTION
      'Business not found';
  END IF;

  -- Do not reactivate blocked accounts.

  IF EXISTS (
    SELECT 1
    FROM public.brandsub_customer_accounts c
    WHERE c.business_id = p_business_id
      AND c.user_id = v_user_id
      AND c.account_status = 'blocked'
  ) THEN
    RAISE EXCEPTION
      'Customer account is blocked';
  END IF;

  -- Register or update display name.

  INSERT INTO public.brandsub_customer_accounts (
    business_id,
    user_id,
    display_name
  )
  VALUES (
    p_business_id,
    v_user_id,
    v_name
  )

  ON CONFLICT (business_id, user_id)

  DO UPDATE SET
    display_name = EXCLUDED.display_name,
    updated_at = now()

  RETURNING
    id,
    account_status
  INTO
    v_account_id,
    v_status;

  RETURN jsonb_build_object(
    'success', true,
    'account_id', v_account_id,
    'business_id', p_business_id,
    'account_status', v_status
  );

END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_login_begin_v2(p_bucket_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r brandsub_login_security.limits%ROWTYPE; t timestamptz; lease uuid;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN
  RAISE EXCEPTION 'Backend access required' USING ERRCODE='42501';
 END IF;
 IF p_bucket_key IS NULL OR p_bucket_key !~ '^[0-9a-f]{64}$' THEN
  RAISE EXCEPTION 'Invalid login request';
 END IF;
 INSERT INTO brandsub_login_security.limits(bucket_key) VALUES(p_bucket_key) ON CONFLICT DO NOTHING;
 SELECT * INTO r FROM brandsub_login_security.limits WHERE bucket_key=p_bucket_key FOR UPDATE;
 t := clock_timestamp();
 IF r.locked_until > t THEN
  RETURN jsonb_build_object('allowed',false,'reason','locked','retry_after_seconds',greatest(1,ceil(extract(epoch FROM r.locked_until-t))::integer));
 END IF;
 IF r.locked_until IS NOT NULL THEN
  UPDATE brandsub_login_security.limits SET failures=0,locked_until=NULL,lease_id=NULL,lease_until=NULL WHERE bucket_key=p_bucket_key;
  r.failures:=0;r.lease_id:=NULL;r.lease_until:=NULL;
 END IF;
 IF r.lease_id IS NOT NULL AND r.lease_until > t THEN
  RETURN jsonb_build_object('allowed',false,'reason','busy','retry_after_seconds',2);
 END IF;
 lease:=pg_catalog.gen_random_uuid();
 UPDATE brandsub_login_security.limits SET lease_id=lease,lease_until=t+interval '90 seconds',updated_at=t WHERE bucket_key=p_bucket_key;
 RETURN jsonb_build_object('allowed',true,'lease_id',lease);
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_login_finish_v2(p_bucket_key text, p_lease_id uuid, p_outcome text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE r brandsub_login_security.limits%ROWTYPE; t timestamptz; next_failures integer; until_time timestamptz;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN
  RAISE EXCEPTION 'Backend access required' USING ERRCODE='42501';
 END IF;
 IF p_bucket_key IS NULL OR p_bucket_key !~ '^[0-9a-f]{64}$' OR p_lease_id IS NULL OR p_outcome IS NULL OR p_outcome NOT IN ('success','invalid_credentials','neutral') THEN
  RAISE EXCEPTION 'Invalid login result';
 END IF;
 SELECT * INTO r FROM brandsub_login_security.limits WHERE bucket_key=p_bucket_key FOR UPDATE;
 t:=clock_timestamp();
 IF NOT FOUND OR r.lease_id IS DISTINCT FROM p_lease_id OR r.lease_until IS NULL OR r.lease_until <= t THEN
  RETURN jsonb_build_object('accepted',false);
 END IF;
 next_failures:=CASE WHEN p_outcome='success' THEN 0 WHEN p_outcome='invalid_credentials' THEN least(5,r.failures+1) ELSE r.failures END;
 until_time:=CASE WHEN next_failures>=5 THEN t+interval '10 minutes' ELSE NULL END;
 UPDATE brandsub_login_security.limits SET failures=next_failures,locked_until=until_time,lease_id=NULL,lease_until=NULL,updated_at=t WHERE bucket_key=p_bucket_key;
 RETURN jsonb_build_object('accepted',true,'locked',until_time IS NOT NULL,'retry_after_seconds',CASE WHEN until_time IS NOT NULL THEN 600 ELSE 0 END);
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_login_gate(p_bucket_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_limit public.brandsub_customer_login_limits%ROWTYPE;
  v_now timestamptz;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_bucket_key IS NULL
     OR p_bucket_key !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'Invalid login request';
  END IF;

  INSERT INTO public.brandsub_customer_login_limits (
    bucket_key
  )
  VALUES (p_bucket_key)
  ON CONFLICT (bucket_key) DO NOTHING;

  SELECT *
  INTO v_limit
  FROM public.brandsub_customer_login_limits
  WHERE bucket_key = p_bucket_key
  FOR UPDATE;

  v_now := clock_timestamp();

  IF v_limit.window_started_at
     <= v_now - interval '15 minutes' THEN
    v_limit.window_started_at := v_now;
    v_limit.attempts := 0;
  END IF;

  IF v_limit.attempts >= 10 THEN
    RETURN false;
  END IF;

  UPDATE public.brandsub_customer_login_limits
  SET
    window_started_at = v_limit.window_started_at,
    attempts = v_limit.attempts + 1
  WHERE bucket_key = p_bucket_key;

  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_login_identity(p_identifier text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_identifier text;
  v_phone text;
  v_bound_account uuid;
  v_users uuid[];
  v_user_id uuid;
  v_email text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  v_identifier := btrim(p_identifier);

  IF v_identifier IS NULL
     OR char_length(v_identifier) NOT BETWEEN 1 AND 254
     OR v_identifier ~ '[[:cntrl:]]' THEN
    RETURN NULL;
  END IF;

  IF position('@' IN v_identifier) > 0 THEN
    -- Email login.
    SELECT array_agg(DISTINCT u.id)
    INTO v_users
    FROM auth.users u
    JOIN public.brandsub_customer_accounts a
      ON a.user_id = u.id
    WHERE lower(u.email) = lower(v_identifier)
      AND a.account_status = 'active';

  ELSE
    v_phone := regexp_replace(
      v_identifier,
      '[^0-9]', '', 'g'
    );

    IF v_phone ~ '^234[789][0-9]{9}$' THEN
      v_phone := '0' || substr(v_phone, 4);
    END IF;

    IF v_identifier ~ '^[+0-9 ()-]+$'
       AND v_phone ~ '^0[789][0-9]{9}$' THEN

      -- Respect an explicit phone-login assignment.
      SELECT customer_account_id
      INTO v_bound_account
      FROM public.brandsub_customer_phone_logins
      WHERE phone_number = v_phone;

      IF FOUND THEN
        SELECT array_agg(DISTINCT a.user_id)
        INTO v_users
        FROM public.brandsub_customer_accounts a
        WHERE a.id = v_bound_account
          AND a.account_status = 'active'
          AND (
            CASE
              WHEN regexp_replace(
                coalesce(a.phone_number, ''),
                '[^0-9]', '', 'g'
              ) ~ '^234[789][0-9]{9}$'
              THEN '0' || substr(
                regexp_replace(
                  a.phone_number,
                  '[^0-9]', '', 'g'
                ),
                4
              )
              ELSE regexp_replace(
                coalesce(a.phone_number, ''),
                '[^0-9]', '', 'g'
              )
            END
          ) = v_phone;

      ELSE
        -- Without an assignment, accept only an unambiguous phone.
        SELECT array_agg(DISTINCT a.user_id)
        INTO v_users
        FROM public.brandsub_customer_accounts a
        WHERE a.account_status = 'active'
          AND (
            CASE
              WHEN regexp_replace(
                coalesce(a.phone_number, ''),
                '[^0-9]', '', 'g'
              ) ~ '^234[789][0-9]{9}$'
              THEN '0' || substr(
                regexp_replace(
                  a.phone_number,
                  '[^0-9]', '', 'g'
                ),
                4
              )
              ELSE regexp_replace(
                coalesce(a.phone_number, ''),
                '[^0-9]', '', 'g'
              )
            END
          ) = v_phone;
      END IF;

    ELSE
      -- Username login.
      SELECT array_agg(DISTINCT a.user_id)
      INTO v_users
      FROM public.brandsub_customer_accounts a
      WHERE lower(btrim(a.username)) = lower(v_identifier)
        AND a.account_status = 'active';
    END IF;
  END IF;

  IF coalesce(cardinality(v_users), 0) <> 1 THEN
    RETURN NULL;
  END IF;

  v_user_id := v_users[1];

  SELECT u.email
  INTO v_email
  FROM auth.users u
  WHERE u.id = v_user_id;

  IF v_email IS NULL OR btrim(v_email) = '' THEN
    RETURN NULL;
  END IF;

  -- Backend-only result; never expose resolved emails to the client.
  RETURN jsonb_build_object(
    'user_id', v_user_id,
    'email', v_email
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_login_provider()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_businesses uuid[];
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated'
     OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Please sign in again'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Please verify your email first'
      USING ERRCODE = '42501';
  END IF;

  SELECT array_agg(DISTINCT a.business_id)
  INTO v_businesses
  FROM public.brandsub_customer_accounts a
  WHERE a.user_id = auth.uid()
    AND a.account_status = 'active';

  IF coalesce(cardinality(v_businesses), 0) = 0 THEN
    RETURN jsonb_build_object(
      'success', false,
      'message', 'No active customer account was found.'
    );
  END IF;

  IF cardinality(v_businesses) <> 1 THEN
    RETURN jsonb_build_object(
      'success', false,
      'message',
      'Your account has multiple provider memberships. Please contact support.'
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'business_id', v_businesses[1]
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_pin_save(p_business_id uuid, p_new_pin text, p_current_pin text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_account_id uuid;
  v_pin public.brandsub_customer_transaction_pins%ROWTYPE;
  v_attempts integer;
  v_locked_until timestamptz;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated'
     OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Please verify your email first.'
      USING ERRCODE = '42501';
  END IF;

  IF p_new_pin IS NULL
     OR p_new_pin !~ '^[0-9]{4}$' THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'invalid_new_pin',
      'message', 'Enter a PIN containing exactly four digits.'
    );
  END IF;

  -- Serializes PIN creation and changes for this customer.
  SELECT a.id INTO v_account_id
  FROM public.brandsub_customer_accounts a
  WHERE a.business_id = p_business_id
    AND a.user_id = auth.uid()
    AND a.account_status = 'active'
  FOR UPDATE;

  IF v_account_id IS NULL THEN
    RAISE EXCEPTION 'Customer account unavailable.'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.* INTO v_pin
  FROM public.brandsub_customer_transaction_pins p
  WHERE p.customer_account_id = v_account_id
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.brandsub_customer_transaction_pins (
      customer_account_id,
      pin_hash
    )
    VALUES (
      v_account_id,
      extensions.crypt(
        p_new_pin,
        extensions.gen_salt('bf', 12)
      )
    );

    RETURN jsonb_build_object(
      'success', true,
      'business_id', p_business_id,
      'has_pin', true,
      'message', 'Transaction PIN created.'
    );
  END IF;

  IF v_pin.locked_until > now() THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'pin_locked',
      'message', 'Too many incorrect attempts. Please try again later.',
      'locked_until', v_pin.locked_until
    );
  END IF;

  IF p_current_pin IS NULL
     OR p_current_pin !~ '^[0-9]{4}$' THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'current_pin_required',
      'message', 'Enter your current four-digit PIN.'
    );
  END IF;

  IF extensions.crypt(p_current_pin, v_pin.pin_hash)
     IS DISTINCT FROM v_pin.pin_hash THEN

    v_attempts :=
      CASE
        WHEN v_pin.locked_until IS NOT NULL
          AND v_pin.locked_until <= now()
        THEN 0
        ELSE v_pin.failed_attempts
      END + 1;

    v_locked_until :=
      CASE WHEN v_attempts >= 5
        THEN now() + interval '15 minutes'
        ELSE NULL
      END;

    UPDATE public.brandsub_customer_transaction_pins
    SET failed_attempts = v_attempts,
        locked_until = v_locked_until,
        updated_at = now()
    WHERE customer_account_id = v_account_id;

    -- Return rather than raise, so the attempt remains recorded.
    RETURN jsonb_build_object(
      'success', false,
      'code',
        CASE WHEN v_attempts >= 5
          THEN 'pin_locked'
          ELSE 'incorrect_pin'
        END,
      'message',
        CASE WHEN v_attempts >= 5
          THEN 'Too many incorrect attempts. Try again in 15 minutes.'
          ELSE 'Your current PIN is incorrect.'
        END,
      'attempts_remaining', greatest(0, 5 - v_attempts),
      'locked_until', v_locked_until
    );
  END IF;

  UPDATE public.brandsub_customer_transaction_pins
  SET pin_hash = extensions.crypt(
        p_new_pin,
        extensions.gen_salt('bf', 12)
      ),
      failed_attempts = 0,
      locked_until = NULL,
      updated_at = now()
  WHERE customer_account_id = v_account_id;

  RETURN jsonb_build_object(
    'success', true,
    'business_id', p_business_id,
    'has_pin', true,
    'message', 'Transaction PIN changed.'
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_pin_status(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_account_id uuid;
  v_pin public.brandsub_customer_transaction_pins%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated'
     OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Please sign in again.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Please verify your email first.'
      USING ERRCODE = '42501';
  END IF;

  SELECT a.id INTO v_account_id
  FROM public.brandsub_customer_accounts a
  WHERE a.business_id = p_business_id
    AND a.user_id = auth.uid()
    AND a.account_status = 'active';

  IF v_account_id IS NULL THEN
    RAISE EXCEPTION 'Customer account unavailable.'
      USING ERRCODE = '42501';
  END IF;

  SELECT p.* INTO v_pin
  FROM public.brandsub_customer_transaction_pins p
  WHERE p.customer_account_id = v_account_id;

  RETURN jsonb_build_object(
    'success', true,
    'business_id', p_business_id,
    'has_pin', v_pin.customer_account_id IS NOT NULL,
    'locked', COALESCE(v_pin.locked_until > now(), false),
    'locked_until',
      CASE WHEN v_pin.locked_until > now()
        THEN v_pin.locked_until
        ELSE NULL
      END
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_profile(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_account public.brandsub_customer_accounts%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated'
     OR v_user IS NULL
  THEN
    RAISE EXCEPTION 'Please sign in again'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users
    WHERE id = v_user
      AND email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Please verify your email'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_account
  FROM public.brandsub_customer_accounts
  WHERE business_id = p_business_id
    AND user_id = v_user
    AND account_status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer account unavailable'
      USING ERRCODE = '42501';
  END IF;

  RETURN jsonb_build_object(
    'business_id', v_account.business_id,
    'display_name', v_account.display_name,
    'phone_number', v_account.phone_number,
    'username', v_account.username,
    'updated_at', v_account.updated_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_profile_update(p_business_id uuid, p_display_name text, p_phone_number text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_name text;
  v_phone text;
  v_account public.brandsub_customer_accounts%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated'
     OR v_user IS NULL
  THEN
    RAISE EXCEPTION 'Please sign in again'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users
    WHERE id = v_user
      AND email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Please verify your email'
      USING ERRCODE = '42501';
  END IF;

  IF p_business_id IS NULL
     OR p_display_name IS NULL
     OR char_length(p_display_name) > 200
     OR p_phone_number IS NULL
     OR char_length(p_phone_number) > 40
  THEN
    RAISE EXCEPTION 'Enter your name and phone number'
      USING ERRCODE = '22023';
  END IF;

  v_name := btrim(
    regexp_replace(p_display_name, '[[:space:]]+', ' ', 'g')
  );

  IF char_length(v_name) NOT BETWEEN 2 AND 100
     OR v_name ~ '[[:cntrl:]]'
  THEN
    RAISE EXCEPTION 'Name must contain between 2 and 100 characters'
      USING ERRCODE = '22023';
  END IF;

  -- Accept local numbers, +234 numbers and 234 numbers.
  v_phone := regexp_replace(
    btrim(p_phone_number),
    '[[:space:]()-]',
    '',
    'g'
  );

  IF v_phone ~ '^[+]234[789][0-9]{9}$' THEN
    v_phone := '0' || substr(v_phone, 5);
  ELSIF v_phone ~ '^234[789][0-9]{9}$' THEN
    v_phone := '0' || substr(v_phone, 4);
  END IF;

  IF v_phone !~ '^0[789][0-9]{9}$' THEN
    RAISE EXCEPTION 'Enter a valid Nigerian mobile number'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_account
  FROM public.brandsub_customer_accounts
  WHERE business_id = p_business_id
    AND user_id = v_user
    AND account_status = 'active'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer account unavailable'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.brandsub_customer_accounts
  SET display_name = v_name,
      phone_number = v_phone,
      updated_at = now()
  WHERE id = v_account.id
  RETURNING * INTO v_account;

  RETURN jsonb_build_object(
    'success', true,
    'business_id', v_account.business_id,
    'display_name', v_account.display_name,
    'phone_number', v_account.phone_number,
    'username', v_account.username,
    'updated_at', v_account.updated_at
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_provider_contacts(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_contacts jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.brandsub_customer_accounts c
    where c.business_id = p_business_id
      and c.user_id = auth.uid()
      and c.account_status = 'active'
  ) then
    raise exception 'Customer account access denied'
      using errcode = '42501';
  end if;

  select jsonb_build_object(
    'business_id', c.business_id,
    'whatsapp_number', c.whatsapp_number,
    'phone_number', c.phone_number,
    'support_email', c.support_email
  )
  into v_contacts
  from public.brandsub_business_contacts c
  where c.business_id = p_business_id;

  return coalesce(
    v_contacts,
    jsonb_build_object(
      'business_id', p_business_id,
      'whatsapp_number', null,
      'phone_number', null,
      'support_email', null
    )
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_purchase_history(p_business_id uuid, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_customer uuid;
  v_result jsonb;
BEGIN
  SELECT c.id
  INTO v_customer
  FROM public.brandsub_customer_accounts c
  JOIN auth.users u
    ON u.id = c.user_id
   AND u.email_confirmed_at IS NOT NULL
  WHERE c.business_id = p_business_id
    AND c.user_id = auth.uid()
    AND c.account_status = 'active';

  IF v_customer IS NULL THEN
    RAISE EXCEPTION 'Active verified customer required'
      USING ERRCODE = '42501';
  END IF;

  IF p_offset IS NULL
     OR p_offset < 0
     OR p_offset > 1000000 THEN
    RAISE EXCEPTION 'Invalid page'
      USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]')
  INTO v_result
  FROM (
    SELECT
      service,
      id,
      client_request_id,
      phone_number,
      description,
      amount_kobo::text AS amount_kobo,
      status,
      created_at
    FROM public.brandsub_management_orders
    WHERE business_id = p_business_id
      AND customer_account_id = v_customer
    ORDER BY created_at DESC, id
    LIMIT 50 OFFSET p_offset
  ) x;

  RETURN jsonb_build_object('orders', v_result);
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_username_available(p_username text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_username text;
begin
  v_username := lower(btrim(p_username));

  if v_username is null
     or v_username !~ '^[a-z0-9_]{3,24}$' then
    return false;
  end if;

  return not exists (
    select 1
    from public.brandsub_customer_accounts a
    where lower(btrim(a.username)) = v_username
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_wallet_history(p_business_id uuid, p_offset integer DEFAULT 0, p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user uuid := auth.uid();
  v_customer uuid;
  v_items jsonb;
  v_more boolean;
BEGIN
  IF auth.role() IS DISTINCT FROM 'authenticated'
     OR v_user IS NULL
  THEN
    RAISE EXCEPTION 'Please sign in again'
      USING ERRCODE = '42501';
  END IF;

  IF p_business_id IS NULL
     OR p_offset IS NULL
     OR p_limit IS NULL
     OR p_offset < 0
     OR p_offset > 100000
     OR p_limit < 1
     OR p_limit > 100
  THEN
    RAISE EXCEPTION 'Invalid history request'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users
    WHERE id = v_user
      AND email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Verified customer required'
      USING ERRCODE = '42501';
  END IF;

  SELECT id
  INTO v_customer
  FROM public.brandsub_customer_accounts
  WHERE user_id = v_user
    AND business_id = p_business_id
    AND account_status = 'active';

  IF v_customer IS NULL THEN
    RAISE EXCEPTION 'Customer account unavailable'
      USING ERRCODE = '42501';
  END IF;

  WITH page AS (
    SELECT
      l.id,
      l.operation,
      l.wallet_delta_kobo,
      l.created_at,
      l.source,
      coalesce(
        e.transaction_reference,
        l.external_reference
      ) AS reference,
      e.funding_gross_kobo,
      e.funding_fee_kobo
    FROM public.brandsub_wallet_ledger AS l
    JOIN public.brandsub_customer_wallets AS w
      ON w.id = l.wallet_id
    LEFT JOIN public.brandsub_billstack_payment_events AS e
      ON e.ledger_entry_id = l.id
      AND e.business_id = p_business_id
    WHERE w.customer_account_id = v_customer
      AND w.currency = 'NGN'
    ORDER BY l.created_at DESC, l.id DESC
    OFFSET p_offset
    LIMIT (p_limit + 1)
  ),
  numbered AS (
    SELECT
      *,
      row_number() OVER (
        ORDER BY created_at DESC, id DESC
      ) AS n
    FROM page
  )
  SELECT
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', id,
          'operation', operation,
          'amount_kobo', wallet_delta_kobo::text,
          'created_at', created_at,
          'source', source,
          'reference', reference,
          'gross_kobo', funding_gross_kobo::text,
          'fee_kobo', funding_fee_kobo::text
        )
        ORDER BY created_at DESC, id DESC
      ) FILTER (WHERE n <= p_limit),
      '[]'::jsonb
    ),
    count(*) > p_limit
  INTO v_items, v_more
  FROM numbered;

  RETURN jsonb_build_object(
    'business_id', p_business_id,
    'items', v_items,
    'has_more', v_more
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_wallet_overview(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_account_id uuid;
  v_wallet public.brandsub_customer_wallets%ROWTYPE;
  v_balance numeric;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  SELECT c.id
  INTO v_account_id
  FROM public.brandsub_customer_accounts c
  JOIN auth.users u ON u.id = c.user_id
  WHERE c.business_id = p_business_id
    AND c.user_id = v_user_id
    AND c.account_status = 'active'
    AND u.email_confirmed_at IS NOT NULL;

  IF v_account_id IS NULL THEN
    RAISE EXCEPTION 'Active customer account required'
      USING ERRCODE = '42501';
  END IF;

  SELECT w.*
  INTO v_wallet
  FROM public.brandsub_customer_wallets w
  WHERE w.customer_account_id = v_account_id
    AND w.currency = 'NGN';

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'business_id', p_business_id,
      'wallet_id', NULL,
      'currency', 'NGN',
      'status', 'not_created',
      'balance_kobo', NULL,
      'funding_enabled', false,
      'spending_enabled', false
    );
  END IF;

  SELECT COALESCE(sum(l.wallet_delta_kobo), 0)
  INTO v_balance
  FROM public.brandsub_wallet_ledger l
  WHERE l.wallet_id = v_wallet.id;

  RETURN jsonb_build_object(
    'business_id', p_business_id,
    'wallet_id', v_wallet.id,
    'currency', v_wallet.currency,
    'status', v_wallet.status,
    -- String preserves integer precision in JavaScript.
    'balance_kobo', v_balance::text,
    'funding_enabled', false,
    'spending_enabled', false
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_customer_wallet_setup(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_account_id uuid;
  v_wallet public.brandsub_customer_wallets%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = v_user_id
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Verify your email first'
      USING ERRCODE = '42501';
  END IF;

  -- Keep membership status stable during wallet setup.
  SELECT c.id
  INTO v_account_id
  FROM public.brandsub_customer_accounts c
  WHERE c.business_id = p_business_id
    AND c.user_id = v_user_id
    AND c.account_status = 'active'
  FOR SHARE;

  IF v_account_id IS NULL THEN
    RAISE EXCEPTION 'Active customer account required'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.brandsub_public_storefronts s
        WHERE s.business_id = b.id
          AND s.is_published = true
      )
      AND EXISTS (
        SELECT 1
        FROM public.business_subscriptions s
        WHERE s.business_id = b.id
          AND s.status = 'active'
          AND s.starts_at <= now()
          AND s.expires_at > now()
      )
  ) THEN
    RAISE EXCEPTION 'Provider is unavailable'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.brandsub_customer_wallets (
    customer_account_id,
    currency
  )
  VALUES (
    v_account_id,
    'NGN'
  )
  ON CONFLICT (customer_account_id, currency)
  DO NOTHING;

  SELECT w.*
  INTO STRICT v_wallet
  FROM public.brandsub_customer_wallets w
  WHERE w.customer_account_id = v_account_id
    AND w.currency = 'NGN';

  RETURN jsonb_build_object(
    'wallet_id', v_wallet.id,
    'business_id', p_business_id,
    'customer_account_id', v_account_id,
    'currency', v_wallet.currency,
    'status', v_wallet.status,
    'balance_available', false,
    'funding_enabled', false,
    'spending_enabled', false
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_data_purchase_begin(p_user_id uuid, p_business_id uuid, p_plan_id uuid, p_phone_number text, p_pin text, p_client_request_id uuid, p_expected_amount_kobo bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_customer uuid;
  v_wallet public.brandsub_customer_wallets%ROWTYPE;
  v_pin public.brandsub_customer_transaction_pins%ROWTYPE;
  v_plan public.brandsub_data_plans%ROWTYPE;
  v_existing public.brandsub_data_purchases%ROWTYPE;
  v_credential_id uuid;
  v_route text;
  v_enabled boolean;
  v_amount bigint;
  v_cost bigint;
  v_balance numeric;
  v_attempts integer;
  v_now timestamptz;
  v_purchase_id uuid := gen_random_uuid();
  v_debit_id uuid := gen_random_uuid();
  v_reference text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL
     OR p_business_id IS NULL
     OR p_plan_id IS NULL
     OR p_client_request_id IS NULL
     OR p_expected_amount_kobo IS NULL
     OR p_expected_amount_kobo <= 0
     OR p_phone_number IS NULL
     OR p_phone_number !~ '^0[789][0-9]{9}$'
     OR p_pin IS NULL
     OR p_pin !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'Invalid purchase request'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = p_user_id
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Verified customer required'
      USING ERRCODE = '42501';
  END IF;

  SELECT a.id
  INTO v_customer
  FROM public.brandsub_customer_accounts a
  WHERE a.user_id = p_user_id
    AND a.business_id = p_business_id
    AND a.account_status = 'active'
  FOR UPDATE;

  IF v_customer IS NULL THEN
    RAISE EXCEPTION 'Customer account unavailable'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.brandsub_data_purchases
  WHERE customer_account_id = v_customer
    AND client_request_id = p_client_request_id;

  IF FOUND THEN
    IF v_existing.business_id <> p_business_id
       OR v_existing.plan_id <> p_plan_id
       OR v_existing.phone_number <> p_phone_number
       OR v_existing.amount_kobo <> p_expected_amount_kobo THEN
      RETURN jsonb_build_object(
        'success', false,
        'code', 'request_conflict',
        'message', 'This request ID belongs to a different purchase.'
      );
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'already_exists', true,
      'purchase_id', v_existing.id,
      'status', v_existing.status,
      'amount_kobo', v_existing.amount_kobo::text
    );
  END IF;

  SELECT s.data_enabled
  INTO v_enabled
  FROM public.brandsub_purchase_settings s
  WHERE s.business_id = p_business_id
  FOR SHARE;

  IF v_enabled IS DISTINCT FROM true THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'purchases_disabled',
      'message', 'Data purchases are not enabled yet.'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.brandsub_public_storefronts s
        WHERE s.business_id = b.id
          AND s.is_published = true
      )
      AND EXISTS (
        SELECT 1
        FROM public.business_subscriptions s
        WHERE s.business_id = b.id
          AND s.status = 'active'
          AND s.starts_at <= now()
          AND s.expires_at > now()
      )
  ) THEN
    RAISE EXCEPTION 'Provider is unavailable'
      USING ERRCODE = '42501';
  END IF;

  SELECT s.is_enabled
  INTO v_enabled
  FROM public.brandsub_business_services s
  WHERE s.business_id = p_business_id
    AND s.service_code = 'data'
  FOR SHARE;

  IF v_enabled IS DISTINCT FROM true THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'service_disabled',
      'message', 'Your provider has disabled Buy Data.'
    );
  END IF;

  SELECT *
  INTO v_plan
  FROM public.brandsub_data_plans
  WHERE id = p_plan_id
    AND business_id = p_business_id
    AND is_enabled = true
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data plan unavailable';
  END IF;

  IF v_plan.provider_code IS NULL
     OR v_plan.provider_code <> 'mkkdata' THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'supplier_unavailable',
      'message', 'This data supplier is not available. Contact your provider.'
    );
  END IF;

  IF v_plan.network_code NOT IN (
       'mtn', 'airtel', 'glo', '9mobile'
     )
     OR v_plan.network_code IS NULL
     OR v_plan.provider_plan_id IS NULL
     OR (
       v_plan.provider_code = 'mkkdata'
       AND v_plan.provider_plan_id !~ '^[1-9][0-9]{0,14}$'
     )
     OR (
       v_plan.provider_code = 'smeplug'
       AND v_plan.provider_plan_id
         !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$'
     ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'plan_unavailable',
      'message', 'The supplier plan details require correction. Contact your provider.'
    );
  END IF;

  SELECT r.provider_code
  INTO STRICT v_route
  FROM public.brandsub_business_provider_routes r
  WHERE r.business_id = p_business_id
    AND r.service_code = 'data'
  FOR SHARE;

  IF v_route <> v_plan.provider_code THEN
    RAISE EXCEPTION 'Data plan does not match the configured supplier';
  END IF;

  SELECT c.id
  INTO STRICT v_credential_id
  FROM public.brandsub_provider_credentials c
  WHERE c.business_id = p_business_id
    AND c.provider_code = v_plan.provider_code
    AND c.connection_status = 'connected'
    AND c.key_version = 1
    AND length(c.encrypted_token) > 0
    AND length(c.encryption_iv) > 0
  FOR SHARE;

  IF v_plan.provider_verified_at IS NULL
     AND (
       v_plan.catalog_source IS DISTINCT FROM 'manual'
       OR v_plan.manual_confirmed_at IS NULL
     ) THEN
    RAISE EXCEPTION 'Confirm this data plan before enabling purchases';
  END IF;

  v_plan.selling_price :=
    public.brandsub_effective_data_price(
      p_business_id,
      v_customer,
      v_plan.id,
      v_plan.selling_price
    );

  IF v_plan.selling_price IS NULL
     OR v_plan.provider_price IS NULL
     OR v_plan.selling_price::text IN (
       'NaN', 'Infinity', '-Infinity'
     )
     OR v_plan.provider_price::text IN (
       'NaN', 'Infinity', '-Infinity'
     )
     OR v_plan.selling_price <= 0
     OR v_plan.provider_price <= 0
     OR v_plan.selling_price < v_plan.provider_price
     OR v_plan.selling_price > 90000000000000
     OR v_plan.provider_price > 90000000000000
     OR v_plan.selling_price * 100
        <> trunc(v_plan.selling_price * 100)
     OR v_plan.provider_price * 100
        <> trunc(v_plan.provider_price * 100) THEN
    RAISE EXCEPTION 'Invalid plan pricing';
  END IF;

  v_amount := (v_plan.selling_price * 100)::bigint;
  v_cost := (v_plan.provider_price * 100)::bigint;

  IF p_expected_amount_kobo <> v_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'price_changed',
      'message', 'The price changed. Refresh the plan before purchasing.',
      'amount_kobo', v_amount::text
    );
  END IF;

  SELECT *
  INTO v_pin
  FROM public.brandsub_customer_transaction_pins
  WHERE customer_account_id = v_customer
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'pin_required',
      'message', 'Create your transaction PIN first.'
    );
  END IF;

  v_now := clock_timestamp();

  IF v_pin.locked_until > v_now THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'pin_locked',
      'message', 'Too many incorrect PIN attempts. Try again later.',
      'locked_until', v_pin.locked_until
    );
  END IF;

  IF extensions.crypt(p_pin, v_pin.pin_hash)
     IS DISTINCT FROM v_pin.pin_hash THEN

    v_attempts := CASE
      WHEN v_pin.locked_until IS NOT NULL
        AND v_pin.locked_until <= v_now
      THEN 0
      ELSE v_pin.failed_attempts
    END + 1;

    UPDATE public.brandsub_customer_transaction_pins
    SET failed_attempts = v_attempts,
        locked_until = CASE
          WHEN v_attempts >= 5
          THEN v_now + interval '15 minutes'
          ELSE NULL
        END,
        updated_at = v_now
    WHERE customer_account_id = v_customer;

    RETURN jsonb_build_object(
      'success', false,
      'code', CASE
        WHEN v_attempts >= 5 THEN 'pin_locked'
        ELSE 'incorrect_pin'
      END,
      'message', 'Incorrect transaction PIN.',
      'attempts_remaining', greatest(0, 5 - v_attempts)
    );
  END IF;

  SELECT *
  INTO v_wallet
  FROM public.brandsub_customer_wallets
  WHERE customer_account_id = v_customer
    AND currency = 'NGN'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet unavailable';
  END IF;

  IF v_wallet.status <> 'active' THEN
    RAISE EXCEPTION 'Wallet is not available for purchases';
  END IF;

  SELECT coalesce(sum(wallet_delta_kobo), 0)
  INTO v_balance
  FROM public.brandsub_wallet_ledger
  WHERE wallet_id = v_wallet.id;

  IF v_balance < v_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'insufficient_balance',
      'message', 'Insufficient wallet balance.'
    );
  END IF;

  v_reference :=
    'bsdata_' || replace(v_purchase_id::text, '-', '');

  INSERT INTO public.brandsub_data_purchases (
    id,
    business_id,
    customer_account_id,
    wallet_id,
    plan_id,
    credential_id,
    client_request_id,
    provider_code,
    provider_plan_id,
    network_code,
    plan_name,
    phone_number,
    amount_kobo,
    provider_cost_kobo,
    provider_request_reference,
    status
  )
  VALUES (
    v_purchase_id,
    p_business_id,
    v_customer,
    v_wallet.id,
    v_plan.id,
    v_credential_id,
    p_client_request_id,
    v_plan.provider_code,
    v_plan.provider_plan_id,
    v_plan.network_code,
    v_plan.plan_name,
    p_phone_number,
    v_amount,
    v_cost,
    v_reference,
    'created'
  );

  INSERT INTO public.brandsub_wallet_ledger (
    id,
    wallet_id,
    operation,
    wallet_delta_kobo,
    clearing_account,
    idempotency_key,
    source,
    external_reference
  )
  VALUES (
    v_debit_id,
    v_wallet.id,
    'purchase',
    -v_amount,
    'purchase_clearing',
    'data-purchase:' || v_purchase_id::text,
    'brandsub_data',
    v_purchase_id::text
  );

  UPDATE public.brandsub_data_purchases
  SET status = 'queued',
      debit_ledger_entry_id = v_debit_id,
      next_check_at = now(),
      updated_at = now()
  WHERE id = v_purchase_id;

  UPDATE public.brandsub_customer_transaction_pins
  SET failed_attempts = 0,
      locked_until = NULL,
      updated_at = now()
  WHERE customer_account_id = v_customer;

  RETURN jsonb_build_object(
    'success', true,
    'already_exists', false,
    'purchase_id', v_purchase_id,
    'status', 'queued',
    'amount_kobo', v_amount::text
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_data_purchase_begin_v2(p_user_id uuid, p_business_id uuid, p_plan_id uuid, p_phone_number text, p_pin text, p_client_request_id uuid, p_expected_amount_kobo bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_customer uuid;
  v_wallet public.brandsub_customer_wallets%ROWTYPE;
  v_pin public.brandsub_customer_transaction_pins%ROWTYPE;
  v_plan public.brandsub_data_plans%ROWTYPE;
  v_existing public.brandsub_data_purchases%ROWTYPE;
  v_credential_id uuid;
  v_route text;
  v_enabled boolean;
  v_amount bigint;
  v_cost bigint;
  v_balance numeric;
  v_attempts integer;
  v_now timestamptz;
  v_purchase_id uuid := gen_random_uuid();
  v_debit_id uuid := gen_random_uuid();
  v_reference text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_user_id IS NULL
     OR p_business_id IS NULL
     OR p_plan_id IS NULL
     OR p_client_request_id IS NULL
     OR p_expected_amount_kobo IS NULL
     OR p_expected_amount_kobo <= 0
     OR p_phone_number IS NULL
     OR p_phone_number !~ '^0[789][0-9]{9}$'
     OR p_pin IS NULL
     OR p_pin !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'Invalid purchase request'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM auth.users u
    WHERE u.id = p_user_id
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Verified customer required'
      USING ERRCODE = '42501';
  END IF;

  SELECT a.id
  INTO v_customer
  FROM public.brandsub_customer_accounts a
  WHERE a.user_id = p_user_id
    AND a.business_id = p_business_id
    AND a.account_status = 'active'
  FOR UPDATE;

  IF v_customer IS NULL THEN
    RAISE EXCEPTION 'Customer account unavailable'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_existing
  FROM public.brandsub_data_purchases
  WHERE customer_account_id = v_customer
    AND client_request_id = p_client_request_id;

  IF FOUND THEN
    IF v_existing.business_id <> p_business_id
       OR v_existing.plan_id <> p_plan_id
       OR v_existing.phone_number <> p_phone_number
       OR v_existing.amount_kobo <> p_expected_amount_kobo THEN
      RETURN jsonb_build_object(
        'success', false,
        'code', 'request_conflict',
        'message', 'This request ID belongs to a different purchase.'
      );
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'already_exists', true,
      'purchase_id', v_existing.id,
      'status', v_existing.status,
      'amount_kobo', v_existing.amount_kobo::text
    );
  END IF;

  SELECT s.data_enabled
  INTO v_enabled
  FROM public.brandsub_purchase_settings s
  WHERE s.business_id = p_business_id
  FOR SHARE;

  IF v_enabled IS DISTINCT FROM true THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'purchases_disabled',
      'message', 'Data purchases are not enabled yet.'
    );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.brandsub_public_storefronts s
        WHERE s.business_id = b.id
          AND s.is_published = true
      )
      AND EXISTS (
        SELECT 1
        FROM public.business_subscriptions s
        WHERE s.business_id = b.id
          AND s.status = 'active'
          AND s.starts_at <= now()
          AND s.expires_at > now()
      )
  ) THEN
    RAISE EXCEPTION 'Provider is unavailable'
      USING ERRCODE = '42501';
  END IF;

  SELECT s.is_enabled
  INTO v_enabled
  FROM public.brandsub_business_services s
  WHERE s.business_id = p_business_id
    AND s.service_code = 'data'
  FOR SHARE;

  IF v_enabled IS DISTINCT FROM true THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'service_disabled',
      'message', 'Your provider has disabled Buy Data.'
    );
  END IF;

  SELECT *
  INTO v_plan
  FROM public.brandsub_data_plans
  WHERE id = p_plan_id
    AND business_id = p_business_id
    AND is_enabled = true
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data plan unavailable';
  END IF;

  IF v_plan.provider_code IS NULL
     OR v_plan.provider_code NOT IN ('mkkdata', 'smeplug') THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'supplier_unavailable',
      'message', 'This data supplier is not available. Contact your provider.'
    );
  END IF;

  IF v_plan.network_code NOT IN (
       'mtn', 'airtel', 'glo', '9mobile'
     )
     OR v_plan.network_code IS NULL
     OR v_plan.provider_plan_id IS NULL
     OR (
       v_plan.provider_code = 'mkkdata'
       AND v_plan.provider_plan_id !~ '^[1-9][0-9]{0,14}$'
     )
     OR (
       v_plan.provider_code = 'smeplug'
       AND v_plan.provider_plan_id
         !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$'
     ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'plan_unavailable',
      'message', 'The supplier plan details require correction. Contact your provider.'
    );
  END IF;

  SELECT r.provider_code
  INTO STRICT v_route
  FROM public.brandsub_business_provider_routes r
  WHERE r.business_id = p_business_id
    AND r.service_code = 'data'
  FOR SHARE;

  IF v_route <> v_plan.provider_code THEN
    RAISE EXCEPTION 'Data plan does not match the configured supplier';
  END IF;

  SELECT c.id
  INTO STRICT v_credential_id
  FROM public.brandsub_provider_credentials c
  WHERE c.business_id = p_business_id
    AND c.provider_code = v_plan.provider_code
    AND c.connection_status = 'connected'
    AND c.key_version = 1
    AND length(c.encrypted_token) > 0
    AND length(c.encryption_iv) > 0
  FOR SHARE;

  IF v_plan.provider_verified_at IS NULL
     AND (
       v_plan.catalog_source IS DISTINCT FROM 'manual'
       OR v_plan.manual_confirmed_at IS NULL
     ) THEN
    RAISE EXCEPTION 'Confirm this data plan before enabling purchases';
  END IF;

  v_plan.selling_price :=
    public.brandsub_effective_data_price(
      p_business_id,
      v_customer,
      v_plan.id,
      v_plan.selling_price
    );

  IF v_plan.selling_price IS NULL
     OR v_plan.provider_price IS NULL
     OR v_plan.selling_price::text IN (
       'NaN', 'Infinity', '-Infinity'
     )
     OR v_plan.provider_price::text IN (
       'NaN', 'Infinity', '-Infinity'
     )
     OR v_plan.selling_price <= 0
     OR v_plan.provider_price <= 0
     OR v_plan.selling_price < v_plan.provider_price
     OR v_plan.selling_price > 90000000000000
     OR v_plan.provider_price > 90000000000000
     OR v_plan.selling_price * 100
        <> trunc(v_plan.selling_price * 100)
     OR v_plan.provider_price * 100
        <> trunc(v_plan.provider_price * 100) THEN
    RAISE EXCEPTION 'Invalid plan pricing';
  END IF;

  v_amount := (v_plan.selling_price * 100)::bigint;
  v_cost := (v_plan.provider_price * 100)::bigint;

  IF p_expected_amount_kobo <> v_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'price_changed',
      'message', 'The price changed. Refresh the plan before purchasing.',
      'amount_kobo', v_amount::text
    );
  END IF;

  SELECT *
  INTO v_pin
  FROM public.brandsub_customer_transaction_pins
  WHERE customer_account_id = v_customer
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'pin_required',
      'message', 'Create your transaction PIN first.'
    );
  END IF;

  v_now := clock_timestamp();

  IF v_pin.locked_until > v_now THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'pin_locked',
      'message', 'Too many incorrect PIN attempts. Try again later.',
      'locked_until', v_pin.locked_until
    );
  END IF;

  IF extensions.crypt(p_pin, v_pin.pin_hash)
     IS DISTINCT FROM v_pin.pin_hash THEN

    v_attempts := CASE
      WHEN v_pin.locked_until IS NOT NULL
        AND v_pin.locked_until <= v_now
      THEN 0
      ELSE v_pin.failed_attempts
    END + 1;

    UPDATE public.brandsub_customer_transaction_pins
    SET failed_attempts = v_attempts,
        locked_until = CASE
          WHEN v_attempts >= 5
          THEN v_now + interval '15 minutes'
          ELSE NULL
        END,
        updated_at = v_now
    WHERE customer_account_id = v_customer;

    RETURN jsonb_build_object(
      'success', false,
      'code', CASE
        WHEN v_attempts >= 5 THEN 'pin_locked'
        ELSE 'incorrect_pin'
      END,
      'message', 'Incorrect transaction PIN.',
      'attempts_remaining', greatest(0, 5 - v_attempts)
    );
  END IF;

  SELECT *
  INTO v_wallet
  FROM public.brandsub_customer_wallets
  WHERE customer_account_id = v_customer
    AND currency = 'NGN'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet unavailable';
  END IF;

  IF v_wallet.status <> 'active' THEN
    RAISE EXCEPTION 'Wallet is not available for purchases';
  END IF;

  SELECT coalesce(sum(wallet_delta_kobo), 0)
  INTO v_balance
  FROM public.brandsub_wallet_ledger
  WHERE wallet_id = v_wallet.id;

  IF v_balance < v_amount THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'insufficient_balance',
      'message', 'Insufficient wallet balance.'
    );
  END IF;

  v_reference :=
    'bsdata_' || replace(v_purchase_id::text, '-', '');

  INSERT INTO public.brandsub_data_purchases (
    id,
    business_id,
    customer_account_id,
    wallet_id,
    plan_id,
    credential_id,
    client_request_id,
    provider_code,
    provider_plan_id,
    network_code,
    plan_name,
    phone_number,
    amount_kobo,
    provider_cost_kobo,
    provider_request_reference,
    status
  )
  VALUES (
    v_purchase_id,
    p_business_id,
    v_customer,
    v_wallet.id,
    v_plan.id,
    v_credential_id,
    p_client_request_id,
    v_plan.provider_code,
    v_plan.provider_plan_id,
    v_plan.network_code,
    v_plan.plan_name,
    p_phone_number,
    v_amount,
    v_cost,
    v_reference,
    'created'
  );

  INSERT INTO public.brandsub_wallet_ledger (
    id,
    wallet_id,
    operation,
    wallet_delta_kobo,
    clearing_account,
    idempotency_key,
    source,
    external_reference
  )
  VALUES (
    v_debit_id,
    v_wallet.id,
    'purchase',
    -v_amount,
    'purchase_clearing',
    'data-purchase:' || v_purchase_id::text,
    'brandsub_data',
    v_purchase_id::text
  );

  UPDATE public.brandsub_data_purchases
  SET status = 'queued',
      debit_ledger_entry_id = v_debit_id,
      next_check_at = now(),
      updated_at = now()
  WHERE id = v_purchase_id;

  UPDATE public.brandsub_customer_transaction_pins
  SET failed_attempts = 0,
      locked_until = NULL,
      updated_at = now()
  WHERE customer_account_id = v_customer;

  RETURN jsonb_build_object(
    'success', true,
    'already_exists', false,
    'purchase_id', v_purchase_id,
    'status', 'queued',
    'amount_kobo', v_amount::text
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_data_purchase_claim(p_purchase_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_purchase public.brandsub_data_purchases%ROWTYPE;
  v_credential public.brandsub_provider_credentials%ROWTYPE;
  v_token uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_purchase_id IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'Invalid purchase request';
  END IF;

  SELECT p.*
  INTO v_purchase
  FROM public.brandsub_data_purchases p
  JOIN public.brandsub_customer_accounts a
    ON a.id = p.customer_account_id
   AND a.business_id = p.business_id
  WHERE p.id = p_purchase_id
    AND a.user_id = p_user_id
    AND a.account_status = 'active'
  FOR UPDATE OF p;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase unavailable'
      USING ERRCODE = '42501';
  END IF;

  -- Never automatically resend an already-started purchase.
  IF v_purchase.status <> 'queued' THEN
    RETURN jsonb_build_object(
      'success', true,
      'claimed', false,
      'purchase_id', v_purchase.id,
      'status', v_purchase.status
    );
  END IF;

  IF v_purchase.processing_attempts <> 0
     OR v_purchase.processing_token IS NOT NULL
     OR v_purchase.debit_ledger_entry_id IS NULL THEN
    RAISE EXCEPTION 'Purchase requires review';
  END IF;

  -- Confirm that the recorded debit belongs to this purchase.
  IF NOT EXISTS (
    SELECT 1
    FROM public.brandsub_wallet_ledger l
    JOIN public.brandsub_customer_wallets w
      ON w.id = l.wallet_id
    WHERE l.id = v_purchase.debit_ledger_entry_id
      AND l.wallet_id = v_purchase.wallet_id
      AND w.customer_account_id =
          v_purchase.customer_account_id
      AND w.currency = 'NGN'
      AND l.operation = 'purchase'
      AND l.wallet_delta_kobo = -v_purchase.amount_kobo
      AND l.clearing_account = 'purchase_clearing'
      AND l.source = 'brandsub_data'
      AND l.external_reference = v_purchase.id::text
      AND l.original_entry_id IS NULL
  ) THEN
    RAISE EXCEPTION 'Purchase debit does not match';
  END IF;

  SELECT c.*
  INTO v_credential
  FROM public.brandsub_provider_credentials c
  WHERE c.id = v_purchase.credential_id
    AND c.business_id = v_purchase.business_id
    AND c.provider_code = v_purchase.provider_code
    AND c.connection_status = 'connected'
  FOR SHARE;

  IF NOT FOUND
     OR v_credential.key_version <> 1
     OR v_purchase.provider_code IS NULL
     OR v_purchase.provider_code NOT IN ('mkkdata','smeplug') THEN
    RAISE EXCEPTION 'Supplier connection unavailable';
  END IF;

  v_token := gen_random_uuid();

  UPDATE public.brandsub_data_purchases
  SET status = 'processing',
      processing_token = v_token,
      processing_started_at = clock_timestamp(),
      processing_attempts = processing_attempts + 1,
      next_check_at = NULL,
      updated_at = now()
  WHERE id = v_purchase.id;

  -- Backend only: never return this context to the browser.
  RETURN jsonb_build_object(
    'success', true,
    'claimed', true,
    'purchase_id', v_purchase.id,
    'business_id', v_purchase.business_id,
    'processing_token', v_token,
    'provider_code', v_purchase.provider_code,
    'provider_plan_id', v_purchase.provider_plan_id,
    'network_code', v_purchase.network_code,
    'phone_number', v_purchase.phone_number,
    'provider_request_reference',
      v_purchase.provider_request_reference,
    'amount_kobo', v_purchase.amount_kobo::text,
    'provider_cost_kobo',
      v_purchase.provider_cost_kobo::text,
    'credential_id', v_credential.id,
    'encrypted_token', v_credential.encrypted_token,
    'encryption_iv', v_credential.encryption_iv,
    'key_version', v_credential.key_version
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_data_purchase_finish(p_purchase_id uuid, p_processing_token uuid, p_result text, p_result_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_purchase public.brandsub_data_purchases%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_purchase_id IS NULL
     OR p_processing_token IS NULL
     OR p_result IS NULL
     OR p_result NOT IN (
       'successful',
       'pending',
       'review'
     )
     OR p_result_code IS NULL
     OR p_result_code !~ '^[a-z0-9_]{1,80}$' THEN
    RAISE EXCEPTION 'Invalid purchase result'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO v_purchase
  FROM public.brandsub_data_purchases
  WHERE id = p_purchase_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase unavailable';
  END IF;

  IF v_purchase.processing_token
     IS DISTINCT FROM p_processing_token THEN
    RAISE EXCEPTION 'Invalid processing token'
      USING ERRCODE = '42501';
  END IF;

  -- A repeated finish request cannot change a recorded result.
  IF v_purchase.status <> 'processing' THEN
    RETURN jsonb_build_object(
      'success', true,
      'updated', false,
      'purchase_id', v_purchase.id,
      'status', v_purchase.status,
      'amount_kobo', v_purchase.amount_kobo::text
    );
  END IF;

  IF v_purchase.debit_ledger_entry_id IS NULL
     OR v_purchase.refund_ledger_entry_id IS NOT NULL THEN
    RAISE EXCEPTION 'Invalid purchase ledger state';
  END IF;

  UPDATE public.brandsub_data_purchases
  SET
    status = p_result,
    last_result_code = p_result_code,

    review_reason = CASE
      WHEN p_result = 'review'
      THEN p_result_code
      ELSE NULL
    END,

    completed_at = CASE
      WHEN p_result = 'successful'
      THEN clock_timestamp()
      ELSE NULL
    END,

    next_check_at = CASE
      WHEN p_result = 'pending'
      THEN clock_timestamp() + interval '1 minute'
      ELSE NULL
    END,

    updated_at = clock_timestamp()

  WHERE id = p_purchase_id;

  RETURN jsonb_build_object(
    'success', true,
    'updated', true,
    'purchase_id', p_purchase_id,
    'status', p_result,
    'amount_kobo', v_purchase.amount_kobo::text
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_data_purchase_preflight(p_user_id uuid, p_business_id uuid, p_plan_id uuid, p_client_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_customer uuid; v_context jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required' USING ERRCODE='42501';
  END IF;
  SELECT a.id INTO v_customer FROM public.brandsub_customer_accounts a
    JOIN auth.users u ON u.id=a.user_id AND u.email_confirmed_at IS NOT NULL
    WHERE a.user_id=p_user_id AND a.business_id=p_business_id AND a.account_status='active';
  IF v_customer IS NULL THEN
    RAISE EXCEPTION 'Active verified customer required' USING ERRCODE='42501';
  END IF;
  IF EXISTS(SELECT 1 FROM public.brandsub_data_purchases p
    WHERE p.customer_account_id=v_customer AND p.client_request_id=p_client_request_id) THEN
    RETURN jsonb_build_object('success',true,'existing',true);
  END IF;
  SELECT jsonb_build_object('success',true,'existing',false,
    'business_id',p.business_id,'provider_code',p.provider_code,'credential_id',k.id,
    'encrypted_token',k.encrypted_token,'encryption_iv',k.encryption_iv,'key_version',k.key_version)
    INTO v_context FROM public.brandsub_data_plans p
    JOIN public.brandsub_business_provider_routes r ON r.business_id=p.business_id
      AND r.service_code='data' AND r.provider_code=p.provider_code
    JOIN public.brandsub_provider_credentials k ON k.business_id=p.business_id
      AND k.provider_code=p.provider_code AND k.connection_status='connected' AND k.key_version=1
    WHERE p.id=p_plan_id AND p.business_id=p_business_id AND p.is_enabled=true
      AND p.provider_code IN ('mkkdata','smeplug');
  RETURN coalesce(v_context,jsonb_build_object('success',false,'existing',false));
END; $function$;

CREATE OR REPLACE FUNCTION public.brandsub_data_setup_snapshot(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT jsonb_build_object(
    'business_id',p_business_id,
    'data_enabled',coalesce((SELECT s.data_enabled FROM public.brandsub_purchase_settings s WHERE s.business_id=p_business_id),false),
    'provider_code',r.provider_code,
    'connection_ready',EXISTS(SELECT 1 FROM public.brandsub_provider_credentials k
      WHERE k.business_id=p_business_id AND k.provider_code=r.provider_code
        AND k.connection_status='connected' AND k.key_version=1
        AND length(k.encrypted_token)>0 AND length(k.encryption_iv)>0),
    'service_enabled',EXISTS(SELECT 1 FROM public.brandsub_business_services s
      WHERE s.business_id=p_business_id AND s.service_code='data' AND s.is_enabled=true),
    'published',EXISTS(SELECT 1 FROM public.brandsub_public_storefronts s
      WHERE s.business_id=p_business_id AND s.is_published=true),
    'eligible_plans',(SELECT count(*) FROM public.brandsub_data_plans p
      WHERE p.business_id=p_business_id AND p.provider_code=r.provider_code AND p.is_enabled=true
        AND p.network_code IN ('mtn','airtel','glo','9mobile')
        AND ((p.provider_code='mkkdata' AND p.provider_plan_id ~ '^[1-9][0-9]{0,14}$')
          OR (p.provider_code='smeplug' AND p.provider_plan_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$'))
        AND (p.provider_verified_at IS NOT NULL OR (p.catalog_source='manual' AND p.manual_confirmed_at IS NOT NULL))
        AND p.provider_price>0 AND p.selling_price>=p.provider_price
        AND p.selling_price<=90000000000000 AND p.provider_price<=90000000000000
        AND p.selling_price::text NOT IN ('NaN','Infinity','-Infinity')
        AND p.provider_price::text NOT IN ('NaN','Infinity','-Infinity')
        AND p.selling_price*100=trunc(p.selling_price*100) AND p.provider_price*100=trunc(p.provider_price*100)))
  FROM (SELECT (SELECT x.provider_code FROM public.brandsub_business_provider_routes x
    WHERE x.business_id=p_business_id AND x.service_code='data') AS provider_code) r;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_effective_data_price(p_business_id uuid, p_customer_id uuid, p_plan_id uuid, p_default numeric)
 RETURNS numeric
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT coalesce(
    (
      SELECT x.selling_price
      FROM public.brandsub_customer_tier_members m
      JOIN public.brandsub_tier_data_prices x
        ON x.business_id = m.business_id
       AND x.tier_id = m.tier_id
       AND x.plan_id = p_plan_id
      WHERE m.business_id = p_business_id
        AND m.customer_account_id = p_customer_id
    ),
    p_default
  );
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_enforce_funding_bank()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_allowed text[];
BEGIN
  INSERT INTO public.brandsub_business_funding_banks(business_id) VALUES(NEW.business_id)
    ON CONFLICT(business_id) DO NOTHING;
  SELECT f.allowed_banks INTO v_allowed
    FROM public.brandsub_business_funding_banks f WHERE f.business_id=NEW.business_id FOR SHARE;
  IF NOT coalesce(NEW.bank_code=ANY(v_allowed),false) THEN
    RAISE EXCEPTION 'This bank is not enabled by your provider' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END; $function$;

CREATE OR REPLACE FUNCTION public.brandsub_flutterwave_connect_begin(p_business_id uuid, p_owner_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     OR NOT public.brandsub_flutterwave_owner_eligible(
       p_business_id, p_owner_id
     )
  THEN
    RAISE EXCEPTION 'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.brandsub_flutterwave_connect_attempts AS a (
    business_id, last_attempt_at
  )
  VALUES (
    p_business_id, clock_timestamp()
  )
  ON CONFLICT (business_id)
  DO UPDATE SET last_attempt_at = EXCLUDED.last_attempt_at
  WHERE a.last_attempt_at <
    clock_timestamp() - interval '30 seconds';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Please wait 30 seconds before trying again'
      USING ERRCODE = 'P0001';
  END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_flutterwave_connect_save(p_business_id uuid, p_owner_id uuid, p_mode text, p_encrypted_secret text, p_iv text, p_digest text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     OR NOT public.brandsub_flutterwave_owner_eligible(
       p_business_id, p_owner_id
     )
  THEN
    RAISE EXCEPTION 'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_mode IS NULL
     OR p_mode NOT IN ('test', 'live')
     OR p_encrypted_secret IS NULL
     OR length(p_encrypted_secret) NOT BETWEEN 40 AND 2048
     OR p_iv IS NULL
     OR length(decode(p_iv, 'base64')) <> 12
     OR p_digest IS NULL
     OR p_digest !~ '^[a-f0-9]{64}$'
  THEN
    RAISE EXCEPTION 'Invalid encrypted credential';
  END IF;

  INSERT INTO public.brandsub_flutterwave_connections (
    business_id,
    mode,
    encrypted_secret,
    encryption_iv,
    key_version,
    key_digest
  )
  VALUES (
    p_business_id,
    p_mode,
    p_encrypted_secret,
    p_iv,
    1,
    p_digest
  )
  ON CONFLICT (business_id)
  DO UPDATE SET
    mode = EXCLUDED.mode,
    encrypted_secret = EXCLUDED.encrypted_secret,
    encryption_iv = EXCLUDED.encryption_iv,
    key_digest = EXCLUDED.key_digest,
    verified_at = now(),
    updated_at = now();
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_flutterwave_funding_credit(p_funding_id uuid, p_transaction_id bigint, p_tx_ref text, p_amount_kobo bigint, p_currency text, p_mode text, p_payment_status text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_funding public.brandsub_flutterwave_funding%ROWTYPE;
  v_wallet public.brandsub_customer_wallets%ROWTYPE;
  v_account public.brandsub_customer_accounts%ROWTYPE;
  v_entry public.brandsub_wallet_ledger%ROWTYPE;
  v_entry_id uuid;
BEGIN
  -- Only the trusted backend may call this function.
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  -- These values must come from server-side
  -- Flutterwave transaction verification.
  IF p_funding_id IS NULL
     OR p_transaction_id IS NULL
     OR p_transaction_id <= 0
     OR p_tx_ref IS NULL
     OR p_amount_kobo IS NULL
     OR p_amount_kobo <= 0
     OR p_currency IS DISTINCT FROM 'NGN'
     OR p_mode IS DISTINCT FROM 'live'
     OR p_payment_status IS DISTINCT FROM 'successful'
  THEN
    RAISE EXCEPTION 'Invalid verified payment';
  END IF;

  -- Serialize concurrent attempts for this funding.
  SELECT *
  INTO v_funding
  FROM public.brandsub_flutterwave_funding
  WHERE id = p_funding_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Funding record not found';
  END IF;

  IF v_funding.tx_ref IS DISTINCT FROM p_tx_ref
     OR v_funding.amount_kobo IS DISTINCT FROM p_amount_kobo
     OR v_funding.currency IS DISTINCT FROM p_currency
     OR v_funding.mode IS DISTINCT FROM p_mode
  THEN
    RAISE EXCEPTION 'Payment does not match funding record';
  END IF;

  IF v_funding.gateway_transaction_id IS NOT NULL
     AND v_funding.gateway_transaction_id
       IS DISTINCT FROM p_transaction_id
  THEN
    RAISE EXCEPTION 'Transaction ID does not match';
  END IF;

  -- A repeat callback must return the existing credit.
  IF v_funding.status = 'credited' THEN
    SELECT *
    INTO v_entry
    FROM public.brandsub_wallet_ledger
    WHERE id = v_funding.ledger_entry_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Existing credit could not be verified';
    END IF;

    IF v_entry.wallet_id
         IS DISTINCT FROM v_funding.wallet_id
       OR v_entry.operation IS DISTINCT FROM 'funding'
       OR v_entry.source IS DISTINCT FROM 'flutterwave_live'
       OR v_entry.external_reference
         IS DISTINCT FROM p_transaction_id::text
       OR v_entry.wallet_delta_kobo
         IS DISTINCT FROM p_amount_kobo
       OR v_entry.clearing_account
         IS DISTINCT FROM 'payment_clearing'
       OR v_entry.idempotency_key
         IS DISTINCT FROM (
           'flutterwave:live:' || v_funding.id::text
         )
    THEN
      RAISE EXCEPTION 'Existing credit does not match payment';
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'already_credited', true,
      'funding_id', v_funding.id,
      'ledger_entry_id', v_entry.id
    );
  END IF;

  -- Lock the wallet before posting.
  SELECT *
  INTO v_wallet
  FROM public.brandsub_customer_wallets
  WHERE id = v_funding.wallet_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet not found';
  END IF;

  IF v_wallet.customer_account_id
       IS DISTINCT FROM v_funding.customer_account_id
     OR v_wallet.currency IS DISTINCT FROM 'NGN'
  THEN
    RAISE EXCEPTION 'Wallet does not match funding record';
  END IF;

  SELECT *
  INTO v_account
  FROM public.brandsub_customer_accounts
  WHERE id = v_funding.customer_account_id
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer account not found';
  END IF;

  IF v_account.business_id
       IS DISTINCT FROM v_funding.business_id
     OR v_account.user_id
       IS DISTINCT FROM v_funding.user_id
  THEN
    RAISE EXCEPTION 'Customer does not match funding record';
  END IF;

  -- Do not supply clearing_delta_kobo:
  -- PostgreSQL generates it automatically.
  INSERT INTO public.brandsub_wallet_ledger (
    wallet_id,
    operation,
    wallet_delta_kobo,
    clearing_account,
    idempotency_key,
    source,
    external_reference,
    original_entry_id
  )
  VALUES (
    v_wallet.id,
    'funding',
    v_funding.amount_kobo,
    'payment_clearing',
    'flutterwave:live:' || v_funding.id::text,
    'flutterwave_live',
    p_transaction_id::text,
    NULL
  )
  RETURNING id INTO v_entry_id;

  UPDATE public.brandsub_flutterwave_funding
  SET
    status = 'credited',
    gateway_transaction_id = p_transaction_id,
    ledger_entry_id = v_entry_id,
    verified_at = COALESCE(verified_at, now()),
    credited_at = now(),
    updated_at = now()
  WHERE id = v_funding.id;

  -- A confirmed payment activates a pending wallet.
  -- Frozen wallets remain frozen.
  UPDATE public.brandsub_customer_wallets
  SET status = 'active'
  WHERE id = v_wallet.id
    AND status = 'pending';

  RETURN jsonb_build_object(
    'success', true,
    'already_credited', false,
    'funding_id', v_funding.id,
    'ledger_entry_id', v_entry_id
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_flutterwave_funding_prepare(p_business_id uuid, p_user_id uuid, p_request_id uuid, p_amount_kobo bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_account public.brandsub_customer_accounts%ROWTYPE;
  v_wallet public.brandsub_customer_wallets%ROWTYPE;
  v_connection public.brandsub_flutterwave_connections%ROWTYPE;
  v_funding public.brandsub_flutterwave_funding%ROWTYPE;
  v_email text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_business_id IS NULL
     OR p_user_id IS NULL
     OR p_request_id IS NULL
     OR p_amount_kobo IS NULL
     OR p_amount_kobo <= 0
     OR p_amount_kobo > 9000000000000000
  THEN
    RAISE EXCEPTION 'Invalid funding request';
  END IF;

  SELECT u.email
  INTO v_email
  FROM auth.users u
  WHERE u.id = p_user_id
    AND u.email_confirmed_at IS NOT NULL;

  IF NOT FOUND OR v_email IS NULL THEN
    RAISE EXCEPTION 'Verified customer required'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO v_account
  FROM public.brandsub_customer_accounts
  WHERE business_id = p_business_id
    AND user_id = p_user_id
    AND account_status = 'active'
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active customer account required'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.business_subscriptions s
        WHERE s.business_id = b.id
          AND s.status = 'active'
          AND s.starts_at <= now()
          AND s.expires_at > now()
      )
  ) THEN
    RAISE EXCEPTION 'Provider is not available for funding'
      USING ERRCODE = '42501';
  END IF;

  -- Serializes preparations for this wallet.
  SELECT *
  INTO v_wallet
  FROM public.brandsub_customer_wallets
  WHERE customer_account_id = v_account.id
    AND currency = 'NGN'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Set up your wallet before funding';
  END IF;

  IF v_wallet.status NOT IN ('pending', 'active') THEN
    RAISE EXCEPTION 'Wallet is not available for funding';
  END IF;

  -- Reuse a previous request without changing its
  -- reference or encrypted credential snapshot.
  SELECT *
  INTO v_funding
  FROM public.brandsub_flutterwave_funding
  WHERE user_id = p_user_id
    AND business_id = p_business_id
    AND request_id = p_request_id;

  IF FOUND THEN
    IF v_funding.amount_kobo
         IS DISTINCT FROM p_amount_kobo
       OR v_funding.wallet_id
         IS DISTINCT FROM v_wallet.id
       OR v_funding.customer_account_id
         IS DISTINCT FROM v_account.id
       OR v_funding.currency IS DISTINCT FROM 'NGN'
       OR v_funding.mode IS DISTINCT FROM 'live'
    THEN
      RAISE EXCEPTION
        'Request ID already belongs to different funding details';
    END IF;
  ELSE
    SELECT *
    INTO v_connection
    FROM public.brandsub_flutterwave_connections
    WHERE business_id = p_business_id
      AND mode = 'live'
      AND verified_at IS NOT NULL
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION
        'Your provider has not connected live Flutterwave';
    END IF;

    INSERT INTO public.brandsub_flutterwave_funding (
      business_id,
      customer_account_id,
      user_id,
      wallet_id,
      request_id,
      mode,
      currency,
      amount_kobo,
      encrypted_secret,
      encryption_iv,
      key_version,
      key_digest
    )
    VALUES (
      p_business_id,
      v_account.id,
      p_user_id,
      v_wallet.id,
      p_request_id,
      'live',
      'NGN',
      p_amount_kobo,
      v_connection.encrypted_secret,
      v_connection.encryption_iv,
      v_connection.key_version,
      v_connection.key_digest
    )
    RETURNING * INTO v_funding;
  END IF;

  -- Backend-only response.
  -- The Edge Function must never forward the
  -- encrypted credential fields to the frontend.
  RETURN jsonb_build_object(
    'funding_id', v_funding.id,
    'business_id', v_funding.business_id,
    'wallet_id', v_funding.wallet_id,
    'tx_ref', v_funding.tx_ref,
    'amount_kobo', v_funding.amount_kobo::text,
    'currency', v_funding.currency,
    'mode', v_funding.mode,
    'status', v_funding.status,
    'checkout_url', v_funding.checkout_url,
    'email', v_email,
    'encrypted_secret', v_funding.encrypted_secret,
    'encryption_iv', v_funding.encryption_iv,
    'key_version', v_funding.key_version
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_flutterwave_owner_eligible(p_business_id uuid, p_owner_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.businesses b
    JOIN auth.users u ON u.id = b.owner_id
    WHERE b.id = p_business_id
      AND b.owner_id = p_owner_id
      AND b.status = 'active'
      AND u.email_confirmed_at IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.business_subscriptions s
        WHERE s.business_id = b.id
          AND s.status = 'active'
          AND s.starts_at <= now()
          AND s.expires_at > now()
      )
  );
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_flutterwave_return_context(p_funding_id uuid, p_tx_ref text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_user_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_funding_id IS NULL
     OR p_tx_ref IS NULL
     OR p_tx_ref !~ '^bsf_[a-f0-9]{32}$'
  THEN
    RAISE EXCEPTION 'Invalid payment return'
      USING ERRCODE = '42501';
  END IF;

  -- Both values must match the original payment record.
  SELECT user_id
  INTO v_user_id
  FROM public.brandsub_flutterwave_funding
  WHERE id = p_funding_id
    AND tx_ref = p_tx_ref
    AND mode = 'live';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid payment return'
      USING ERRCODE = '42501';
  END IF;

  -- Resolve the customer from the stored record.
  -- Never accept a user ID from callback parameters.
  RETURN public.brandsub_flutterwave_verification_context(
    p_funding_id,
    v_user_id
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_flutterwave_verification_context(p_funding_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_funding public.brandsub_flutterwave_funding%ROWTYPE;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_funding_id IS NULL OR p_user_id IS NULL THEN
    RAISE EXCEPTION 'Invalid verification request';
  END IF;

  SELECT *
  INTO v_funding
  FROM public.brandsub_flutterwave_funding
  WHERE id = p_funding_id
    AND user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Funding record not found'
      USING ERRCODE = '42501';
  END IF;

  IF v_funding.mode IS DISTINCT FROM 'live'
     OR v_funding.currency IS DISTINCT FROM 'NGN'
  THEN
    RAISE EXCEPTION 'Invalid funding mode or currency';
  END IF;

  IF v_funding.status = 'credited' THEN
    RETURN jsonb_build_object(
      'status', 'credited',
      'funding_id', v_funding.id,
      'ledger_entry_id', v_funding.ledger_entry_id
    );
  END IF;

  -- Limit repeated verification calls for this payment.
  IF v_funding.verification_requested_at IS NOT NULL
     AND v_funding.verification_requested_at >
       clock_timestamp() - interval '10 seconds'
  THEN
    RAISE EXCEPTION 'Wait 10 seconds before checking again'
      USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.brandsub_flutterwave_funding
  SET
    verification_requested_at = clock_timestamp(),
    updated_at = now()
  WHERE id = v_funding.id;

  -- Sensitive fields stay inside the trusted backend.
  RETURN jsonb_build_object(
    'status', v_funding.status,
    'funding_id', v_funding.id,
    'business_id', v_funding.business_id,
    'tx_ref', v_funding.tx_ref,
    'amount_kobo', v_funding.amount_kobo::text,
    'currency', v_funding.currency,
    'mode', v_funding.mode,
    'encrypted_secret', v_funding.encrypted_secret,
    'encryption_iv', v_funding.encryption_iv,
    'key_version', v_funding.key_version
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_flutterwave_webhook_context(p_business_id uuid, p_secret_hash text, p_tx_ref text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_funding_id uuid;
  v_user_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_business_id IS NULL
     OR p_secret_hash IS NULL
     OR p_secret_hash !~ '^[a-f0-9]{64}$'
  THEN
    RAISE EXCEPTION 'Invalid webhook authentication'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.brandsub_flutterwave_webhook_settings w
    WHERE w.business_id = p_business_id
      AND w.secret_digest = encode(
        sha256(convert_to(p_secret_hash, 'UTF8')),
        'hex'
      )
  ) THEN
    RAISE EXCEPTION 'Invalid webhook authentication'
      USING ERRCODE = '42501';
  END IF;

  IF p_tx_ref IS NULL
     OR p_tx_ref !~ '^bsf_[a-f0-9]{32}$'
  THEN
    RETURN jsonb_build_object('status', 'ignored');
  END IF;

  SELECT id, user_id
  INTO v_funding_id, v_user_id
  FROM public.brandsub_flutterwave_funding
  WHERE business_id = p_business_id
    AND tx_ref = p_tx_ref
    AND mode = 'live';

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'ignored');
  END IF;

  -- Reuse the protected context and verification throttle.
  RETURN public.brandsub_flutterwave_verification_context(
    v_funding_id,
    v_user_id
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_guard_wallet_ledger_insert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_wallet public.brandsub_customer_wallets%ROWTYPE;
  v_balance numeric;
BEGIN
  -- All ledger inserts for one wallet use the same row lock.
  SELECT w.*
  INTO v_wallet
  FROM public.brandsub_customer_wallets w
  WHERE w.id = NEW.wallet_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Wallet unavailable'
      USING ERRCODE = '23503';
  END IF;

  IF NEW.wallet_delta_kobo IS NULL
     OR NEW.wallet_delta_kobo = 0 THEN
    RAISE EXCEPTION 'Invalid wallet amount'
      USING ERRCODE = '22023';
  END IF;

  IF NEW.wallet_delta_kobo < 0 THEN
    -- Balance must be read using a fresh committed snapshot.
    IF current_setting('transaction_isolation')
       <> 'read committed' THEN
      RAISE EXCEPTION
        'Wallet debit requires read committed isolation'
        USING ERRCODE = '25000';
    END IF;

    IF v_wallet.currency <> 'NGN' THEN
      RAISE EXCEPTION 'Unsupported wallet currency'
        USING ERRCODE = '22023';
    END IF;

    IF v_wallet.status <> 'active' THEN
      RAISE EXCEPTION 'Wallet is not available for purchases'
        USING ERRCODE = '42501';
    END IF;

    SELECT coalesce(sum(l.wallet_delta_kobo), 0)
    INTO v_balance
    FROM public.brandsub_wallet_ledger l
    WHERE l.wallet_id = NEW.wallet_id;

    IF v_balance + NEW.wallet_delta_kobo < 0 THEN
      RAISE EXCEPTION 'Insufficient wallet balance'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_list_public_providers(p_search text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'business_id',x.id,'business_name',x.business_name,'business_slug',x.business_slug,
    'brand_name',x.brand_name,'tagline',x.tagline,
    'primary_color',x.primary_color,'secondary_color',x.secondary_color,'logo_path',x.logo_path
  ) ORDER BY x.business_name,x.id),'[]'::jsonb)
  FROM (
    SELECT b.id,b.business_name,b.business_slug,
      COALESCE(NULLIF(btrim(br.display_name),''),b.business_name) AS brand_name,
      COALESCE(br.tagline,'') AS tagline,
      COALESCE(br.primary_color,'#2563EB') AS primary_color,
      COALESCE(br.secondary_color,'#0F172A') AS secondary_color,
      CASE WHEN split_part(br.logo_path,'/',1)=b.id::text THEN br.logo_path ELSE NULL END AS logo_path
    FROM public.businesses b
    LEFT JOIN public.brandsub_business_branding br ON br.business_id=b.id
    WHERE b.status='active'
      AND EXISTS (SELECT 1 FROM public.brandsub_public_storefronts s WHERE s.business_id=b.id AND s.is_published=true)
      AND EXISTS (SELECT 1 FROM public.business_subscriptions s WHERE s.business_id=b.id AND s.status='active' AND s.starts_at<=now() AND s.expires_at>now())
      AND (COALESCE(btrim(p_search),'')=''
        OR position(lower(btrim(p_search)) IN lower(b.business_name))>0
        OR position(lower(btrim(p_search)) IN lower(b.business_slug))>0
        OR position(lower(btrim(p_search)) IN lower(COALESCE(br.display_name,'')))>0)
    ORDER BY b.business_name,b.id LIMIT 50
  ) x;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_notification_device(p_business_id uuid, p_installation_id uuid, p_token text DEFAULT NULL::text, p_enabled boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_customer uuid; v_session uuid;
BEGIN
 IF auth.uid() IS NULL OR p_installation_id IS NULL OR p_enabled IS NULL THEN RAISE EXCEPTION 'Login and installation ID required' USING ERRCODE='42501'; END IF;
 IF NOT p_enabled THEN
  UPDATE brandsub_notify.devices SET enabled=false,generation=gen_random_uuid(),updated_at=now() WHERE installation_id=p_installation_id AND user_id=auth.uid() AND business_id=p_business_id;
  RETURN jsonb_build_object('success',true);
 END IF;
 v_customer:=brandsub_notify.customer_check(p_business_id);
 v_session:=(auth.jwt()->>'session_id')::uuid;
 IF v_session IS NULL OR NOT EXISTS(SELECT 1 FROM auth.sessions WHERE id=v_session AND user_id=auth.uid()) THEN RAISE EXCEPTION 'Active session required' USING ERRCODE='42501'; END IF;
 IF length(coalesce(p_token,'')) NOT BETWEEN 20 AND 4096 OR p_token ~ '[[:space:]]' THEN RAISE EXCEPTION 'Invalid device token' USING ERRCODE='22023'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_token,742));
 DELETE FROM brandsub_notify.devices WHERE token=p_token AND installation_id<>p_installation_id;
 INSERT INTO brandsub_notify.devices(installation_id,token,user_id,customer_id,business_id,session_id)
 VALUES(p_installation_id,p_token,auth.uid(),v_customer,p_business_id,v_session)
 ON CONFLICT(installation_id) DO UPDATE SET token=excluded.token,user_id=excluded.user_id,customer_id=excluded.customer_id,
 business_id=excluded.business_id,session_id=excluded.session_id,enabled=true,
 generation=CASE WHEN brandsub_notify.devices.token=excluded.token AND brandsub_notify.devices.user_id=excluded.user_id AND brandsub_notify.devices.customer_id=excluded.customer_id AND brandsub_notify.devices.session_id=excluded.session_id AND brandsub_notify.devices.enabled THEN brandsub_notify.devices.generation ELSE gen_random_uuid() END,updated_at=now();
 RETURN jsonb_build_object('success',true);
END $function$;

CREATE OR REPLACE FUNCTION public.brandsub_notification_inbox(p_business_id uuid, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_customer uuid; v_rows jsonb; v_unread integer;
BEGIN
 v_customer:=brandsub_notify.customer_check(p_business_id);
 IF p_offset IS NULL OR p_offset<0 OR p_offset>100000 THEN RAISE EXCEPTION 'Invalid offset' USING ERRCODE='22023'; END IF;
 SELECT count(*) INTO v_unread FROM brandsub_notify.receipts WHERE customer_id=v_customer AND read_at IS NULL;
 SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]') INTO v_rows FROM (
  SELECT m.id,m.title,m.body,m.image_path,m.created_at,r.read_at FROM brandsub_notify.receipts r JOIN brandsub_notify.messages m ON m.id=r.message_id
  WHERE r.customer_id=v_customer AND m.business_id=p_business_id ORDER BY m.created_at DESC,m.id DESC LIMIT 30 OFFSET p_offset
 ) t; RETURN jsonb_build_object('items',v_rows,'unread',v_unread);
END $function$;

CREATE OR REPLACE FUNCTION public.brandsub_notification_media_owner(p_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_business uuid;
BEGIN
 IF auth.uid() IS NULL OR p_name IS NULL OR p_name !~ '^[a-f0-9-]{36}/[a-f0-9-]{36}\.(png|jpg|webp)$' THEN RETURN false; END IF;
 BEGIN v_business:=split_part(p_name,'/',1)::uuid; EXCEPTION WHEN invalid_text_representation THEN RETURN false; END;
 PERFORM brandsub_notify.owner_check(v_business);
 RETURN true;
EXCEPTION WHEN insufficient_privilege THEN RETURN false;
END $function$;

CREATE OR REPLACE FUNCTION public.brandsub_notification_read(p_business_id uuid, p_message_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_customer uuid;
BEGIN
 v_customer:=brandsub_notify.customer_check(p_business_id);
 UPDATE brandsub_notify.receipts r SET read_at=coalesce(r.read_at,now()) FROM brandsub_notify.messages m
 WHERE r.message_id=p_message_id AND r.customer_id=v_customer AND m.id=r.message_id AND m.business_id=p_business_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Message not found' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('success',true);
END $function$;

CREATE OR REPLACE FUNCTION public.brandsub_notification_send(p_business_id uuid, p_request_id uuid, p_title text, p_body text, p_customer_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_message brandsub_notify.messages%ROWTYPE; v_count integer; v_push integer;
BEGIN
 PERFORM brandsub_notify.owner_check(p_business_id);
 IF p_request_id IS NULL OR length(btrim(coalesce(p_title,''))) NOT BETWEEN 1 AND 100 OR length(btrim(coalesce(p_body,''))) NOT BETWEEN 1 AND 1000 THEN
  RAISE EXCEPTION 'Enter a title (1-100) and message (1-1000 characters)' USING ERRCODE='22023'; END IF;
 -- Serialize sends per business: enforce rate limit and prevent concurrent duplicate fan-out.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text,741));
 SELECT * INTO v_message FROM brandsub_notify.messages WHERE business_id=p_business_id AND request_id=p_request_id;
 IF FOUND THEN
  IF v_message.sender_id<>auth.uid() OR v_message.title<>btrim(p_title) OR v_message.body<>btrim(p_body) OR v_message.target_id IS DISTINCT FROM p_customer_id THEN
   RAISE EXCEPTION 'Request ID already belongs to a different message' USING ERRCODE='22023'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM brandsub_notify.messages WHERE business_id=p_business_id AND created_at>now()-interval '30 seconds') THEN
   RAISE EXCEPTION 'Wait 30 seconds before sending another message' USING ERRCODE='22023'; END IF;
  IF p_customer_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.brandsub_customer_accounts WHERE id=p_customer_id AND business_id=p_business_id AND account_status='active') THEN
   RAISE EXCEPTION 'Customer does not belong to this business or is blocked' USING ERRCODE='42501'; END IF;
  SELECT count(*) INTO v_count FROM public.brandsub_customer_accounts WHERE business_id=p_business_id AND account_status='active' AND (p_customer_id IS NULL OR id=p_customer_id);
  IF v_count=0 OR v_count>20000 THEN RAISE EXCEPTION 'Audience must contain 1-20000 active customers' USING ERRCODE='22023'; END IF;
  INSERT INTO brandsub_notify.messages(business_id,sender_id,request_id,title,body,target_id)
   VALUES(p_business_id,auth.uid(),p_request_id,btrim(p_title),btrim(p_body),p_customer_id) RETURNING * INTO v_message;
  INSERT INTO brandsub_notify.receipts(message_id,customer_id)
   SELECT v_message.id,id FROM public.brandsub_customer_accounts WHERE business_id=p_business_id AND account_status='active' AND (p_customer_id IS NULL OR id=p_customer_id);
  INSERT INTO brandsub_notify.jobs(message_id,installation_id,device_generation)
   SELECT v_message.id,d.installation_id,d.generation FROM brandsub_notify.devices d
   JOIN brandsub_notify.receipts r ON r.message_id=v_message.id AND r.customer_id=d.customer_id
   JOIN auth.sessions s ON s.id=d.session_id AND s.user_id=d.user_id
   WHERE d.business_id=p_business_id AND d.enabled AND d.updated_at>now()-interval '90 days';
 END IF;
 SELECT count(*) INTO v_count FROM brandsub_notify.receipts WHERE message_id=v_message.id;
 SELECT count(*) INTO v_push FROM brandsub_notify.jobs WHERE message_id=v_message.id;
 RETURN jsonb_build_object('success',true,'message_id',v_message.id,'recipients',v_count,'push_devices',v_push);
END $function$;

CREATE OR REPLACE FUNCTION public.brandsub_notification_send_rich(p_business_id uuid, p_request_id uuid, p_title text, p_body text, p_customer_id uuid DEFAULT NULL::uuid, p_image_path text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_message brandsub_notify.messages%ROWTYPE; v_count integer; v_push integer;
BEGIN
 PERFORM brandsub_notify.owner_check(p_business_id);
 IF p_request_id IS NULL OR length(btrim(coalesce(p_title,''))) NOT BETWEEN 1 AND 100 OR length(btrim(coalesce(p_body,''))) NOT BETWEEN 1 AND 1000 THEN
  RAISE EXCEPTION 'Enter a title (1-100) and message (1-1000 characters)' USING ERRCODE='22023'; END IF;
 IF p_image_path IS NOT NULL AND (length(p_image_path)>120 OR split_part(p_image_path,'/',1)<>p_business_id::text OR NOT public.brandsub_notification_media_owner(p_image_path) OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='brandsub-notification-media' AND name=p_image_path)) THEN
  RAISE EXCEPTION 'Upload a valid image belonging to this business first' USING ERRCODE='22023'; END IF;
 -- Serialize sends per business: enforce rate limit and prevent concurrent duplicate fan-out.
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_business_id::text,741));
 SELECT * INTO v_message FROM brandsub_notify.messages WHERE business_id=p_business_id AND request_id=p_request_id;
 IF FOUND THEN
  IF v_message.sender_id<>auth.uid() OR v_message.title<>btrim(p_title) OR v_message.body<>btrim(p_body) OR v_message.target_id IS DISTINCT FROM p_customer_id OR v_message.image_path IS DISTINCT FROM p_image_path OR NOT v_message.push_preview THEN
   RAISE EXCEPTION 'Request ID already belongs to a different message' USING ERRCODE='22023'; END IF;
 ELSE
  IF EXISTS(SELECT 1 FROM brandsub_notify.messages WHERE business_id=p_business_id AND created_at>now()-interval '30 seconds') THEN
   RAISE EXCEPTION 'Wait 30 seconds before sending another message' USING ERRCODE='22023'; END IF;
  IF p_customer_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.brandsub_customer_accounts WHERE id=p_customer_id AND business_id=p_business_id AND account_status='active') THEN
   RAISE EXCEPTION 'Customer does not belong to this business or is blocked' USING ERRCODE='42501'; END IF;
  SELECT count(*) INTO v_count FROM public.brandsub_customer_accounts WHERE business_id=p_business_id AND account_status='active' AND (p_customer_id IS NULL OR id=p_customer_id);
  IF v_count=0 OR v_count>20000 THEN RAISE EXCEPTION 'Audience must contain 1-20000 active customers' USING ERRCODE='22023'; END IF;
  INSERT INTO brandsub_notify.messages(business_id,sender_id,request_id,title,body,target_id,image_path,push_preview)
   VALUES(p_business_id,auth.uid(),p_request_id,btrim(p_title),btrim(p_body),p_customer_id,p_image_path,true) RETURNING * INTO v_message;
  INSERT INTO brandsub_notify.receipts(message_id,customer_id)
   SELECT v_message.id,id FROM public.brandsub_customer_accounts WHERE business_id=p_business_id AND account_status='active' AND (p_customer_id IS NULL OR id=p_customer_id);
  INSERT INTO brandsub_notify.jobs(message_id,installation_id,device_generation)
   SELECT v_message.id,d.installation_id,d.generation FROM brandsub_notify.devices d
   JOIN brandsub_notify.receipts r ON r.message_id=v_message.id AND r.customer_id=d.customer_id
   JOIN auth.sessions s ON s.id=d.session_id AND s.user_id=d.user_id
   WHERE d.business_id=p_business_id AND d.enabled AND d.updated_at>now()-interval '90 days';
 END IF;
 SELECT count(*) INTO v_count FROM brandsub_notify.receipts WHERE message_id=v_message.id;
 SELECT count(*) INTO v_push FROM brandsub_notify.jobs WHERE message_id=v_message.id;
 RETURN jsonb_build_object('success',true,'message_id',v_message.id,'recipients',v_count,'push_devices',v_push);
END $function$;

CREATE OR REPLACE FUNCTION public.brandsub_notification_sent(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_result jsonb;
BEGIN
 PERFORM brandsub_notify.owner_check(p_business_id);
 SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]') INTO v_result FROM (
 SELECT m.id,m.title,m.body,m.image_path,m.created_at,(SELECT count(*) FROM brandsub_notify.receipts r WHERE r.message_id=m.id) AS recipients,
 (SELECT count(*) FROM brandsub_notify.jobs j WHERE j.message_id=m.id AND j.state='sent') AS push_accepted,
 (SELECT count(*) FROM brandsub_notify.jobs j WHERE j.message_id=m.id AND j.state IN ('pending','retry','leased')) AS push_pending,
 (SELECT count(*) FROM brandsub_notify.jobs j WHERE j.message_id=m.id AND j.state IN ('failed','skipped')) AS push_unavailable
 FROM brandsub_notify.messages m WHERE m.business_id=p_business_id ORDER BY m.created_at DESC,m.id DESC LIMIT 30
 ) t; RETURN v_result;
END $function$;

CREATE OR REPLACE FUNCTION public.brandsub_notification_targets(p_business_id uuid, p_search text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_result jsonb;
BEGIN
 PERFORM brandsub_notify.owner_check(p_business_id);
 SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]') INTO v_result FROM (
  SELECT id,display_name FROM public.brandsub_customer_accounts
  WHERE business_id=p_business_id AND account_status='active'
   AND (coalesce(p_search,'')='' OR display_name ILIKE '%'||left(p_search,80)||'%') ORDER BY display_name,id LIMIT 50
 ) t; RETURN v_result;
END $function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_airtime_settings_get(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 PERFORM public.get_brandsub_owner_overview(p_business_id);
 RETURN public.brandsub_airtime_setup_snapshot(p_business_id);
END; $function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_airtime_settings_save(p_business_id uuid, p_is_enabled boolean, p_min_naira integer, p_max_naira integer, p_expected_provider_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_setup jsonb;
BEGIN
 PERFORM public.get_brandsub_owner_overview(p_business_id);
 IF p_is_enabled IS NULL OR p_min_naira IS NULL OR p_max_naira IS NULL OR p_min_naira<1 OR p_max_naira>100000 OR p_min_naira>p_max_naira THEN
  RAISE EXCEPTION 'Choose whole-naira limits between 1 and 100000' USING ERRCODE='22023';
 END IF;
 PERFORM b.id FROM public.businesses b WHERE b.id=p_business_id FOR UPDATE;
 v_setup:=public.brandsub_airtime_setup_snapshot(p_business_id);
 IF p_is_enabled AND (p_expected_provider_code IS DISTINCT FROM 'mkkdata' OR v_setup->>'provider_code' IS DISTINCT FROM 'mkkdata'
   OR (v_setup->>'connection_ready')::boolean IS DISTINCT FROM true OR (v_setup->>'service_enabled')::boolean IS DISTINCT FROM true OR (v_setup->>'published')::boolean IS DISTINCT FROM true) THEN
  RAISE EXCEPTION 'Select MKKdata for Airtime, connect it, enable Airtime service and publish your store first' USING ERRCODE='22023';
 END IF;
 INSERT INTO public.brandsub_airtime_settings(business_id,is_enabled,min_amount_kobo,max_amount_kobo)
 VALUES(p_business_id,p_is_enabled,p_min_naira::bigint*100,p_max_naira::bigint*100)
 ON CONFLICT(business_id) DO UPDATE SET is_enabled=excluded.is_enabled,min_amount_kobo=excluded.min_amount_kobo,max_amount_kobo=excluded.max_amount_kobo,updated_at=clock_timestamp();
 RETURN public.brandsub_airtime_setup_snapshot(p_business_id)||jsonb_build_object('success',true);
END; $function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_app_theme_get(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_access jsonb; v_theme text;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  v_access := public.get_brandsub_owner_overview(p_business_id);
  if (v_access ->> 'business_id') is distinct from p_business_id::text then
    raise exception 'Business access denied' using errcode = '42501';
  end if;
  select theme_code into v_theme from public.brandsub_business_app_themes where business_id = p_business_id;
  return jsonb_build_object('business_id', p_business_id, 'theme_code', coalesce(v_theme, 'brandsub'));
end;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_app_theme_save(p_business_id uuid, p_theme_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_access jsonb;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  v_access := public.get_brandsub_owner_overview(p_business_id);
  if (v_access ->> 'business_id') is distinct from p_business_id::text then
    raise exception 'Business access denied' using errcode = '42501';
  end if;
  if p_theme_code is null or p_theme_code not in ('brandsub', 'lunosub') then
    raise exception 'Choose a valid app theme' using errcode = '22023';
  end if;
  insert into public.brandsub_business_app_themes (business_id, theme_code)
  values (p_business_id, p_theme_code)
  on conflict (business_id) do update set theme_code = excluded.theme_code, updated_at = now();
  return jsonb_build_object('success', true, 'business_id', p_business_id, 'theme_code', p_theme_code);
end;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_billing_context(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE b public.businesses%ROWTYPE;a public.brandsub_provider_applications%ROWTYPE;e timestamptz;
BEGIN
 SELECT * INTO b FROM public.businesses WHERE id=p_business_id AND owner_id=auth.uid();
 IF auth.uid() IS NULL OR NOT FOUND THEN RAISE EXCEPTION 'Business ownership required' USING ERRCODE='42501';END IF;
 SELECT * INTO a FROM public.brandsub_provider_applications WHERE business_id=b.id;
 SELECT max(expires_at) INTO e FROM public.business_subscriptions WHERE business_id=b.id AND status='active' AND starts_at<=now() AND expires_at>now();
 RETURN jsonb_build_object('business_id',b.id,'status',b.status,'application',to_jsonb(a),'expires_at',e,
 'payment_type',CASE WHEN b.status='active' OR EXISTS(SELECT 1 FROM public.business_payments WHERE business_id=b.id AND payment_type='registration' AND status='verified') THEN 'renewal' ELSE 'registration' END,
 'plans',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'code',code,'registration_price_kobo',registration_price_kobo::text,'renewal_price_kobo',renewal_price_kobo::text,'duration_months',duration_months) ORDER BY created_at),'[]') FROM public.subscription_plans WHERE is_active),
 'payments',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM (SELECT p.id,p.payment_type,p.payment_reference,p.amount_kobo::text,p.status,p.authorization_url,c.mode,c.init_state,c.applied_at,c.verified_live_at FROM public.business_payments p LEFT JOIN public.brandsub_platform_checkouts c ON c.payment_id=p.id WHERE p.business_id=b.id ORDER BY p.created_at DESC,p.id DESC LIMIT 10)x));
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_billstack_status(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.brandsub_billstack_owner_eligible(
       p_business_id, auth.uid()
     )
  THEN
    RAISE EXCEPTION 'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'business_id', c.business_id,
    'configured', true,
    'connected', k.verification_status = 'verified',
    'verification_status', k.verification_status,
    'verified_at', k.verified_at,
    'updated_at', c.updated_at
  )
  INTO v_result
  FROM public.brandsub_billstack_connections c
  JOIN public.brandsub_billstack_credentials k
    ON k.id = c.credential_id
    AND k.business_id = c.business_id
  WHERE c.business_id = p_business_id;

  RETURN COALESCE(
    v_result,
    jsonb_build_object(
      'business_id', p_business_id,
      'configured', false,
      'connected', false,
      'verification_status', 'not_configured',
      'verified_at', null
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_contacts_get(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_access jsonb;
  v_contacts jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  v_access :=
    public.get_brandsub_owner_overview(p_business_id);

  if (v_access ->> 'business_id')
      is distinct from p_business_id::text then
    raise exception 'Business access denied'
      using errcode = '42501';
  end if;

  select jsonb_build_object(
    'business_id', c.business_id,
    'whatsapp_number', c.whatsapp_number,
    'phone_number', c.phone_number,
    'support_email', c.support_email
  )
  into v_contacts
  from public.brandsub_business_contacts c
  where c.business_id = p_business_id;

  return coalesce(
    v_contacts,
    jsonb_build_object(
      'business_id', p_business_id,
      'whatsapp_number', null,
      'phone_number', null,
      'support_email', null
    )
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_contacts_save(p_business_id uuid, p_whatsapp_number text, p_phone_number text, p_support_email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_access jsonb;
  v_whatsapp text;
  v_phone text;
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required'
      using errcode = '42501';
  end if;

  v_access :=
    public.get_brandsub_owner_overview(p_business_id);

  if (v_access ->> 'business_id')
      is distinct from p_business_id::text then
    raise exception 'Business access denied'
      using errcode = '42501';
  end if;

  v_whatsapp :=
    public.brandsub_contact_phone_normalize(
      p_whatsapp_number
    );

  v_phone :=
    public.brandsub_contact_phone_normalize(
      p_phone_number
    );

  v_email := nullif(btrim(p_support_email), '');

  if v_email is not null and (
    length(v_email) > 254
    or v_email ~ '[[:cntrl:][:space:]]'
    or v_email !~ '^[^@]+@[^@.]+(\.[^@.]+)+$'
  ) then
    raise exception 'Enter a valid support email address'
      using errcode = '22023';
  end if;

  insert into public.brandsub_business_contacts (
    business_id,
    whatsapp_number,
    phone_number,
    support_email
  )
  values (
    p_business_id,
    v_whatsapp,
    v_phone,
    v_email
  )
  on conflict (business_id)
  do update set
    whatsapp_number = excluded.whatsapp_number,
    phone_number = excluded.phone_number,
    support_email = excluded.support_email,
    updated_at = now();

  return jsonb_build_object(
    'success', true,
    'business_id', p_business_id,
    'whatsapp_number', v_whatsapp,
    'phone_number', v_phone,
    'support_email', v_email
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_customers(p_business_id uuid, p_search text DEFAULT ''::text, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_rows jsonb;
BEGIN
  PERFORM public.get_brandsub_owner_overview(p_business_id);

  IF p_offset IS NULL
     OR p_offset < 0
     OR p_offset > 1000000
     OR p_search IS NULL
     OR length(p_search) > 100 THEN
    RAISE EXCEPTION 'Invalid filter'
      USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]')
  INTO v_rows
  FROM (
    SELECT
      c.id,
      c.display_name,
      c.username,
      c.phone_number,
      c.account_status,
      m.tier_id,
      coalesce(
        (
          SELECT sum(l.wallet_delta_kobo)
          FROM public.brandsub_customer_wallets w
          JOIN public.brandsub_wallet_ledger l
            ON l.wallet_id = w.id
          WHERE w.customer_account_id = c.id
        ),
        0
      )::text AS balance_kobo
    FROM public.brandsub_customer_accounts c
    LEFT JOIN public.brandsub_customer_tier_members m
      ON m.customer_account_id = c.id
     AND m.business_id = p_business_id
    WHERE c.business_id = p_business_id
      AND (
        p_search = ''
        OR strpos(
          lower(
            coalesce(c.display_name, '') || ' '
            || coalesce(c.username, '') || ' '
            || coalesce(c.phone_number, '')
          ),
          lower(p_search)
        ) > 0
      )
    ORDER BY c.created_at DESC, c.id
    LIMIT 50 OFFSET p_offset
  ) x;

  RETURN jsonb_build_object(
    'customers', v_rows,
    'tiers', (
      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', id,
            'name', name
          )
          ORDER BY name
        ),
        '[]'
      )
      FROM public.brandsub_customer_tiers
      WHERE business_id = p_business_id
    ),
    'prices', (
      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object(
            'tier_id', tier_id,
            'plan_id', plan_id,
            'selling_price', selling_price::text
          )
        ),
        '[]'
      )
      FROM public.brandsub_tier_data_prices
      WHERE business_id = p_business_id
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_data_purchase_settings_get(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  PERFORM public.get_brandsub_owner_overview(p_business_id);
  RETURN public.brandsub_data_setup_snapshot(p_business_id);
END; $function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_data_purchase_settings_save(p_business_id uuid, p_data_enabled boolean, p_expected_provider_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_setup jsonb;
BEGIN
  PERFORM public.get_brandsub_owner_overview(p_business_id);
  IF p_data_enabled IS NULL THEN RAISE EXCEPTION 'Choose a purchase setting' USING ERRCODE='22023'; END IF;
  -- Serialize changes made through this owner RPC.
  PERFORM b.id FROM public.businesses b WHERE b.id=p_business_id FOR UPDATE;
  v_setup:=public.brandsub_data_setup_snapshot(p_business_id);
  IF p_data_enabled THEN
    IF p_expected_provider_code IS NULL OR p_expected_provider_code NOT IN ('mkkdata','smeplug')
      OR v_setup->>'provider_code' IS DISTINCT FROM p_expected_provider_code THEN
      RAISE EXCEPTION 'Refresh setup and choose a supported Buy Data supplier' USING ERRCODE='22023';
    END IF;
    IF (v_setup->>'connection_ready')::boolean IS DISTINCT FROM true
      OR (v_setup->>'service_enabled')::boolean IS DISTINCT FROM true
      OR (v_setup->>'published')::boolean IS DISTINCT FROM true
      OR coalesce((v_setup->>'eligible_plans')::integer,0)<1 THEN
      RAISE EXCEPTION 'Connect your supplier, enable Buy Data, publish your store and enable a confirmed plan first' USING ERRCODE='22023';
    END IF;
  END IF;
  UPDATE public.brandsub_purchase_settings SET data_enabled=p_data_enabled WHERE business_id=p_business_id;
  IF NOT FOUND THEN
    INSERT INTO public.brandsub_purchase_settings(business_id,data_enabled) VALUES(p_business_id,p_data_enabled);
  END IF;
  RETURN public.brandsub_data_setup_snapshot(p_business_id)||jsonb_build_object('success',true);
END; $function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_flutterwave_status(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.brandsub_flutterwave_owner_eligible(
       p_business_id, auth.uid()
     )
  THEN
    RAISE EXCEPTION 'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'business_id', c.business_id,
    'connected', true,
    'mode', c.mode,
    'verified_at', c.verified_at
  )
  INTO v_result
  FROM public.brandsub_flutterwave_connections c
  WHERE c.business_id = p_business_id;

  RETURN COALESCE(
    v_result,
    jsonb_build_object(
      'business_id', p_business_id,
      'connected', false,
      'mode', 'test',
      'verified_at', null
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_flutterwave_webhook_setup(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_secret text;
  v_created_business_id uuid;
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.brandsub_flutterwave_owner_eligible(
       p_business_id,
       auth.uid()
     )
  THEN
    RAISE EXCEPTION 'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  v_secret := replace(
    gen_random_uuid()::text || gen_random_uuid()::text,
    '-',
    ''
  );

  INSERT INTO public.brandsub_flutterwave_webhook_settings (
    business_id,
    secret_digest
  )
  VALUES (
    p_business_id,
    encode(
      sha256(convert_to(v_secret, 'UTF8')),
      'hex'
    )
  )
  ON CONFLICT (business_id) DO NOTHING
  RETURNING business_id INTO v_created_business_id;

  IF v_created_business_id IS NULL THEN
    RETURN jsonb_build_object(
      'business_id', p_business_id,
      'configured', true,
      'created_now', false,
      'secret_hash', null
    );
  END IF;

  RETURN jsonb_build_object(
    'business_id', p_business_id,
    'configured', true,
    'created_now', true,
    'secret_hash', v_secret
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_funding_banks_get(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_result jsonb;
BEGIN
  PERFORM public.get_brandsub_owner_overview(p_business_id);
  SELECT jsonb_build_object('business_id',p_business_id,'allowed_banks',f.allowed_banks)
    INTO v_result FROM public.brandsub_business_funding_banks f WHERE f.business_id=p_business_id;
  RETURN coalesce(v_result,jsonb_build_object('business_id',p_business_id,
    'allowed_banks',ARRAY['9PSB','SAFEHAVEN','PROVIDUS']::text[]));
END; $function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_funding_banks_save(p_business_id uuid, p_allowed_banks text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_banks text[];
BEGIN
  PERFORM public.get_brandsub_owner_overview(p_business_id);
  IF p_allowed_banks IS NULL OR array_position(p_allowed_banks,NULL) IS NOT NULL
    OR NOT (p_allowed_banks <@ ARRAY['9PSB','SAFEHAVEN','PROVIDUS']::text[])
    OR cardinality(p_allowed_banks)>3 THEN
    RAISE EXCEPTION 'Select supported funding banks' USING ERRCODE='22023';
  END IF;
  SELECT coalesce(array_agg(bank ORDER BY position),'{}'::text[]) INTO v_banks
    FROM (VALUES ('9PSB',1),('SAFEHAVEN',2),('PROVIDUS',3)) b(bank,position)
    WHERE bank=ANY(p_allowed_banks);
  INSERT INTO public.brandsub_business_funding_banks(business_id,allowed_banks)
    VALUES(p_business_id,v_banks)
    ON CONFLICT(business_id) DO UPDATE SET allowed_banks=excluded.allowed_banks,updated_at=now();
  RETURN jsonb_build_object('success',true,'business_id',p_business_id,'allowed_banks',v_banks);
END; $function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_manage(p_business_id uuid, p_request_id uuid, p_action text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_old public.brandsub_owner_actions%ROWTYPE;
  v_customer public.brandsub_customer_accounts%ROWTYPE;
  v_wallet public.brandsub_customer_wallets%ROWTYPE;
  v_customer_id uuid;
  v_tier uuid;
  v_plan public.brandsub_data_plans%ROWTYPE;
  v_action uuid := gen_random_uuid();
  v_ledger uuid := gen_random_uuid();
  v_amount bigint;
  v_price numeric;
  v_detail jsonb;
  v_purchase uuid;
  v_service text;
  v_status text;
  v_attempts integer;
  v_debit uuid;
  v_order_wallet uuid;
  v_original public.brandsub_wallet_ledger%ROWTYPE;
  v_outcome text;
BEGIN
  PERFORM public.get_brandsub_owner_overview(p_business_id);

  IF p_request_id IS NULL
     OR p_action IS NULL
     OR p_payload IS NULL
     OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'Invalid management request'
      USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      p_business_id::text || ':' || p_request_id::text,
      0
    )
  );

  SELECT *
  INTO v_old
  FROM public.brandsub_owner_actions
  WHERE business_id = p_business_id
    AND request_id = p_request_id;

  IF FOUND THEN
    IF v_old.action IS DISTINCT FROM p_action
       OR v_old.details->'request' IS DISTINCT FROM p_payload
       OR v_old.actor_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Request reference conflict'
        USING ERRCODE = '22023';
    END IF;

    RETURN jsonb_build_object(
      'success', true,
      'action_id', v_old.id,
      'already_exists', true
    );
  END IF;

  IF p_action IN ('credit', 'status', 'assign_tier', 'resolve') THEN
    v_customer_id := (p_payload->>'customer_id')::uuid;

    SELECT *
    INTO v_customer
    FROM public.brandsub_customer_accounts
    WHERE id = v_customer_id
      AND business_id = p_business_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Customer unavailable'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_action = 'credit' THEN
    IF coalesce(p_payload->>'amount_kobo', '')
       !~ '^[1-9][0-9]{0,10}$' THEN
      RAISE EXCEPTION 'Invalid credit amount'
        USING ERRCODE = '22023';
    END IF;

    v_amount := (p_payload->>'amount_kobo')::bigint;

    IF v_amount > 10000000000
       OR coalesce(length(btrim(p_payload->>'reason')), 0)
          NOT BETWEEN 5 AND 500 THEN
      RAISE EXCEPTION
        'Enter a reason and amount up to NGN 100000000'
        USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_wallet
    FROM public.brandsub_customer_wallets
    WHERE customer_account_id = v_customer.id
      AND currency = 'NGN'
      AND status = 'active'
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Active NGN wallet required'
        USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.brandsub_wallet_ledger (
      id,
      wallet_id,
      operation,
      wallet_delta_kobo,
      clearing_account,
      idempotency_key,
      source,
      external_reference
    )
    VALUES (
      v_ledger,
      v_wallet.id,
      'funding',
      v_amount,
      'payment_clearing',
      'owner-credit:' || v_action,
      'brandsub_owner_credit',
      v_action::text
    );

    v_detail := jsonb_build_object(
      'ledger_id', v_ledger,
      'amount_kobo', v_amount::text
    );

  ELSIF p_action = 'status' THEN
    IF p_payload->>'status' IS NULL
       OR p_payload->>'status' NOT IN ('active', 'blocked')
       OR coalesce(length(btrim(p_payload->>'reason')), 0)
          NOT BETWEEN 5 AND 500 THEN
      RAISE EXCEPTION 'Choose status and give a reason'
        USING ERRCODE = '22023';
    END IF;

    UPDATE public.brandsub_customer_accounts
    SET account_status = p_payload->>'status',
        updated_at = clock_timestamp()
    WHERE id = v_customer.id;

    v_detail := jsonb_build_object(
      'before', v_customer.account_status,
      'after', p_payload->>'status'
    );

  ELSIF p_action = 'create_tier' THEN
    IF coalesce(length(btrim(p_payload->>'name')), 0)
       NOT BETWEEN 1 AND 60 THEN
      RAISE EXCEPTION 'Enter a tier name'
        USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.brandsub_customer_tiers (
      business_id,
      name
    )
    VALUES (
      p_business_id,
      btrim(p_payload->>'name')
    )
    RETURNING id INTO v_tier;

    v_detail := jsonb_build_object('tier_id', v_tier);

  ELSIF p_action = 'assign_tier' THEN
    v_tier := nullif(p_payload->>'tier_id', '')::uuid;

    IF v_tier IS NOT NULL
       AND NOT EXISTS (
         SELECT 1
         FROM public.brandsub_customer_tiers
         WHERE id = v_tier
           AND business_id = p_business_id
       ) THEN
      RAISE EXCEPTION 'Tier unavailable'
        USING ERRCODE = '42501';
    END IF;

    SELECT jsonb_build_object('previous_tier_id', tier_id)
    INTO v_detail
    FROM public.brandsub_customer_tier_members
    WHERE customer_account_id = v_customer.id;

    DELETE FROM public.brandsub_customer_tier_members
    WHERE customer_account_id = v_customer.id;

    IF v_tier IS NOT NULL THEN
      INSERT INTO public.brandsub_customer_tier_members (
        customer_account_id,
        business_id,
        tier_id
      )
      VALUES (
        v_customer.id,
        p_business_id,
        v_tier
      );
    END IF;

    v_detail := coalesce(v_detail, '{}'::jsonb)
      || jsonb_build_object('tier_id', v_tier);

  ELSIF p_action = 'tier_price' THEN
    v_tier := (p_payload->>'tier_id')::uuid;

    PERFORM c.id
    FROM public.brandsub_customer_accounts c
    WHERE c.business_id = p_business_id
    ORDER BY c.id
    FOR UPDATE;

    IF NOT EXISTS (
      SELECT 1
      FROM public.brandsub_customer_tiers
      WHERE id = v_tier
        AND business_id = p_business_id
    ) THEN
      RAISE EXCEPTION 'Tier unavailable'
        USING ERRCODE = '42501';
    END IF;

    SELECT *
    INTO v_plan
    FROM public.brandsub_data_plans
    WHERE id = (p_payload->>'plan_id')::uuid
      AND business_id = p_business_id
    FOR SHARE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Plan unavailable'
        USING ERRCODE = '42501';
    END IF;

    IF nullif(p_payload->>'selling_price', '') IS NULL THEN
      DELETE FROM public.brandsub_tier_data_prices
      WHERE tier_id = v_tier
        AND plan_id = v_plan.id;
    ELSE
      IF (p_payload->>'selling_price')
         !~ '^[0-9]{1,14}(\.[0-9]{1,2})?$' THEN
        RAISE EXCEPTION 'Invalid tier price'
          USING ERRCODE = '22023';
      END IF;

      v_price := (p_payload->>'selling_price')::numeric;

      IF v_price <= 0
         OR v_plan.provider_price IS NULL
         OR v_plan.provider_price::text IN (
           'NaN', 'Infinity', '-Infinity'
         )
         OR v_plan.provider_price <= 0
         OR v_price < v_plan.provider_price
         OR v_price > 90000000000000 THEN
        RAISE EXCEPTION 'Tier price must cover valid supplier cost'
          USING ERRCODE = '22023';
      END IF;

      INSERT INTO public.brandsub_tier_data_prices (
        business_id,
        tier_id,
        plan_id,
        selling_price
      )
      VALUES (
        p_business_id,
        v_tier,
        v_plan.id,
        v_price
      )
      ON CONFLICT (tier_id, plan_id)
      DO UPDATE SET selling_price = excluded.selling_price;
    END IF;

    v_detail := jsonb_build_object(
      'tier_id', v_tier,
      'plan_id', v_plan.id,
      'selling_price', v_price
    );

  ELSIF p_action = 'resolve' THEN
    v_service := p_payload->>'service';
    v_purchase := (p_payload->>'purchase_id')::uuid;
    v_outcome := p_payload->>'outcome';

    IF v_service IS NULL
       OR v_service NOT IN ('data', 'airtime')
       OR v_outcome IS NULL
       OR v_outcome NOT IN ('successful', 'refunded')
       OR coalesce(length(btrim(p_payload->>'evidence')), 0)
          NOT BETWEEN 10 AND 1000
       OR p_payload->>'verified' IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION
        'Confirm supplier outcome and enter its evidence/reference'
        USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_wallet
    FROM public.brandsub_customer_wallets
    WHERE customer_account_id = v_customer.id
      AND currency = 'NGN'
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Wallet unavailable'
        USING ERRCODE = '22023';
    END IF;

    IF v_service = 'data' THEN
      SELECT
        status,
        debit_ledger_entry_id,
        wallet_id,
        amount_kobo,
        processing_attempts
      INTO
        v_status,
        v_debit,
        v_order_wallet,
        v_amount,
        v_attempts
      FROM public.brandsub_data_purchases
      WHERE id = v_purchase
        AND business_id = p_business_id
        AND customer_account_id = v_customer.id
      FOR UPDATE;
    ELSE
      SELECT
        status,
        debit_ledger_entry_id,
        wallet_id,
        amount_kobo,
        processing_attempts
      INTO
        v_status,
        v_debit,
        v_order_wallet,
        v_amount,
        v_attempts
      FROM public.brandsub_airtime_purchases
      WHERE id = v_purchase
        AND business_id = p_business_id
        AND customer_account_id = v_customer.id
      FOR UPDATE;
    END IF;

    IF v_status IS NULL
       OR NOT (
         v_status IN ('review', 'pending')
         OR (
           v_status = 'queued'
           AND v_attempts = 0
           AND v_outcome = 'refunded'
         )
       )
       OR v_debit IS NULL
       OR v_order_wallet IS DISTINCT FROM v_wallet.id THEN
      RAISE EXCEPTION
        'Resolve reviewed/pending orders, or cancel an unsubmitted queued order with a refund. Processing orders must finish first.'
        USING ERRCODE = '22023';
    END IF;

    SELECT *
    INTO v_original
    FROM public.brandsub_wallet_ledger
    WHERE id = v_debit;

    IF NOT FOUND
       OR v_original.wallet_id IS DISTINCT FROM v_wallet.id
       OR v_original.operation IS DISTINCT FROM 'purchase'
       OR v_original.wallet_delta_kobo IS DISTINCT FROM -v_amount
       OR v_original.source IS DISTINCT FROM
          ('brandsub_' || v_service)
       OR v_original.external_reference IS DISTINCT FROM
          v_purchase::text THEN
      RAISE EXCEPTION 'Purchase debit mismatch'
        USING ERRCODE = '22023';
    END IF;

    IF v_outcome = 'refunded' THEN
      IF EXISTS (
        SELECT 1
        FROM public.brandsub_wallet_ledger
        WHERE original_entry_id = v_debit
          AND operation = 'refund'
      ) THEN
        RAISE EXCEPTION
          'This debit already has a refund; investigate the existing record'
          USING ERRCODE = '22023';
      END IF;

      INSERT INTO public.brandsub_wallet_ledger (
        id,
        wallet_id,
        operation,
        wallet_delta_kobo,
        clearing_account,
        idempotency_key,
        source,
        external_reference,
        original_entry_id
      )
      VALUES (
        v_ledger,
        v_wallet.id,
        'refund',
        v_amount,
        'purchase_clearing',
        'owner-refund:' || v_purchase,
        'brandsub_owner_refund',
        v_purchase::text,
        v_debit
      );
    ELSE
      v_ledger := NULL;
    END IF;

    IF v_service = 'data' THEN
      UPDATE public.brandsub_data_purchases
      SET status = v_outcome,
          refund_ledger_entry_id = v_ledger,
          last_result_code = 'owner_verified_' || v_outcome,
          completed_at = clock_timestamp(),
          updated_at = clock_timestamp()
      WHERE id = v_purchase;
    ELSE
      UPDATE public.brandsub_airtime_purchases
      SET status = v_outcome,
          refund_ledger_entry_id = v_ledger,
          last_result_code = 'owner_verified_' || v_outcome,
          completed_at = clock_timestamp(),
          updated_at = clock_timestamp()
      WHERE id = v_purchase;
    END IF;

    v_detail := jsonb_build_object(
      'before', v_status,
      'after', v_outcome,
      'ledger_id', v_ledger
    );

  ELSE
    RAISE EXCEPTION 'Unknown management action'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.brandsub_owner_actions (
    id,
    business_id,
    actor_id,
    request_id,
    customer_account_id,
    action,
    details
  )
  VALUES (
    v_action,
    p_business_id,
    auth.uid(),
    p_request_id,
    v_customer_id,
    p_action,
    jsonb_build_object(
      'request', p_payload,
      'result', v_detail
    )
  );

  IF p_action = 'resolve' THEN
    INSERT INTO public.brandsub_purchase_resolutions (
      business_id,
      service,
      purchase_id,
      outcome,
      action_id
    )
    VALUES (
      p_business_id,
      v_service,
      v_purchase,
      v_outcome,
      v_action
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'action_id', v_action,
    'already_exists', false
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_paystack_status(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.brandsub_paystack_owner_eligible(p_business_id,auth.uid()) THEN
 RAISE EXCEPTION 'Active business owner access required' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('business_id',c.business_id,'connected',true,'mode',c.mode,'verified_at',c.verified_at)
 INTO v_result FROM public.brandsub_paystack_connections c WHERE c.business_id=p_business_id;
 RETURN COALESCE(v_result,jsonb_build_object('business_id',p_business_id,'connected',false,'mode','test','verified_at',null));
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_owner_transactions(p_business_id uuid, p_status text DEFAULT ''::text, p_customer_id uuid DEFAULT NULL::uuid, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_orders jsonb;
  v_ledger jsonb;
  v_audit jsonb;
BEGIN
  PERFORM public.get_brandsub_owner_overview(p_business_id);

  IF p_offset IS NULL
     OR p_offset < 0
     OR p_offset > 1000000
     OR p_status IS NULL
     OR p_status NOT IN (
       '', 'pending', 'successful', 'refunded'
     ) THEN
    RAISE EXCEPTION 'Invalid filter'
      USING ERRCODE = '22023';
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]')
  INTO v_orders
  FROM (
    SELECT o.*, c.username, c.display_name
    FROM public.brandsub_management_orders o
    JOIN public.brandsub_customer_accounts c
      ON c.id = o.customer_account_id
     AND c.business_id = p_business_id
    WHERE o.business_id = p_business_id
      AND (
        p_customer_id IS NULL
        OR o.customer_account_id = p_customer_id
      )
      AND (
        p_status = ''
        OR (
          p_status = 'pending'
          AND o.status IN (
            'created', 'queued', 'processing', 'pending', 'review'
          )
        )
        OR o.status = p_status
      )
    ORDER BY o.created_at DESC, o.id
    LIMIT 50 OFFSET p_offset
  ) x;

  SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]')
  INTO v_ledger
  FROM (
    SELECT
      l.id,
      c.id AS customer_account_id,
      c.username,
      l.operation,
      l.wallet_delta_kobo::text AS amount_kobo,
      l.source,
      l.external_reference,
      l.created_at
    FROM public.brandsub_wallet_ledger l
    JOIN public.brandsub_customer_wallets w
      ON w.id = l.wallet_id
    JOIN public.brandsub_customer_accounts c
      ON c.id = w.customer_account_id
    WHERE c.business_id = p_business_id
      AND (
        p_customer_id IS NULL
        OR c.id = p_customer_id
      )
    ORDER BY l.created_at DESC, l.id
    LIMIT 50 OFFSET p_offset
  ) x;

  SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]')
  INTO v_audit
  FROM (
    SELECT
      id,
      actor_id,
      customer_account_id,
      action,
      details,
      created_at
    FROM public.brandsub_owner_actions
    WHERE business_id = p_business_id
      AND (
        p_customer_id IS NULL
        OR customer_account_id = p_customer_id
      )
    ORDER BY created_at DESC, id
    LIMIT 50 OFFSET p_offset
  ) x;

  RETURN jsonb_build_object(
    'orders', v_orders,
    'ledger', v_ledger,
    'audit', v_audit
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_paystack_connect_begin(p_business_id uuid, p_owner_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT public.brandsub_paystack_owner_eligible(p_business_id,p_owner_id) THEN
   RAISE EXCEPTION 'Active business owner access required' USING ERRCODE='42501';
 END IF;
 INSERT INTO public.brandsub_paystack_connect_attempts AS a (business_id,last_attempt_at)
 VALUES (p_business_id,clock_timestamp()) ON CONFLICT (business_id)
 DO UPDATE SET last_attempt_at=EXCLUDED.last_attempt_at
 WHERE a.last_attempt_at < clock_timestamp()-interval '30 seconds';
 IF NOT FOUND THEN RAISE EXCEPTION 'Please wait 30 seconds before trying again' USING ERRCODE='P0001'; END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_paystack_connect_save(p_business_id uuid, p_owner_id uuid, p_encrypted_secret text, p_iv text, p_digest text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR NOT public.brandsub_paystack_owner_eligible(p_business_id,p_owner_id) THEN
   RAISE EXCEPTION 'Active business owner access required' USING ERRCODE='42501';
 END IF;
 IF p_encrypted_secret IS NULL OR length(p_encrypted_secret) NOT BETWEEN 40 AND 2048
 OR p_iv IS NULL OR length(decode(p_iv,'base64'))<>12
 OR p_digest IS NULL OR p_digest !~ '^[a-f0-9]{64}$' THEN
 RAISE EXCEPTION 'Invalid encrypted credential'; END IF;
 INSERT INTO public.brandsub_paystack_connections(business_id,encrypted_secret,encryption_iv,key_version,key_digest)
 VALUES(p_business_id,p_encrypted_secret,p_iv,1,p_digest)
 ON CONFLICT(business_id) DO UPDATE SET encrypted_secret=EXCLUDED.encrypted_secret,
 encryption_iv=EXCLUDED.encryption_iv,key_digest=EXCLUDED.key_digest,verified_at=now(),updated_at=now();
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_paystack_connect_save_v2(p_business_id uuid, p_owner_id uuid, p_mode text, p_encrypted_secret text, p_iv text, p_digest text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role'
 OR NOT public.brandsub_paystack_owner_eligible(p_business_id,p_owner_id) THEN
   RAISE EXCEPTION 'Active business owner access required' USING ERRCODE='42501';
 END IF;
 IF p_mode IS NULL OR p_mode NOT IN ('test','live')
 OR p_encrypted_secret IS NULL OR length(p_encrypted_secret) NOT BETWEEN 40 AND 2048
 OR p_iv IS NULL OR length(decode(p_iv,'base64'))<>12
 OR p_digest IS NULL OR p_digest !~ '^[a-f0-9]{64}$' THEN
   RAISE EXCEPTION 'Invalid encrypted credential';
 END IF;
 INSERT INTO public.brandsub_paystack_connections
 (business_id,mode,encrypted_secret,encryption_iv,key_version,key_digest)
 VALUES(p_business_id,p_mode,p_encrypted_secret,p_iv,1,p_digest)
 ON CONFLICT(business_id) DO UPDATE SET
 mode=EXCLUDED.mode, encrypted_secret=EXCLUDED.encrypted_secret,
 encryption_iv=EXCLUDED.encryption_iv,key_digest=EXCLUDED.key_digest,
 verified_at=now(),updated_at=now();
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_paystack_owner_eligible(p_business_id uuid, p_owner_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 SELECT EXISTS (SELECT 1 FROM public.businesses b JOIN auth.users u ON u.id=b.owner_id
 WHERE b.id=p_business_id AND b.owner_id=p_owner_id AND b.status='active'
 AND u.email_confirmed_at IS NOT NULL
 AND EXISTS (SELECT 1 FROM public.business_subscriptions s WHERE s.business_id=b.id
 AND s.status='active' AND s.starts_at<=now() AND s.expires_at>now()));
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_pin_reset_apply(p_user_id uuid, p_business_id uuid, p_verified_email text, p_new_pin text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_account_id uuid;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_new_pin IS NULL
     OR p_new_pin !~ '^[0-9]{4}$' THEN
    RAISE EXCEPTION 'Invalid PIN';
  END IF;

  PERFORM 1
  FROM auth.users u
  WHERE u.id = p_user_id
    AND u.email_confirmed_at IS NOT NULL
    AND lower(u.email) = lower(p_verified_email)
  FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Verified account unavailable'
      USING ERRCODE = '42501';
  END IF;

  SELECT a.id
  INTO v_account_id
  FROM public.brandsub_customer_accounts a
  WHERE a.user_id = p_user_id
    AND a.business_id = p_business_id
    AND a.account_status = 'active'
  FOR UPDATE;

  IF v_account_id IS NULL THEN
    RAISE EXCEPTION 'Customer account unavailable'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.brandsub_customer_transaction_pins
  SET
    pin_hash = extensions.crypt(
      p_new_pin,
      extensions.gen_salt('bf', 12)
    ),
    failed_attempts = 0,
    locked_until = NULL,
    updated_at = now()
  WHERE customer_account_id = v_account_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Create a PIN first';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'business_id', p_business_id,
    'has_pin', true
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_pin_reset_gate(p_user_id uuid, p_business_id uuid, p_action text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_limit public.brandsub_pin_reset_limits%ROWTYPE;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Backend access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_action IS NULL
     OR p_action NOT IN ('send', 'reset') THEN
    RAISE EXCEPTION 'Invalid action';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.brandsub_customer_accounts a
    JOIN public.brandsub_customer_transaction_pins p
      ON p.customer_account_id = a.id
    JOIN auth.users u
      ON u.id = a.user_id
    WHERE a.user_id = p_user_id
      AND a.business_id = p_business_id
      AND a.account_status = 'active'
      AND u.email_confirmed_at IS NOT NULL
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'account_unavailable'
    );
  END IF;

  INSERT INTO public.brandsub_pin_reset_limits(user_id)
  VALUES (p_user_id)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT *
  INTO v_limit
  FROM public.brandsub_pin_reset_limits
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_limit.window_started_at
     <= v_now - interval '15 minutes' THEN
    v_limit.window_started_at := v_now;
    v_limit.sends := 0;
    v_limit.attempts := 0;
  END IF;

  IF (
    p_action = 'send'
    AND (
      v_limit.sends >= 3
      OR v_limit.last_sent_at
         > v_now - interval '60 seconds'
    )
  ) OR (
    p_action = 'reset'
    AND v_limit.attempts >= 5
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'code', 'rate_limited'
    );
  END IF;

  UPDATE public.brandsub_pin_reset_limits
  SET
    window_started_at = v_limit.window_started_at,

    sends = v_limit.sends
      + CASE WHEN p_action = 'send' THEN 1 ELSE 0 END,

    attempts = v_limit.attempts
      + CASE WHEN p_action = 'reset' THEN 1 ELSE 0 END,

    last_sent_at = CASE
      WHEN p_action = 'send' THEN v_now
      ELSE v_limit.last_sent_at
    END
  WHERE user_id = p_user_id;

  RETURN jsonb_build_object('success', true);
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_platform_apply_payment(p_payment_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE p public.business_payments%ROWTYPE;c public.brandsub_platform_checkouts%ROWTYPE;a public.brandsub_provider_applications%ROWTYPE;e timestamptz;sub public.business_subscriptions%ROWTYPE;
BEGIN
 SELECT * INTO p FROM public.business_payments WHERE id=p_payment_id;
 SELECT * INTO c FROM public.brandsub_platform_checkouts WHERE payment_id=p_payment_id;
 SELECT * INTO a FROM public.brandsub_provider_applications WHERE business_id=p.business_id;
 IF p.status IS DISTINCT FROM 'verified' OR c.verified_live_at IS NULL THEN RAISE EXCEPTION 'Verified live payment required' USING ERRCODE='42501';END IF;
 IF a.review_status<>'approved' OR a.moderation_status<>'normal' THEN RETURN jsonb_build_object('status','held','expires_at',NULL);END IF;
 SELECT * INTO sub FROM public.business_subscriptions WHERE payment_reference=p.payment_reference;
 IF FOUND THEN RETURN jsonb_build_object('status',CASE WHEN sub.status='active' AND sub.expires_at>now() THEN 'active' ELSE 'expired' END,'expires_at',sub.expires_at,'already_processed',true);END IF;
 SELECT greatest(now(),coalesce(max(expires_at),now())) INTO e FROM public.business_subscriptions WHERE business_id=p.business_id AND status='active';
 e:=e+make_interval(months=>p.duration_months);
 -- Carry unused validity into the new subscription while keeping only one active row.
 UPDATE public.business_subscriptions SET status=CASE WHEN expires_at<=now() THEN 'expired' ELSE 'cancelled' END,updated_at=now()
 WHERE business_id=p.business_id AND status='active';
 INSERT INTO public.business_subscriptions(business_id,plan_id,billing_type,amount_kobo,status,payment_reference,starts_at,expires_at)
 VALUES(p.business_id,p.plan_id,p.payment_type,p.amount_kobo,'active',p.payment_reference,now(),e);
 INSERT INTO public.brandsub_platform_audit(business_id,action,reason,details) VALUES(p.business_id,'subscription_applied','Verified live payment applied',jsonb_build_object('payment_id',p.id,'expires_at',e));
 UPDATE public.brandsub_platform_checkouts SET applied_at=now() WHERE payment_id=p.id;
 UPDATE public.businesses SET status='active',updated_at=now() WHERE id=p.business_id;
 RETURN jsonb_build_object('status','active','expires_at',e,'already_processed',false);
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_platform_audit_immutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$BEGIN RAISE EXCEPTION 'Audit records are immutable' USING ERRCODE='42501';END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_platform_claim_checkout(p_payment_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$DECLARE token uuid:=gen_random_uuid();b uuid;BEGIN
 PERFORM public.brandsub_backend_auth_check();
 SELECT business_id INTO b FROM public.business_payments WHERE id=p_payment_id;
 PERFORM id FROM public.businesses WHERE id=b FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.brandsub_provider_applications WHERE business_id=b AND review_status='approved' AND moderation_status='normal') THEN RAISE EXCEPTION 'Business approval required' USING ERRCODE='42501';END IF;
 UPDATE public.brandsub_platform_checkouts SET init_state='claimed',claim_token=token,claimed_at=now() WHERE payment_id=p_payment_id AND init_state='new';
 IF NOT FOUND THEN RETURN NULL;END IF;RETURN token;
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_platform_finalize_payment(p_payment_id uuid, p_reference text, p_amount_kobo bigint, p_currency text, p_domain text, p_provider_transaction_id text, p_payer_email text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE p public.business_payments%ROWTYPE;c public.brandsub_platform_checkouts%ROWTYPE;b uuid;activation jsonb;
BEGIN
 PERFORM public.brandsub_backend_auth_check();
 SELECT business_id INTO b FROM public.business_payments WHERE id=p_payment_id;
 PERFORM id FROM public.businesses WHERE id=b FOR UPDATE;
 SELECT * INTO p FROM public.business_payments WHERE id=p_payment_id FOR UPDATE;
 SELECT * INTO c FROM public.brandsub_platform_checkouts WHERE payment_id=p_payment_id FOR UPDATE;
 IF NOT FOUND OR p_domain IS DISTINCT FROM 'live' OR p.gateway<>'paystack' OR p.status NOT IN ('pending','verified') OR p.payment_reference IS DISTINCT FROM p_reference
 OR p.amount_kobo IS DISTINCT FROM p_amount_kobo OR p_currency IS DISTINCT FROM 'NGN' OR p.currency<>'NGN' OR lower(btrim(p_payer_email)) IS DISTINCT FROM c.payer_email
 OR coalesce(p_provider_transaction_id,'')!~'^[1-9][0-9]{0,29}$' THEN RAISE EXCEPTION 'Payment verification mismatch' USING ERRCODE='22023';END IF;
 IF c.provider_transaction_id IS NOT NULL AND c.provider_transaction_id IS DISTINCT FROM p_provider_transaction_id THEN RAISE EXCEPTION 'Provider transaction conflict' USING ERRCODE='22023';END IF;
 IF c.verified_live_at IS NULL THEN
  UPDATE public.brandsub_platform_checkouts SET provider_transaction_id=p_provider_transaction_id,verified_live_at=now() WHERE payment_id=p.id;
  UPDATE public.business_payments SET status='verified',verified_at=coalesce(verified_at,now()),updated_at=now() WHERE id=p.id;
  INSERT INTO public.brandsub_platform_audit(business_id,action,reason,details) VALUES(b,'payment_verified','Paystack live payment verified',jsonb_build_object('payment_id',p.id,'reference',p.payment_reference,'amount_kobo',p.amount_kobo::text));
 END IF;
 activation:=public.brandsub_platform_apply_payment(p.id);
 RETURN jsonb_build_object('success',true,'payment_status','verified','business_id',b,'subscription_status',activation->>'status','expires_at',activation->'expires_at','already_processed',c.verified_live_at IS NOT NULL);
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_platform_payment_context(p_payment_id uuid, p_reference text, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE p public.business_payments%ROWTYPE;c public.brandsub_platform_checkouts%ROWTYPE;
BEGIN
 PERFORM public.brandsub_backend_auth_check();
 SELECT * INTO p FROM public.business_payments WHERE (p_payment_id IS NOT NULL AND id=p_payment_id) OR (p_payment_id IS NULL AND payment_reference=p_reference AND gateway='paystack');
 IF NOT FOUND THEN RETURN NULL;END IF;
 IF p_user_id IS NOT NULL AND (p.user_id<>p_user_id OR NOT EXISTS(SELECT 1 FROM public.businesses WHERE id=p.business_id AND owner_id=p_user_id)) THEN RETURN NULL;END IF;
 SELECT * INTO c FROM public.brandsub_platform_checkouts WHERE payment_id=p.id;
 RETURN jsonb_build_object('payment_id',p.id,'business_id',p.business_id,'reference',p.payment_reference,'amount_kobo',p.amount_kobo::text,'currency',p.currency,'status',p.status,'mode',c.mode,'payer_email',c.payer_email);
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_platform_prepare_checkout(p_business_id uuid, p_user_id uuid, p_plan_id uuid, p_payment_type text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE b public.businesses%ROWTYPE;a public.brandsub_provider_applications%ROWTYPE;plan public.subscription_plans%ROWTYPE;p public.business_payments%ROWTYPE;c public.brandsub_platform_checkouts%ROWTYPE;email text;kind text;amount bigint;
BEGIN
 PERFORM public.brandsub_backend_auth_check();
 SELECT * INTO b FROM public.businesses WHERE id=p_business_id FOR UPDATE;
 IF NOT FOUND OR b.owner_id IS DISTINCT FROM p_user_id THEN RAISE EXCEPTION 'Business ownership required' USING ERRCODE='42501';END IF;
 SELECT * INTO a FROM public.brandsub_provider_applications WHERE business_id=b.id;
 IF a.review_status<>'approved' OR a.moderation_status<>'normal' OR b.status IN ('suspended','disabled') THEN RAISE EXCEPTION 'Admin approval required; suspended or blocked businesses cannot pay' USING ERRCODE='42501';END IF;
 SELECT lower(u.email) INTO email FROM auth.users u WHERE u.id=p_user_id AND u.email_confirmed_at IS NOT NULL;
 IF email IS NULL THEN RAISE EXCEPTION 'Verified email required' USING ERRCODE='42501';END IF;
 kind:=CASE WHEN b.status='active' OR EXISTS(SELECT 1 FROM public.business_payments WHERE business_id=b.id AND payment_type='registration' AND status='verified') THEN 'renewal' ELSE 'registration' END;
 IF p_payment_type IS DISTINCT FROM kind THEN RAISE EXCEPTION 'Refresh billing setup before paying' USING ERRCODE='22023';END IF;
 SELECT * INTO p FROM public.business_payments WHERE business_id=b.id AND status='pending' ORDER BY created_at,id LIMIT 1 FOR UPDATE;
 IF FOUND THEN
  SELECT * INTO c FROM public.brandsub_platform_checkouts WHERE payment_id=p.id;
  IF NOT FOUND THEN RAISE EXCEPTION 'A legacy checkout needs review before starting a live payment' USING ERRCODE='22023';END IF;
 ELSE
  SELECT * INTO plan FROM public.subscription_plans WHERE id=p_plan_id AND is_active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plan unavailable' USING ERRCODE='22023';END IF;
  amount:=CASE kind WHEN 'registration' THEN plan.registration_price_kobo ELSE plan.renewal_price_kobo END;
  IF amount<=0 OR amount>999999999999 THEN RAISE EXCEPTION 'Plan price unavailable' USING ERRCODE='22023';END IF;
  INSERT INTO public.business_payments(business_id,user_id,plan_id,payment_type,gateway,payment_reference,amount_kobo,currency,duration_months,status)
  VALUES(b.id,p_user_id,plan.id,kind,'paystack','bs'||CASE kind WHEN 'registration' THEN 'reglive-' ELSE 'renewlive-' END||replace(gen_random_uuid()::text,'-',''),amount,'NGN',plan.duration_months,'pending') RETURNING * INTO p;
  INSERT INTO public.brandsub_platform_checkouts(payment_id,payer_email) VALUES(p.id,email) RETURNING * INTO c;
 END IF;
 RETURN jsonb_build_object('payment_id',p.id,'reference',p.payment_reference,'amount_kobo',p.amount_kobo::text,'currency',p.currency,'payment_type',p.payment_type,'payer_email',c.payer_email,'authorization_url',p.authorization_url,'init_state',c.init_state);
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_platform_save_checkout(p_payment_id uuid, p_claim_token uuid, p_url text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$BEGIN
 PERFORM public.brandsub_backend_auth_check();
 IF p_url IS NOT NULL AND p_url!~'^https://(checkout[.]paystack[.]com|standard[.]paystack[.]co)/[^[:space:]]+$' THEN RAISE EXCEPTION 'Invalid checkout URL' USING ERRCODE='22023';END IF;
 UPDATE public.brandsub_platform_checkouts SET init_state=CASE WHEN p_url IS NULL THEN 'review' ELSE 'ready' END WHERE payment_id=p_payment_id AND claim_token=p_claim_token AND init_state='claimed';
 IF NOT FOUND THEN RETURN false;END IF;
 IF p_url IS NOT NULL THEN UPDATE public.business_payments SET authorization_url=p_url,checkout_initialized_at=now(),updated_at=now() WHERE id=p_payment_id AND status='pending';END IF;
 RETURN true;
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_provider_application_seed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$BEGIN
 INSERT INTO public.brandsub_provider_applications(business_id) VALUES(NEW.id) ON CONFLICT DO NOTHING;RETURN NEW;
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_provider_application_submit(p_request_id uuid, p_business_id uuid, p_details jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE u uuid:=auth.uid();b uuid;v public.businesses%ROWTYPE;old public.brandsub_application_requests%ROWTYPE;request jsonb;
 n text:=btrim(p_details->>'business_name');s text:=lower(btrim(p_details->>'business_slug'));a public.brandsub_provider_applications%ROWTYPE;
BEGIN
 IF u IS NULL OR NOT EXISTS(SELECT 1 FROM auth.users WHERE id=u AND email_confirmed_at IS NOT NULL) THEN RAISE EXCEPTION 'Verified email required' USING ERRCODE='42501';END IF;
 IF p_request_id IS NULL OR jsonb_typeof(p_details) IS DISTINCT FROM 'object' OR octet_length(p_details::text)>8192 OR coalesce(length(n),0) NOT BETWEEN 3 AND 80
 OR s IS NULL OR s!~'^[a-z0-9]+(-[a-z0-9]+)*$' OR length(s) NOT BETWEEN 3 AND 40
 OR coalesce(length(btrim(p_details->>'contact_name')),0) NOT BETWEEN 2 AND 100
 OR coalesce(p_details->>'contact_phone','')!~'^\+?[0-9]{10,15}$'
 OR coalesce(p_details->>'contact_email','')!~'^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' OR length(p_details->>'contact_email')>254
 OR coalesce(length(btrim(p_details->>'business_address')),0) NOT BETWEEN 5 AND 500
 OR coalesce(length(btrim(p_details->>'description')),0) NOT BETWEEN 10 AND 1000
 OR p_details->>'terms_accepted' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'Complete all application fields and accept the terms' USING ERRCODE='22023';END IF;
 request:=jsonb_build_object('business_id',p_business_id,'details',p_details);
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('provider-application:'||u::text,0));
 SELECT * INTO old FROM public.brandsub_application_requests WHERE owner_id=u AND request_id=p_request_id;
 IF FOUND THEN IF old.request IS DISTINCT FROM request THEN RAISE EXCEPTION 'Request reference conflict' USING ERRCODE='22023';END IF;RETURN jsonb_build_object('success',true,'business_id',old.business_id,'already_processed',true);END IF;
 IF p_business_id IS NULL THEN
  IF EXISTS(SELECT 1 FROM public.businesses WHERE owner_id=u AND status='pending') THEN RAISE EXCEPTION 'Complete your pending business first' USING ERRCODE='22023';END IF;
  INSERT INTO public.businesses(business_name,business_slug,owner_id,status) VALUES(n,s,u,'pending') RETURNING id INTO b;
  INSERT INTO public.business_members(business_id,user_id,role) VALUES(b,u,'owner');
 ELSE
  SELECT * INTO v FROM public.businesses WHERE id=p_business_id AND owner_id=u FOR UPDATE;
  IF NOT FOUND OR v.status<>'pending' OR v.business_name IS DISTINCT FROM n OR v.business_slug IS DISTINCT FROM s THEN RAISE EXCEPTION 'Business application is unavailable' USING ERRCODE='42501';END IF;b:=v.id;
 END IF;
 SELECT * INTO a FROM public.brandsub_provider_applications WHERE business_id=b FOR UPDATE;
 IF a.review_status='approved' OR a.moderation_status<>'normal' THEN RAISE EXCEPTION 'This application cannot be edited' USING ERRCODE='42501';END IF;
 UPDATE public.brandsub_provider_applications SET review_status='pending_review',contact_name=btrim(p_details->>'contact_name'),contact_phone=p_details->>'contact_phone',
 contact_email=lower(btrim(p_details->>'contact_email')),business_address=btrim(p_details->>'business_address'),description=btrim(p_details->>'description'),
 terms_version='provider-declaration-v1',completed_at=now(),reviewed_at=NULL,reviewed_by=NULL,review_reason=NULL,updated_at=now() WHERE business_id=b;
 INSERT INTO public.brandsub_application_requests(owner_id,request_id,request,business_id) VALUES(u,p_request_id,request,b);
 INSERT INTO public.brandsub_platform_audit(actor_id,business_id,action,reason,details) VALUES(u,b,'application_submit','Provider application submitted',jsonb_build_object('terms_version','provider-declaration-v1'));
 RETURN jsonb_build_object('success',true,'business_id',b,'already_processed',false);
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_provider_insert_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$BEGIN NEW.status:='pending';RETURN NEW;END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_provider_status_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE a public.brandsub_provider_applications%ROWTYPE;
BEGIN
 SELECT * INTO a FROM public.brandsub_provider_applications WHERE business_id=NEW.id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Provider application is required' USING ERRCODE='42501';END IF;
 IF a.moderation_status='blocked' THEN NEW.status:='disabled';
 ELSIF a.moderation_status='suspended' THEN NEW.status:='suspended';
 ELSIF NEW.status='active' AND (a.review_status<>'approved' OR (NOT a.legacy_approved AND NOT EXISTS(
   SELECT 1 FROM public.brandsub_platform_checkouts c JOIN public.business_payments p ON p.id=c.payment_id
   WHERE p.business_id=NEW.id AND p.status='verified' AND c.verified_live_at IS NOT NULL AND c.applied_at IS NOT NULL))) THEN
   RAISE EXCEPTION 'Admin approval and verified live payment are required' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_public_app_theme(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_theme text; v_directory jsonb;
begin
  v_directory := to_jsonb(public.brandsub_list_public_providers());
  if jsonb_typeof(v_directory) is distinct from 'array' then
    raise exception 'Provider directory unavailable' using errcode = '42501';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(v_directory) as item
    where item ->> 'business_id' = p_business_id::text
  ) then
    raise exception 'Provider unavailable' using errcode = '42501';
  end if;
  select theme_code into v_theme from public.brandsub_business_app_themes where business_id = p_business_id;
  return jsonb_build_object('business_id', p_business_id, 'theme_code', coalesce(v_theme, 'brandsub'));
end;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_push_claim()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_rows jsonb;
BEGIN
 PERFORM brandsub_notify.backend_check();
 -- Expired or no longer authorized devices must not receive a queued message.
 UPDATE brandsub_notify.jobs j SET state='skipped',result_code='recipient_unavailable',lease_id=NULL,lease_until=NULL
 WHERE j.state IN ('pending','retry','leased') AND (j.state<>'leased' OR j.lease_until<now()) AND (
 j.created_at<now()-interval '7 days' OR j.attempts>=5 OR NOT EXISTS(
 SELECT 1 FROM brandsub_notify.devices d JOIN public.brandsub_customer_accounts c ON c.id=d.customer_id
 JOIN public.businesses b ON b.id=d.business_id JOIN auth.sessions s ON s.id=d.session_id AND s.user_id=d.user_id
 JOIN brandsub_notify.receipts r ON r.message_id=j.message_id AND r.customer_id=c.id
 JOIN brandsub_notify.messages m ON m.id=j.message_id AND m.business_id=d.business_id
 WHERE d.installation_id=j.installation_id AND d.generation=j.device_generation AND d.enabled AND d.updated_at>now()-interval '90 days'
 AND c.user_id=d.user_id AND c.business_id=d.business_id AND c.account_status='active' AND b.status='active'
 AND EXISTS(SELECT 1 FROM public.business_subscriptions sub WHERE sub.business_id=b.id AND sub.status='active' AND sub.starts_at<=now() AND sub.expires_at>now())));
 WITH selected AS (
  SELECT id FROM brandsub_notify.jobs WHERE ((state IN ('pending','retry') AND due_at<=now()) OR (state='leased' AND lease_until<now()))
  ORDER BY due_at,id LIMIT 50 FOR UPDATE SKIP LOCKED
 ), claimed AS (
  UPDATE brandsub_notify.jobs j SET state='leased',attempts=attempts+1,lease_id=gen_random_uuid(),lease_until=now()+interval '2 minutes'
  FROM selected s WHERE s.id=j.id RETURNING j.*
 ) SELECT coalesce(jsonb_agg(jsonb_build_object('job_id',j.id,'lease_id',j.lease_id,'message_id',j.message_id,
 'token',d.token,'business_id',d.business_id,'business_name',b.business_name,'title',m.title,'body',m.body,'image_path',m.image_path,'push_preview',m.push_preview)),'[]') INTO v_rows
 FROM claimed j JOIN brandsub_notify.messages m ON m.id=j.message_id JOIN brandsub_notify.devices d ON d.installation_id=j.installation_id JOIN public.businesses b ON b.id=d.business_id;
 RETURN v_rows;
END $function$;

CREATE OR REPLACE FUNCTION public.brandsub_push_finish(p_job_id uuid, p_lease_id uuid, p_result text, p_code text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_job brandsub_notify.jobs%ROWTYPE;
BEGIN
 PERFORM brandsub_notify.backend_check();
 IF p_result NOT IN ('sent','retry','failed','unregistered') OR p_result IS NULL OR p_code !~ '^[a-z0-9_]{1,60}$' OR p_code IS NULL THEN RAISE EXCEPTION 'Invalid result'; END IF;
 SELECT * INTO v_job FROM brandsub_notify.jobs WHERE id=p_job_id AND state='leased' AND lease_id=p_lease_id FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE brandsub_notify.jobs SET state=CASE WHEN p_result='unregistered' THEN 'failed' WHEN p_result='retry' AND attempts>=5 THEN 'failed' ELSE p_result END,
 result_code=p_code,lease_id=NULL,lease_until=NULL,due_at=now()+make_interval(secs=>least(3600,30*(2^v_job.attempts)::integer)) WHERE id=p_job_id;
 IF p_result='unregistered' THEN UPDATE brandsub_notify.devices SET enabled=false WHERE installation_id=v_job.installation_id AND generation=v_job.device_generation; END IF;
 RETURN true;
END $function$;

CREATE OR REPLACE FUNCTION public.brandsub_reject_ledger_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  RAISE EXCEPTION
    'Ledger records cannot be changed or deleted'
    USING ERRCODE = '42501';
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_reject_owner_audit_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
BEGIN
  RAISE EXCEPTION 'Audit records cannot be changed'
    USING ERRCODE = '42501';
END;
$function$;

CREATE OR REPLACE FUNCTION public.brandsub_require_super_admin()
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$BEGIN
 IF auth.uid() IS NULL OR NOT public.is_brandsub_super_admin() THEN RAISE EXCEPTION 'Super Admin access required' USING ERRCODE='42501';END IF;
END;$function$;

CREATE OR REPLACE FUNCTION public.brandsub_smeplug_owner_test_context(p_business_id uuid, p_owner_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_result jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' OR p_owner_id IS NULL OR NOT EXISTS(
    SELECT 1 FROM public.businesses b WHERE b.id=p_business_id AND b.owner_id=p_owner_id AND b.status='active'
      AND EXISTS(SELECT 1 FROM public.business_subscriptions s WHERE s.business_id=b.id AND s.status='active' AND s.starts_at<=now() AND s.expires_at>now())) THEN
    RAISE EXCEPTION 'Active owner access required' USING ERRCODE='42501';
  END IF;
  SELECT jsonb_build_object('business_id',c.business_id,'provider_code',c.provider_code,
    'credential_id',c.id,'encrypted_token',c.encrypted_token,'encryption_iv',c.encryption_iv,'key_version',c.key_version)
    INTO v_result FROM public.brandsub_provider_credentials c
    WHERE c.business_id=p_business_id AND c.provider_code='smeplug';
  IF v_result IS NULL THEN RAISE EXCEPTION 'Save your SMEPlug API key first' USING ERRCODE='22023'; END IF;
  RETURN v_result;
END; $function$;

CREATE OR REPLACE FUNCTION public.brandsub_smeplug_owner_test_finish(p_business_id uuid, p_owner_id uuid, p_credential_id uuid, p_encrypted_token text, p_encryption_iv text, p_connected boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  -- Recheck ownership and subscription when recording the result.
  PERFORM public.brandsub_smeplug_owner_test_context(p_business_id,p_owner_id);
  IF p_connected IS NULL THEN RAISE EXCEPTION 'Missing connection result' USING ERRCODE='22023'; END IF;
  UPDATE public.brandsub_provider_credentials SET
    connection_status=CASE WHEN p_connected THEN 'connected' ELSE 'failed' END,
    last_tested_at=clock_timestamp(),updated_at=clock_timestamp()
    WHERE id=p_credential_id AND business_id=p_business_id AND provider_code='smeplug'
      AND key_version=1 AND encrypted_token=p_encrypted_token AND encryption_iv=p_encryption_iv;
  IF NOT FOUND THEN RAISE EXCEPTION 'Credentials changed; test the saved key again' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('success',true,'business_id',p_business_id,'provider_code','smeplug','connected',p_connected);
END; $function$;

CREATE OR REPLACE FUNCTION public.brandsub_sync_storefront_activation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  INSERT INTO public.brandsub_public_storefronts (
    business_id,
    is_published
  )
  VALUES (
    NEW.id,
    NEW.status = 'active'
  )
  ON CONFLICT (business_id)
  DO UPDATE SET
    is_published = EXCLUDED.is_published,
    updated_at = now();

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_pending_business(p_business_name text, p_business_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$BEGIN
 RAISE EXCEPTION 'Please use the updated provider registration form' USING ERRCODE='22023';END;$function$;

CREATE OR REPLACE FUNCTION public.finalize_verified_registration(p_payment_id uuid, p_reference text, p_amount_kobo bigint, p_currency text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_payment public.business_payments%ROWTYPE;
  v_activation jsonb;
BEGIN

  IF p_payment_id IS NULL
     OR p_reference IS NULL
     OR p_amount_kobo IS NULL
     OR p_currency IS NULL
  THEN
    RAISE EXCEPTION 'Missing payment verification details';
  END IF;

  -- Lock the payment to prevent concurrent processing.
  SELECT *
  INTO v_payment
  FROM public.business_payments
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found';
  END IF;

  IF v_payment.gateway <> 'paystack'
     OR v_payment.payment_type <> 'registration'
  THEN
    RAISE EXCEPTION 'Invalid payment type or gateway';
  END IF;

  -- Compare trusted Paystack verification results
  -- against the original saved checkout details.
  IF v_payment.payment_reference <> p_reference
     OR v_payment.amount_kobo <> p_amount_kobo
     OR v_payment.currency <> p_currency
  THEN
    RAISE EXCEPTION 'Payment verification mismatch';
  END IF;

  IF v_payment.status NOT IN ('pending', 'verified') THEN
    RAISE EXCEPTION 'Payment cannot be finalized';
  END IF;

  IF v_payment.duration_months IS NULL
     OR v_payment.duration_months NOT BETWEEN 1 AND 120
  THEN
    RAISE EXCEPTION 'Invalid subscription duration';
  END IF;

  -- Mark verified only once.
  IF v_payment.status = 'pending' THEN
    UPDATE public.business_payments
    SET
      status = 'verified',
      verified_at = now(),
      updated_at = now()
    WHERE id = p_payment_id;
  END IF;

  -- This call runs in the same database transaction.
  -- Any failure rolls back the payment status update.
  v_activation :=
    public.activate_verified_registration(p_payment_id);

  RETURN jsonb_build_object(
    'success', true,
    'payment_id', p_payment_id,
    'business_id', v_payment.business_id,
    'activation', v_activation
  );

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_brandsub_admin_businesses()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN

  -- Only BrandSub Super Admin can access
  IF auth.uid() IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.platform_admins
       WHERE user_id = auth.uid()
     )
  THEN
    RAISE EXCEPTION 'Super Admin access required'
      USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'business_name', b.business_name,
        'business_slug', b.business_slug,
        'status', b.status,
        'owner_id', b.owner_id,
        'created_at', b.created_at,
        'subscription_expires_at',
          (
            SELECT MAX(s.expires_at)
            FROM public.business_subscriptions s
            WHERE s.business_id = b.id
              AND s.status = 'active'
              AND s.starts_at <= now()
              AND s.expires_at > now()
          )
      )
      ORDER BY b.created_at DESC
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM (
    SELECT *
    FROM public.businesses
    ORDER BY created_at DESC
    LIMIT 100
  ) b;

  RETURN v_result;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_brandsub_admin_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_total bigint;
  v_pending bigint;
  v_active bigint;
  v_active_subscriptions bigint;
  v_verified_payments bigint;
  v_revenue bigint;
  v_plans jsonb;
BEGIN

  IF auth.uid() IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.platform_admins
       WHERE user_id = auth.uid()
     )
  THEN
    RAISE EXCEPTION 'Super Admin access required'
      USING ERRCODE = '42501';
  END IF;

  SELECT
    COUNT(*),
    COUNT(*) FILTER (WHERE status = 'pending'),
    COUNT(*) FILTER (WHERE status = 'active')
  INTO
    v_total,
    v_pending,
    v_active
  FROM public.businesses;

  SELECT COUNT(*)
  INTO v_active_subscriptions
  FROM public.business_subscriptions
  WHERE status = 'active'
    AND starts_at <= now()
    AND expires_at > now();

  SELECT
    COUNT(*),
    COALESCE(SUM(amount_kobo), 0)
  INTO
    v_verified_payments,
    v_revenue
  FROM public.business_payments
  WHERE status = 'verified';

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', id,
        'name', name,
        'code', code,
        'registration_price_kobo',
          registration_price_kobo,
        'renewal_price_kobo',
          renewal_price_kobo,
        'duration_months', duration_months,
        'is_active', is_active
      )
      ORDER BY created_at
    ),
    '[]'::jsonb
  )
  INTO v_plans
  FROM public.subscription_plans;

  RETURN jsonb_build_object(
    'total_businesses', v_total,
    'pending_businesses', v_pending,
    'active_businesses', v_active,
    'active_subscriptions', v_active_subscriptions,
    'verified_payments', v_verified_payments,
    'registration_revenue_kobo', v_revenue,
    'subscription_plans', v_plans
  );

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_brandsub_business_services(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN

  IF NOT public.brandsub_can_manage_services(
    p_business_id
  ) THEN
    RAISE EXCEPTION
      'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'service_code', v.service_code,
        'is_enabled', COALESCE(s.is_enabled, false)
      )
      ORDER BY v.sort_order
    ),
    '[]'::jsonb
  )
  INTO v_result
  FROM (
    VALUES
      ('data', 1),
      ('airtime', 2),
      ('cable', 3),
      ('electricity', 4)
  ) AS v(service_code, sort_order)
  LEFT JOIN public.brandsub_business_services s
    ON s.business_id = p_business_id
   AND s.service_code = v.service_code;

  RETURN v_result;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_brandsub_customer_account(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE

  v_user_id uuid;
  v_result jsonb;

BEGIN

  v_user_id := auth.uid();

  IF v_user_id IS NULL THEN
    RAISE EXCEPTION
      'Authentication required';
  END IF;

  SELECT jsonb_build_object(
    'id', c.id,
    'business_id', c.business_id,
    'user_id', c.user_id,
    'display_name', c.display_name,
    'account_status', c.account_status,
    'created_at', c.created_at
  )
  INTO v_result

  FROM public.brandsub_customer_accounts c

  WHERE c.business_id = p_business_id
    AND c.user_id = v_user_id;

  RETURN v_result;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_brandsub_owner_branding(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.owner_id = auth.uid()
      AND b.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.business_subscriptions s
        WHERE s.business_id = b.id
          AND s.status = 'active'
          AND s.starts_at <= now()
          AND s.expires_at > now()
      )
  ) THEN
    RAISE EXCEPTION
      'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'business_id', b.id,
    'display_name',
      COALESCE(br.display_name, b.business_name),
    'tagline',
      COALESCE(br.tagline, ''),
    'primary_color',
      COALESCE(br.primary_color, '#2563EB'),
    'secondary_color',
      COALESCE(br.secondary_color, '#0F172A')
  )
  INTO v_result
  FROM public.businesses b
  LEFT JOIN public.brandsub_business_branding br
    ON br.business_id = b.id
  WHERE b.id = p_business_id;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_brandsub_owner_data_plans(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.brandsub_can_manage_services(p_business_id) THEN
    RAISE EXCEPTION 'Active business owner access required' USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'id', p.id,
      'provider_code', p.provider_code,
      'provider_plan_id', p.provider_plan_id,
      'network_code', p.network_code,
      'plan_name', p.plan_name,
      'plan_type', p.plan_type,
      'validity', p.validity,
      'provider_price', p.provider_price,
      'selling_price', p.selling_price,
      'is_enabled', p.is_enabled,
      'provider_verified_at', p.provider_verified_at,
      'manual_confirmed_at', p.manual_confirmed_at,
      'catalog_source', p.catalog_source
    ) ORDER BY p.network_code, p.provider_code, p.plan_name), '[]'::jsonb)
  INTO v_result
  FROM public.brandsub_data_plans p
  WHERE p.business_id = p_business_id;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.get_brandsub_owner_overview(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required'
      USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'business_id', b.id,
    'business_name', b.business_name,
    'business_slug', b.business_slug,
    'business_status', b.status,
    'subscription_status', s.status,
    'subscription_started_at', s.starts_at,
    'subscription_expires_at', s.expires_at
  )
  INTO v_result

  FROM public.businesses b

  JOIN public.business_subscriptions s
    ON s.business_id = b.id

  WHERE b.id = p_business_id
    AND b.owner_id = auth.uid()
    AND b.status = 'active'
    AND s.status = 'active'
    AND s.starts_at <= now()
    AND s.expires_at > now()

  ORDER BY s.expires_at DESC
  LIMIT 1;

  IF v_result IS NULL THEN
    RAISE EXCEPTION
      'No accessible active business subscription'
      USING ERRCODE = '42501';
  END IF;

  RETURN v_result;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_brandsub_provider_connections(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN

  IF NOT public.brandsub_can_manage_services(
    p_business_id
  ) THEN
    RAISE EXCEPTION
      'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'provider_code', providers.provider_code,
        'has_credentials',
          (c.id IS NOT NULL),
        'connection_status',
          COALESCE(
            c.connection_status,
            'not_connected'
          ),
        'last_tested_at',
          c.last_tested_at,
        'updated_at',
          c.updated_at
      )
      ORDER BY providers.sort_order
    ),
    '[]'::jsonb
  )
  INTO v_result

  FROM (
    VALUES
      ('mkkdata', 1),
      ('smeplug', 2)
  ) AS providers(provider_code, sort_order)

  LEFT JOIN public.brandsub_provider_credentials c
    ON c.business_id = p_business_id
   AND c.provider_code = providers.provider_code;

  RETURN v_result;

END;
$function$;

CREATE OR REPLACE FUNCTION public.get_brandsub_provider_routes(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN

  -- Verify current user owns an active business
  -- with a valid subscription.

  IF NOT public.brandsub_can_manage_services(
    p_business_id
  ) THEN
    RAISE EXCEPTION
      'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'service_code', services.service_code,
        'provider_code', routes.provider_code
      )
      ORDER BY services.sort_order
    ),
    '[]'::jsonb
  )
  INTO v_result

  FROM (
    VALUES
      ('data', 1),
      ('airtime', 2),
      ('cable', 3),
      ('electricity', 4)
  ) AS services(service_code, sort_order)

  LEFT JOIN
    public.brandsub_business_provider_routes routes
    ON routes.business_id = p_business_id
    AND routes.service_code =
      services.service_code;

  RETURN v_result;

END;
$function$;

CREATE OR REPLACE FUNCTION public.is_brandsub_super_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT
    auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.platform_admins
      WHERE user_id = auth.uid()
    );
$function$;

CREATE OR REPLACE FUNCTION public.manage_brandsub_manual_data_plan(p_business_id uuid, p_action text, p_plan_id uuid DEFAULT NULL::uuid, p_provider_code text DEFAULT NULL::text, p_network_code text DEFAULT NULL::text, p_provider_plan_id text DEFAULT NULL::text, p_plan_name text DEFAULT NULL::text, p_plan_type text DEFAULT NULL::text, p_validity text DEFAULT NULL::text, p_provider_price numeric DEFAULT NULL::numeric, p_selling_price numeric DEFAULT NULL::numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_id uuid;
  v_existing public.brandsub_data_plans%ROWTYPE;
BEGIN
  IF NOT public.brandsub_can_manage_services(p_business_id) THEN
    RAISE EXCEPTION 'Active business owner access required' USING ERRCODE = '42501';
  END IF;

  IF p_action IN ('delete', 'confirm') THEN
    IF p_plan_id IS NULL THEN
      RAISE EXCEPTION 'Plan ID is required';
    END IF;

    SELECT * INTO v_existing
    FROM public.brandsub_data_plans
    WHERE business_id = p_business_id AND id = p_plan_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Data plan not found';
    END IF;

    IF p_action = 'delete' THEN
      IF v_existing.is_enabled THEN
        RAISE EXCEPTION 'Disable this plan before deleting it';
      END IF;
      DELETE FROM public.brandsub_data_plans
      WHERE business_id = p_business_id AND id = p_plan_id;
      RETURN jsonb_build_object('success', true, 'action', p_action, 'plan_id', p_plan_id);
    END IF;

    -- Confirmation is the BUSINESS OWNER'S attestation, not provider API verification.
    IF v_existing.catalog_source <> 'manual' THEN
      RAISE EXCEPTION 'Edit this reference plan first to manage it manually';
    END IF;
    IF v_existing.provider_price IS NULL OR v_existing.provider_price <= 0
       OR v_existing.selling_price IS NULL OR v_existing.selling_price < v_existing.provider_price THEN
      RAISE EXCEPTION 'A valid provider cost and selling price are required';
    END IF;

    UPDATE public.brandsub_data_plans
    SET manual_confirmed_at = now(), updated_at = now()
    WHERE business_id = p_business_id AND id = p_plan_id;

    RETURN jsonb_build_object('success', true, 'action', p_action, 'plan_id', p_plan_id);
  END IF;

  IF p_action NOT IN ('create', 'update') OR p_action IS NULL THEN
    RAISE EXCEPTION 'Invalid plan action';
  END IF;

  IF p_provider_code IS NULL OR p_provider_code NOT IN ('mkkdata', 'smeplug') THEN
    RAISE EXCEPTION 'Invalid provider';
  END IF;
  IF p_network_code IS NULL OR p_network_code NOT IN ('mtn', 'airtel', 'glo', '9mobile') THEN
    RAISE EXCEPTION 'Invalid network';
  END IF;
  IF p_provider_plan_id IS NULL OR length(btrim(p_provider_plan_id)) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'Plan ID must be 1 to 120 characters';
  END IF;
  IF p_plan_name IS NULL OR length(btrim(p_plan_name)) NOT BETWEEN 1 AND 160 THEN
    RAISE EXCEPTION 'Plan name must be 1 to 160 characters';
  END IF;
  IF p_plan_type IS NULL OR length(btrim(p_plan_type)) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'Plan type must be 1 to 80 characters';
  END IF;
  IF p_validity IS NULL OR length(btrim(p_validity)) NOT BETWEEN 1 AND 80 THEN
    RAISE EXCEPTION 'Validity must be 1 to 80 characters';
  END IF;
  IF p_provider_price IS NULL OR p_provider_price <= 0 OR p_provider_price > 9999999999.99 THEN
    RAISE EXCEPTION 'Invalid provider price';
  END IF;
  IF p_selling_price IS NULL OR p_selling_price < p_provider_price
     OR p_selling_price > 9999999999.99 THEN
    RAISE EXCEPTION 'Selling price cannot be lower than provider cost';
  END IF;

  IF p_action = 'create' THEN
    INSERT INTO public.brandsub_data_plans (
      business_id, provider_code, network_code, provider_plan_id,
      plan_name, plan_type, validity, provider_price, selling_price,
      is_enabled, catalog_source, provider_verified_at, manual_confirmed_at
    ) VALUES (
      p_business_id, p_provider_code, p_network_code, btrim(p_provider_plan_id),
      btrim(p_plan_name), btrim(p_plan_type), btrim(p_validity),
      p_provider_price, p_selling_price, false, 'manual', NULL, NULL
    ) RETURNING id INTO v_id;
  ELSE
    IF p_plan_id IS NULL THEN
      RAISE EXCEPTION 'Plan ID is required';
    END IF;
    SELECT * INTO v_existing
    FROM public.brandsub_data_plans
    WHERE business_id = p_business_id AND id = p_plan_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Data plan not found';
    END IF;

    -- Editing reference/provider data explicitly converts it to owner-maintained
    -- data and resets all past confirmations. It cannot stay enabled automatically.
    UPDATE public.brandsub_data_plans
    SET provider_code = p_provider_code,
        network_code = p_network_code,
        provider_plan_id = btrim(p_provider_plan_id),
        plan_name = btrim(p_plan_name),
        plan_type = btrim(p_plan_type),
        validity = btrim(p_validity),
        provider_price = p_provider_price,
        selling_price = p_selling_price,
        catalog_source = 'manual',
        provider_verified_at = NULL,
        manual_confirmed_at = NULL,
        is_enabled = false,
        updated_at = now()
    WHERE business_id = p_business_id AND id = p_plan_id
    RETURNING id INTO v_id;
  END IF;

  RETURN jsonb_build_object('success', true, 'action', p_action, 'plan_id', v_id);
END;
$function$;

CREATE OR REPLACE FUNCTION public.prepare_registration_payment(p_business_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$BEGIN
 PERFORM public.brandsub_backend_auth_check();
 RAISE EXCEPTION 'Refresh the provider portal to use approved Paystack Live billing' USING ERRCODE='22023';
END;$function$;

CREATE OR REPLACE FUNCTION public.save_brandsub_business_service(p_business_id uuid, p_service_code text, p_is_enabled boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

  IF p_service_code IS NULL
     OR p_service_code NOT IN (
       'data',
       'airtime',
       'cable',
       'electricity'
     )
     OR p_is_enabled IS NULL
  THEN
    RAISE EXCEPTION 'Invalid service settings';
  END IF;

  IF NOT public.brandsub_can_manage_services(
    p_business_id
  ) THEN
    RAISE EXCEPTION
      'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.brandsub_business_services (
    business_id,
    service_code,
    is_enabled
  )
  VALUES (
    p_business_id,
    p_service_code,
    p_is_enabled
  )
  ON CONFLICT (business_id, service_code)
  DO UPDATE SET
    is_enabled = EXCLUDED.is_enabled,
    updated_at = now();

  RETURN jsonb_build_object(
    'service_code', p_service_code,
    'is_enabled', p_is_enabled,
    'success', true
  );

END;
$function$;

CREATE OR REPLACE FUNCTION public.save_brandsub_data_plan_pricing(p_business_id uuid, p_plan_id uuid, p_selling_price numeric, p_is_enabled boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE v_plan public.brandsub_data_plans%ROWTYPE;
BEGIN
  IF NOT public.brandsub_can_manage_services(p_business_id) THEN
    RAISE EXCEPTION 'Active business owner access required' USING ERRCODE = '42501';
  END IF;
  IF p_selling_price IS NULL OR p_selling_price <= 0 OR p_selling_price > 9999999999.99 THEN
    RAISE EXCEPTION 'Invalid selling price';
  END IF;
  IF p_is_enabled IS NULL THEN
    RAISE EXCEPTION 'Plan status is required';
  END IF;

  SELECT * INTO v_plan FROM public.brandsub_data_plans
  WHERE business_id = p_business_id AND id = p_plan_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data plan not found' USING ERRCODE = '42501';
  END IF;

  IF p_is_enabled AND (
    v_plan.provider_price IS NULL OR
    (v_plan.provider_verified_at IS NULL AND
      NOT (v_plan.catalog_source = 'manual' AND v_plan.manual_confirmed_at IS NOT NULL))
  ) THEN
    RAISE EXCEPTION 'Confirm manual provider cost before enabling';
  END IF;
  IF p_is_enabled AND p_selling_price < v_plan.provider_price THEN
    RAISE EXCEPTION 'Selling price cannot be below provider cost';
  END IF;

  UPDATE public.brandsub_data_plans
  SET selling_price = p_selling_price,
      is_enabled = p_is_enabled,
      updated_at = now()
  WHERE business_id = p_business_id AND id = p_plan_id;

  RETURN jsonb_build_object('success', true, 'plan_id', p_plan_id,
    'selling_price', p_selling_price, 'is_enabled', p_is_enabled);
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_brandsub_owner_branding(p_business_id uuid, p_display_name text, p_tagline text, p_primary_color text, p_secondary_color text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN

  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.owner_id = auth.uid()
      AND b.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.business_subscriptions s
        WHERE s.business_id = b.id
          AND s.status = 'active'
          AND s.starts_at <= now()
          AND s.expires_at > now()
      )
  ) THEN
    RAISE EXCEPTION
      'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  IF p_display_name IS NULL
     OR char_length(trim(p_display_name))
        NOT BETWEEN 3 AND 80
     OR p_tagline IS NULL
     OR char_length(p_tagline) > 160
     OR p_primary_color IS NULL
     OR p_primary_color !~ '^#[0-9A-Fa-f]{6}$'
     OR p_secondary_color IS NULL
     OR p_secondary_color !~ '^#[0-9A-Fa-f]{6}$'
  THEN
    RAISE EXCEPTION 'Invalid branding settings';
  END IF;

  INSERT INTO public.brandsub_business_branding (
    business_id,
    display_name,
    tagline,
    primary_color,
    secondary_color
  )
  VALUES (
    p_business_id,
    trim(p_display_name),
    trim(p_tagline),
    upper(p_primary_color),
    upper(p_secondary_color)
  )
  ON CONFLICT (business_id)
  DO UPDATE SET
    display_name = EXCLUDED.display_name,
    tagline = EXCLUDED.tagline,
    primary_color = EXCLUDED.primary_color,
    secondary_color = EXCLUDED.secondary_color,
    updated_at = now();

  SELECT jsonb_build_object(
    'business_id', br.business_id,
    'display_name', br.display_name,
    'tagline', br.tagline,
    'primary_color', br.primary_color,
    'secondary_color', br.secondary_color
  )
  INTO v_result
  FROM public.brandsub_business_branding br
  WHERE br.business_id = p_business_id;

  RETURN v_result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.save_brandsub_owner_logo(p_business_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_path text;
BEGIN

  v_path := p_business_id::text || '/logo';

  IF NOT public.brandsub_can_manage_logo(v_path)
  THEN
    RAISE EXCEPTION
      'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  -- Confirm that the logo exists in Storage.
  IF NOT EXISTS (
    SELECT 1
    FROM storage.objects o
    WHERE o.bucket_id = 'brandsub-logos'
      AND o.name = v_path
  ) THEN
    RAISE EXCEPTION
      'Upload the logo before saving it';
  END IF;

  INSERT INTO public.brandsub_business_branding (
    business_id,
    display_name,
    logo_path
  )
  SELECT
    b.id,
    b.business_name,
    v_path
  FROM public.businesses b
  WHERE b.id = p_business_id

  ON CONFLICT (business_id)
  DO UPDATE SET
    logo_path = EXCLUDED.logo_path,
    updated_at = now();

  RETURN jsonb_build_object(
    'business_id', p_business_id,
    'logo_path', v_path,
    'success', true
  );

END;
$function$;

CREATE OR REPLACE FUNCTION public.save_brandsub_provider_route(p_business_id uuid, p_service_code text, p_provider_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN

  -- Validate service

  IF p_service_code IS NULL
     OR p_service_code NOT IN (
       'data',
       'airtime',
       'cable',
       'electricity'
     )
  THEN
    RAISE EXCEPTION
      'Invalid service code';
  END IF;

  -- Provider can be NULL to clear the route.

  IF p_provider_code IS NOT NULL
     AND p_provider_code NOT IN (
       'mkkdata',
       'smeplug'
     )
  THEN
    RAISE EXCEPTION
      'Invalid provider code';
  END IF;

  -- Verify business owner and subscription.

  IF NOT public.brandsub_can_manage_services(
    p_business_id
  ) THEN
    RAISE EXCEPTION
      'Active business owner access required'
      USING ERRCODE = '42501';
  END IF;

  -- Clear provider preference if NULL.

  IF p_provider_code IS NULL THEN

    DELETE FROM
      public.brandsub_business_provider_routes

    WHERE business_id = p_business_id
      AND service_code = p_service_code;

  ELSE

    INSERT INTO
      public.brandsub_business_provider_routes (
        business_id,
        service_code,
        provider_code
      )
    VALUES (
      p_business_id,
      p_service_code,
      p_provider_code
    )

    ON CONFLICT (
      business_id,
      service_code
    )

    DO UPDATE SET
      provider_code = EXCLUDED.provider_code,
      updated_at = now();

  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'business_id', p_business_id,
    'service_code', p_service_code,
    'provider_code', p_provider_code
  );

END;
$function$;

-- TRIGGERS
CREATE TRIGGER brandsub_wallet_ledger_immutable BEFORE DELETE OR UPDATE ON public.brandsub_wallet_ledger FOR EACH ROW EXECUTE FUNCTION brandsub_reject_ledger_changes();
CREATE TRIGGER brandsub_wallet_ledger_no_truncate BEFORE TRUNCATE ON public.brandsub_wallet_ledger FOR EACH STATEMENT EXECUTE FUNCTION brandsub_reject_ledger_changes();
CREATE TRIGGER brandsub_auto_publish_storefront AFTER INSERT OR UPDATE OF status ON public.businesses FOR EACH ROW EXECUTE FUNCTION brandsub_sync_storefront_activation();
CREATE TRIGGER brandsub_guard_wallet_ledger_insert_trigger BEFORE INSERT ON public.brandsub_wallet_ledger FOR EACH ROW EXECUTE FUNCTION brandsub_guard_wallet_ledger_insert();
CREATE TRIGGER brandsub_funding_bank_policy BEFORE INSERT ON public.brandsub_billstack_virtual_accounts FOR EACH ROW EXECUTE FUNCTION brandsub_enforce_funding_bank();
CREATE TRIGGER brandsub_owner_actions_immutable BEFORE DELETE OR UPDATE OR TRUNCATE ON public.brandsub_owner_actions FOR EACH STATEMENT EXECUTE FUNCTION brandsub_reject_owner_audit_changes();
CREATE TRIGGER brandsub_resolutions_immutable BEFORE DELETE OR UPDATE OR TRUNCATE ON public.brandsub_purchase_resolutions FOR EACH STATEMENT EXECUTE FUNCTION brandsub_reject_owner_audit_changes();
CREATE TRIGGER brandsub_platform_audit_immutable BEFORE DELETE OR UPDATE OR TRUNCATE ON public.brandsub_platform_audit FOR EACH STATEMENT EXECUTE FUNCTION brandsub_platform_audit_immutable();
CREATE TRIGGER brandsub_provider_application_seed AFTER INSERT ON public.businesses FOR EACH ROW EXECUTE FUNCTION brandsub_provider_application_seed();
CREATE TRIGGER brandsub_provider_status_guard BEFORE UPDATE OF status ON public.businesses FOR EACH ROW EXECUTE FUNCTION brandsub_provider_status_guard();
CREATE TRIGGER brandsub_provider_insert_guard BEFORE INSERT ON public.businesses FOR EACH ROW EXECUTE FUNCTION brandsub_provider_insert_guard();

-- POLICIES
create policy "brandsub_customer_read_own" on public."brandsub_customer_accounts" as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "members_read_own_membership" on public."business_members" as permissive for select to authenticated using ((user_id = ( SELECT auth.uid() AS uid)));
create policy "read_own_business_subscriptions" on public."business_subscriptions" as permissive for select to authenticated using ((EXISTS ( SELECT 1
   FROM businesses b
  WHERE (b.id = business_subscriptions.business_id))));
create policy "businesses_read_own" on public."businesses" as permissive for select to authenticated using (((owner_id = ( SELECT auth.uid() AS uid)) OR (EXISTS ( SELECT 1
   FROM business_members bm
  WHERE ((bm.business_id = businesses.id) AND (bm.user_id = ( SELECT auth.uid() AS uid)))))));
create policy "read_active_subscription_plans" on public."subscription_plans" as permissive for select to anon,authenticated using ((is_active = true));

-- GRANTS ON FUNCTIONS (non-default)
-- public.brandsub_owner_paystack_status(p_business_id uuid): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_owner_data_purchase_settings_get(p_business_id uuid): postgres=X/postgres authenticated=X/postgres service_role=X/postgres
-- public.brandsub_owner_data_purchase_settings_save(p_business_id uuid, p_data_enabled boolean, p_expected_provider_code text): postgres=X/postgres authenticated=X/postgres service_role=X/postgres
-- public.brandsub_can_manage_services(p_business_id uuid): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.get_brandsub_business_services(p_business_id uuid): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.save_brandsub_business_service(p_business_id uuid, p_service_code text, p_is_enabled boolean): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.brandsub_contact_phone_normalize(p_value text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_owner_airtime_settings_get(p_business_id uuid): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.brandsub_customer_username_available(p_username text): postgres=X/postgres service_role=X/postgres anon=X/postgres authenticated=X/postgres
-- public.brandsub_owner_funding_banks_get(p_business_id uuid): postgres=X/postgres authenticated=X/postgres service_role=X/postgres
-- public.brandsub_owner_funding_banks_save(p_business_id uuid, p_allowed_banks text[]): postgres=X/postgres authenticated=X/postgres service_role=X/postgres
-- public.create_pending_business(p_business_name text, p_business_slug text): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.prepare_registration_payment(p_business_id uuid, p_user_id uuid): postgres=X/postgres service_role=X/postgres
-- public.activate_verified_registration(p_payment_id uuid): postgres=X/postgres service_role=X/postgres
-- public.is_brandsub_super_admin(): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.finalize_verified_registration(p_payment_id uuid, p_reference text, p_amount_kobo bigint, p_currency text): postgres=X/postgres service_role=X/postgres
-- public.get_brandsub_admin_overview(): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.get_brandsub_admin_businesses(): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.get_brandsub_owner_overview(p_business_id uuid): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.get_brandsub_owner_branding(p_business_id uuid): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.save_brandsub_owner_branding(p_business_id uuid, p_display_name text, p_tagline text, p_primary_color text, p_secondary_color text): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.brandsub_can_manage_logo(p_object_name text): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.save_brandsub_owner_logo(p_business_id uuid): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.get_brandsub_provider_routes(p_business_id uuid): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.save_brandsub_provider_route(p_business_id uuid, p_service_code text, p_provider_code text): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.get_brandsub_provider_connections(p_business_id uuid): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.manage_brandsub_manual_data_plan(p_business_id uuid, p_action text, p_plan_id uuid, p_provider_code text, p_network_code text, p_provider_plan_id text, p_plan_name text, p_plan_type text, p_validity text, p_provider_price numeric, p_selling_price numeric): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.get_brandsub_owner_data_plans(p_business_id uuid): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.save_brandsub_data_plan_pricing(p_business_id uuid, p_plan_id uuid, p_selling_price numeric, p_is_enabled boolean): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.brandsub_customer_join(p_business_id uuid, p_display_name text): postgres=X/postgres authenticated=X/postgres service_role=X/postgres
-- public.get_brandsub_customer_account(p_business_id uuid): postgres=X/postgres authenticated=X/postgres service_role=X/postgres
-- public.brandsub_can_read_published_logo(p_path text): postgres=X/postgres anon=X/postgres authenticated=X/postgres service_role=X/postgres
-- public.brandsub_customer_finish_registration(p_business_id uuid, p_display_name text, p_username text, p_phone_number text): postgres=X/postgres authenticated=X/postgres service_role=X/postgres
-- public.brandsub_list_public_providers(p_search text): postgres=X/postgres anon=X/postgres authenticated=X/postgres service_role=X/postgres
-- public.brandsub_paystack_connect_save(p_business_id uuid, p_owner_id uuid, p_encrypted_secret text, p_iv text, p_digest text): postgres=X/postgres
-- public.brandsub_customer_wallet_setup(p_business_id uuid): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_reject_ledger_changes(): postgres=X/postgres
-- public.brandsub_paystack_owner_eligible(p_business_id uuid, p_owner_id uuid): postgres=X/postgres
-- public.brandsub_customer_wallet_overview(p_business_id uuid): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_sync_storefront_activation(): postgres=X/postgres
-- public.brandsub_paystack_connect_begin(p_business_id uuid, p_owner_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_billstack_connect_begin(p_business_id uuid, p_owner_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_paystack_connect_save_v2(p_business_id uuid, p_owner_id uuid, p_mode text, p_encrypted_secret text, p_iv text, p_digest text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_flutterwave_owner_eligible(p_business_id uuid, p_owner_id uuid): postgres=X/postgres
-- public.brandsub_flutterwave_connect_begin(p_business_id uuid, p_owner_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_flutterwave_connect_save(p_business_id uuid, p_owner_id uuid, p_mode text, p_encrypted_secret text, p_iv text, p_digest text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_owner_flutterwave_status(p_business_id uuid): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_flutterwave_funding_credit(p_funding_id uuid, p_transaction_id bigint, p_tx_ref text, p_amount_kobo bigint, p_currency text, p_mode text, p_payment_status text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_flutterwave_funding_prepare(p_business_id uuid, p_user_id uuid, p_request_id uuid, p_amount_kobo bigint): postgres=X/postgres service_role=X/postgres
-- public.brandsub_flutterwave_verification_context(p_funding_id uuid, p_user_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_owner_flutterwave_webhook_setup(p_business_id uuid): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_flutterwave_webhook_context(p_business_id uuid, p_secret_hash text, p_tx_ref text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_billstack_owner_eligible(p_business_id uuid, p_owner_id uuid): postgres=X/postgres
-- public.brandsub_flutterwave_return_context(p_funding_id uuid, p_tx_ref text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_billstack_connect_save(p_business_id uuid, p_owner_id uuid, p_credential_id uuid, p_encrypted_secret text, p_iv text, p_digest text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_billstack_account_review(p_virtual_account_id uuid, p_user_id uuid, p_provision_token uuid, p_reason text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_owner_billstack_status(p_business_id uuid): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_billstack_account_prepare(p_business_id uuid, p_user_id uuid, p_bank text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_billstack_account_save(p_virtual_account_id uuid, p_user_id uuid, p_provision_token uuid, p_request_reference text, p_credential_id uuid, p_bank_code text, p_provider_reference text, p_account_number text, p_account_name text, p_bank_name text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_billstack_webhook_context(p_business_id uuid, p_merchant_reference text, p_account_number text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_billstack_event_record(p_business_id uuid, p_virtual_account_id uuid, p_transaction_reference text, p_merchant_reference text, p_interbank_reference text, p_account_number text, p_reported_amount text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_billstack_verification_context(p_event_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_billstack_verification_save(p_event_id uuid, p_session_id text, p_provider_reference text, p_account_number text, p_bank_code text, p_amount_text text, p_payment_status text, p_is_settled boolean): postgres=X/postgres service_role=X/postgres
-- public.brandsub_billstack_payment_credit(p_event_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_billstack_jobs_claim(p_limit integer): postgres=X/postgres service_role=X/postgres
-- public.brandsub_billstack_job_finish(p_event_id uuid, p_processing_token uuid, p_result text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_customer_profile(p_business_id uuid): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_customer_profile_update(p_business_id uuid, p_display_name text, p_phone_number text): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_backend_auth_check(): postgres=X/postgres service_role=X/postgres
-- public.brandsub_customer_billstack_accounts(p_business_id uuid): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_customer_wallet_history(p_business_id uuid, p_offset integer, p_limit integer): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_customer_pin_status(p_business_id uuid): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_customer_pin_save(p_business_id uuid, p_new_pin text, p_current_pin text): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_pin_reset_gate(p_user_id uuid, p_business_id uuid, p_action text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_pin_reset_apply(p_user_id uuid, p_business_id uuid, p_verified_email text, p_new_pin text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_guard_wallet_ledger_insert(): postgres=X/postgres
-- public.brandsub_data_purchase_begin(p_user_id uuid, p_business_id uuid, p_plan_id uuid, p_phone_number text, p_pin text, p_client_request_id uuid, p_expected_amount_kobo bigint): postgres=X/postgres service_role=X/postgres
-- public.brandsub_customer_login_provider(): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_customer_data_purchase_status(p_business_id uuid, p_client_request_id uuid): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_owner_app_theme_get(p_business_id uuid): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.brandsub_public_app_theme(p_business_id uuid): postgres=X/postgres service_role=X/postgres anon=X/postgres authenticated=X/postgres
-- public.brandsub_data_setup_snapshot(p_business_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_customer_login_identity(p_identifier text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_customer_login_gate(p_bucket_key text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_owner_contacts_get(p_business_id uuid): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.brandsub_owner_contacts_save(p_business_id uuid, p_whatsapp_number text, p_phone_number text, p_support_email text): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.brandsub_customer_provider_contacts(p_business_id uuid): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.brandsub_owner_app_theme_save(p_business_id uuid, p_theme_code text): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.brandsub_enforce_funding_bank(): postgres=X/postgres service_role=X/postgres
-- public.brandsub_data_purchase_claim(p_purchase_id uuid, p_user_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_data_purchase_finish(p_purchase_id uuid, p_processing_token uuid, p_result text, p_result_code text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_data_purchase_preflight(p_user_id uuid, p_business_id uuid, p_plan_id uuid, p_client_request_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_smeplug_owner_test_context(p_business_id uuid, p_owner_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_smeplug_owner_test_finish(p_business_id uuid, p_owner_id uuid, p_credential_id uuid, p_encrypted_token text, p_encryption_iv text, p_connected boolean): postgres=X/postgres service_role=X/postgres
-- public.brandsub_airtime_setup_snapshot(p_business_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_owner_airtime_settings_save(p_business_id uuid, p_is_enabled boolean, p_min_naira integer, p_max_naira integer, p_expected_provider_code text): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.brandsub_customer_airtime_settings(p_business_id uuid): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.brandsub_customer_airtime_purchase_status(p_business_id uuid, p_client_request_id uuid): postgres=X/postgres service_role=X/postgres authenticated=X/postgres
-- public.brandsub_airtime_purchase_preflight(p_user_id uuid, p_business_id uuid, p_client_request_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_airtime_purchase_begin(p_user_id uuid, p_business_id uuid, p_network_code text, p_phone_number text, p_pin text, p_client_request_id uuid, p_amount_kobo bigint): postgres=X/postgres service_role=X/postgres
-- public.brandsub_platform_save_checkout(p_payment_id uuid, p_claim_token uuid, p_url text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_airtime_purchase_claim(p_purchase_id uuid, p_user_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_airtime_purchase_finish(p_purchase_id uuid, p_processing_token uuid, p_result text, p_result_code text, p_provider_cost_kobo bigint): postgres=X/postgres service_role=X/postgres
-- public.brandsub_reject_owner_audit_changes(): =X/postgres postgres=X/postgres anon=X/postgres authenticated=X/postgres service_role=X/postgres
-- public.brandsub_effective_data_price(p_business_id uuid, p_customer_id uuid, p_plan_id uuid, p_default numeric): postgres=X/postgres
-- public.brandsub_owner_manage(p_business_id uuid, p_request_id uuid, p_action text, p_payload jsonb): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_customer_catalog(p_business_id uuid): postgres=X/postgres authenticated=X/postgres service_role=X/postgres
-- public.brandsub_data_purchase_begin_v2(p_user_id uuid, p_business_id uuid, p_plan_id uuid, p_phone_number text, p_pin text, p_client_request_id uuid, p_expected_amount_kobo bigint): postgres=X/postgres service_role=X/postgres
-- public.brandsub_owner_customers(p_business_id uuid, p_search text, p_offset integer): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_owner_transactions(p_business_id uuid, p_status text, p_customer_id uuid, p_offset integer): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_customer_purchase_history(p_business_id uuid, p_offset integer): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_require_super_admin(): postgres=X/postgres
-- public.brandsub_platform_audit_immutable(): postgres=X/postgres
-- brandsub_notify.backend_check(): postgres=X/postgres
-- public.brandsub_admin_action(p_request_id uuid, p_action text, p_business_id uuid, p_payload jsonb, p_reason text): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_platform_apply_payment(p_payment_id uuid): postgres=X/postgres
-- public.brandsub_provider_insert_guard(): postgres=X/postgres
-- public.brandsub_notification_sent(p_business_id uuid): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_notification_inbox(p_business_id uuid, p_offset integer): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_push_claim(): postgres=X/postgres service_role=X/postgres
-- public.brandsub_notification_send_rich(p_business_id uuid, p_request_id uuid, p_title text, p_body text, p_customer_id uuid, p_image_path text): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_admin_providers(p_search text, p_filter text, p_offset integer): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_admin_snapshot(): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_admin_transactions(p_kind text, p_business_id uuid, p_status text, p_offset integer, p_from timestamp with time zone, p_to timestamp with time zone): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_owner_billing_context(p_business_id uuid): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_platform_claim_checkout(p_payment_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_platform_finalize_payment(p_payment_id uuid, p_reference text, p_amount_kobo bigint, p_currency text, p_domain text, p_provider_transaction_id text, p_payer_email text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_platform_payment_context(p_payment_id uuid, p_reference text, p_user_id uuid): postgres=X/postgres service_role=X/postgres
-- public.brandsub_platform_prepare_checkout(p_business_id uuid, p_user_id uuid, p_plan_id uuid, p_payment_type text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_provider_application_submit(p_request_id uuid, p_business_id uuid, p_details jsonb): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_provider_application_seed(): postgres=X/postgres
-- public.brandsub_provider_status_guard(): postgres=X/postgres
-- brandsub_notify.owner_check(p_business uuid): postgres=X/postgres
-- brandsub_notify.customer_check(p_business uuid): postgres=X/postgres
-- public.brandsub_notification_targets(p_business_id uuid, p_search text): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_notification_read(p_business_id uuid, p_message_id uuid): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_notification_send(p_business_id uuid, p_request_id uuid, p_title text, p_body text, p_customer_id uuid): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_notification_device(p_business_id uuid, p_installation_id uuid, p_token text, p_enabled boolean): postgres=X/postgres authenticated=X/postgres
-- public.brandsub_push_finish(p_job_id uuid, p_lease_id uuid, p_result text, p_code text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_notification_media_owner(p_name text): postgres=X/postgres anon=X/postgres authenticated=X/postgres
-- public.brandsub_customer_login_begin_v2(p_bucket_key text): postgres=X/postgres service_role=X/postgres
-- public.brandsub_customer_login_finish_v2(p_bucket_key text, p_lease_id uuid, p_outcome text): postgres=X/postgres service_role=X/postgres

-- CRON JOBS
-- brandsub-billstack-worker [* * * * *]: 
      SELECT net.http_post(
        url := (
          SELECT rtrim(decrypted_secret, '/')
          FROM vault.decrypted_secrets
          WHERE name = 'brandsub_project_url'
        ) || '/functions/v1/brandsub-billstack-worker',

        headers := jsonb_build_object(
          'Content-Type', '
-- brandsub-push-worker [* * * * *]: 
 SELECT net.http_post(
  url:='https://dkxsoeikkhoyqbjfxvce.supabase.co/functions/v1/brandsub-push-worker',
  headers:=jsonb_build_object('Content-Type','application/json','x-brandsub-push-worker',
   (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='brandsub_push_worker_token' 
