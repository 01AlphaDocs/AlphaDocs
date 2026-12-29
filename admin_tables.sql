-- Tabelas para funcionalidades do painel admin: Profissionais e Templates PDF

-- ══ professionals ══
CREATE TABLE IF NOT EXISTS professionals (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  nome text NOT NULL,
  email text NOT NULL,
  registro text DEFAULT '',
  uf text DEFAULT '',
  especialidade text DEFAULT '',
  telefone text DEFAULT '',
  paused boolean DEFAULT false,
  banned boolean DEFAULT false,
  doc_count integer DEFAULT 0,
  created_at timestamptz DEFAULT now(),
  updated_by text,
  UNIQUE(email)
);

ALTER TABLE professionals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "professionals_anon_read" ON professionals
  FOR SELECT TO anon USING (true);

CREATE POLICY "professionals_anon_insert" ON professionals
  FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "professionals_anon_update" ON professionals
  FOR UPDATE TO anon USING (true) WITH CHECK (true);

-- ══ pdf_templates ══
CREATE TABLE IF NOT EXISTS pdf_templates (
  id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
  tipo text NOT NULL,
  descricao text DEFAULT '',
  campos jsonb DEFAULT '[]'::jsonb,
  updated_at timestamptz DEFAULT now(),
  updated_by text,
  UNIQUE(tipo)
);

ALTER TABLE pdf_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pdf_templates_anon_read" ON pdf_templates
  FOR SELECT TO anon USING (true);

CREATE POLICY "pdf_templates_anon_insert" ON pdf_templates
  FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "pdf_templates_anon_update" ON pdf_templates
  FOR UPDATE TO anon USING (true) WITH CHECK (true);
