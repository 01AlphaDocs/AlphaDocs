-- ══════════════════════════════════════════════════════════════
-- MIGRATION: custom_modules + cupons tables
-- Run this in your Supabase SQL Editor (Dashboard → SQL → New Query)
-- ══════════════════════════════════════════════════════════════

-- Custom modules table
CREATE TABLE IF NOT EXISTS custom_modules (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  nome text NOT NULL,
  icone text DEFAULT '📦',
  cor text DEFAULT '#2563eb',
  descricao text DEFAULT '',
  categoria text DEFAULT 'outro',
  preco_creditos integer DEFAULT 1,
  status text DEFAULT 'rascunho' CHECK (status IN ('rascunho','ativo','inativo')),
  pdf_base_b64 text,
  paginas integer DEFAULT 1,
  campos jsonb DEFAULT '[]'::jsonb,
  coordenadas jsonb DEFAULT '[]'::jsonb,
  regras jsonb DEFAULT '{}'::jsonb,
  created_by text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE custom_modules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin_full_custom_modules" ON custom_modules
  FOR ALL USING (
    auth.uid() IN (SELECT user_id::uuid FROM admins)
  );

-- Cupons table
CREATE TABLE IF NOT EXISTS cupons (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  codigo text NOT NULL UNIQUE,
  creditos integer NOT NULL DEFAULT 5,
  usos integer DEFAULT 0,
  limite_usos integer DEFAULT 0,
  expira_em timestamptz,
  ativo boolean DEFAULT true,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE cupons ENABLE ROW LEVEL SECURITY;

-- Admins can manage cupons
CREATE POLICY "admin_full_cupons" ON cupons
  FOR ALL USING (
    auth.uid() IN (SELECT user_id::uuid FROM admins)
  );

-- Clients can read active cupons (to validate codes)
CREATE POLICY "client_read_cupons" ON cupons
  FOR SELECT USING (ativo = true);

-- Add target_email column to avisos for direct messaging
ALTER TABLE avisos ADD COLUMN IF NOT EXISTS target_email text;

-- Index for faster target_email queries
CREATE INDEX IF NOT EXISTS idx_avisos_target_email ON avisos(target_email) WHERE target_email IS NOT NULL;

COMMENT ON TABLE custom_modules IS 'Custom document modules created from admin panel';
COMMENT ON TABLE cupons IS 'Promotional coupon codes for free credits';
COMMENT ON COLUMN avisos.target_email IS 'If set, aviso is only shown to this specific user';
