-- Migration du schema TEST vers le schema de public-schema.sql.
-- Source de donnees inspectee : test-data-backup.txt (pg_dump, malgre l'extension .txt).
-- Ne recharge aucune donnee et ne supprime aucune ligne existante.
-- A executer uniquement sur le projet Supabase TEST, apres sauvegarde independante.
-- Requiert PostgreSQL 17+ (privilege MAINTAIN present dans le dump source).
-- GARDE-FOU PROJET : le serveur PostgreSQL Supabase n'expose pas de facon standard
-- et fiable sa reference de projet a une requete SQL. Ce script exige donc un
-- marqueur de confirmation fourni par le client SQL apres verification EXTERNE.
-- Avant execution, confirmer dans le tableau de bord Supabase que la reference
-- affichee est wcdhghogvargjwsvljzy (TEST), puis definir dans LA MEME SESSION :
--   SET codex.confirmed_supabase_project_ref = 'wcdhghogvargjwsvljzy';
-- Cette valeur est une confirmation operateur, pas une preuve serveur. Si la
-- reference ne peut pas etre confirmee, ne pas executer. PUBLIC = dllbwtpooiskvuhtxpck.

BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '0';
-- Garde-fou de session avant toute prise de verrou.
DO $project_guard$
BEGIN
  IF current_setting('codex.confirmed_supabase_project_ref', true) IS DISTINCT FROM 'wcdhghogvargjwsvljzy' THEN
    RAISE EXCEPTION 'Arret: confirmer EXTERNEMENT le projet TEST wcdhghogvargjwsvljzy avant execution';
  END IF;
END
$project_guard$;
-- Empeche les applications de modifier les deux tables entre controles et commit.
LOCK TABLE public.numeros, public.propositions_terrain IN ACCESS EXCLUSIVE MODE;

-- Echec avant toute modification si le dump cible n'est pas celui attendu.
DO $preflight$
DECLARE
  v_count bigint;
  v_seq_last bigint;
  v_seq_called boolean;
BEGIN
  IF current_setting('codex.confirmed_supabase_project_ref', true) IS DISTINCT FROM 'wcdhghogvargjwsvljzy' THEN
    RAISE EXCEPTION 'Arret: confirmer la reference Supabase TEST wcdhghogvargjwsvljzy dans le client avant execution';
  END IF;
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Executer sous le role postgres apres confirmation externe du projet TEST';
  END IF;
  IF to_regclass('public.numeros') IS NULL OR to_regclass('public.propositions_terrain') IS NULL THEN
    RAISE EXCEPTION 'Tables TEST attendues absentes';
  END IF;
  SELECT count(*) INTO v_count FROM public.numeros;
  IF v_count <> 371 THEN
    RAISE EXCEPTION 'Precondition: numeros doit contenir exactement 371 lignes (trouve %)', v_count;
  END IF;
  SELECT count(*) INTO v_count FROM public.propositions_terrain;
  IF v_count <> 72 THEN
    RAISE EXCEPTION 'Precondition: propositions_terrain doit contenir exactement 72 lignes (trouve %)', v_count;
  END IF;
  IF (SELECT count(DISTINCT id) FROM public.numeros) <> 371 THEN
    RAISE EXCEPTION 'Precondition: numeros doit contenir 371 identifiants uniques';
  END IF;
  IF (SELECT count(DISTINCT id) FROM public.propositions_terrain) <> 72 THEN
    RAISE EXCEPTION 'Precondition: propositions_terrain doit contenir 72 identifiants uniques';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = '989fb31e-318b-44e7-9855-eb24d1767f69'::uuid) THEN
    RAISE EXCEPTION 'Compte administrateur 989fb31e-318b-44e7-9855-eb24d1767f69 absent de auth.users';
  END IF;
  IF (SELECT array_agg(column_name || ':' || udt_name || ':' || is_nullable ORDER BY ordinal_position)
      FROM information_schema.columns WHERE table_schema='public' AND table_name='numeros')
       IS DISTINCT FROM ARRAY['id:int8:NO','x:float8:YES','y:float8:YES','Nom français:text:YES','Nom latin:text:YES','a_connaitre:bool:YES','exemplaire_principal:bool:YES']::text[]
     OR (SELECT array_agg(column_name || ':' || udt_name || ':' || is_nullable ORDER BY ordinal_position)
         FROM information_schema.columns WHERE table_schema='public' AND table_name='propositions_terrain')
       IS DISTINCT FROM ARRAY['id:int8:NO','x:float8:NO','y:float8:NO','nom_francais:text:NO','nom_latin:text:NO','statut:text:NO','created_at:timestamptz:YES']::text[] THEN
    RAISE EXCEPTION 'Precondition: colonnes/types/nullabilite differents du schema TEST sauvegarde';
  END IF;
  IF to_regclass('public.numeros_id_seq') IS NULL OR to_regclass('public.propositions_terrain_id_seq') IS NULL THEN
    RAISE EXCEPTION 'Sequences identity des tables TEST absentes';
  END IF;
  IF (SELECT count(*) FROM pg_constraint WHERE conrelid='public.numeros'::regclass AND contype='p') <> 1
     OR NOT EXISTS (
       SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attname='id'
       WHERE c.conrelid='public.numeros'::regclass AND c.contype='p' AND c.conkey=ARRAY[a.attnum]::smallint[]
     ) THEN
    RAISE EXCEPTION 'Precondition: numeros doit avoir une cle primaire sur id';
  END IF;
  IF (SELECT count(*) FROM pg_constraint WHERE conrelid='public.propositions_terrain'::regclass AND contype='p') <> 1
     OR NOT EXISTS (
       SELECT 1 FROM pg_constraint c JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attname='id'
       WHERE c.conrelid='public.propositions_terrain'::regclass AND c.contype='p' AND c.conkey=ARRAY[a.attnum]::smallint[]
     ) THEN
    RAISE EXCEPTION 'Precondition: propositions_terrain doit avoir une cle primaire sur id';
  END IF;
  IF (SELECT attidentity FROM pg_attribute WHERE attrelid='public.numeros'::regclass AND attname='id' AND NOT attisdropped) <> 'd'
     OR (SELECT attidentity FROM pg_attribute WHERE attrelid='public.propositions_terrain'::regclass AND attname='id' AND NOT attisdropped) <> 'd' THEN
    RAISE EXCEPTION 'Precondition: les colonnes id doivent etre GENERATED BY DEFAULT AS IDENTITY comme dans les dumps';
  END IF;
  IF to_regclass(pg_get_serial_sequence('public.numeros','id')) IS DISTINCT FROM 'public.numeros_id_seq'::regclass
     OR to_regclass(pg_get_serial_sequence('public.propositions_terrain','id')) IS DISTINCT FROM 'public.propositions_terrain_id_seq'::regclass THEN
    RAISE EXCEPTION 'Precondition: sequences identity non associees aux colonnes id attendues';
  END IF;
  IF (SELECT count(*) FROM pg_sequence WHERE seqrelid IN ('public.numeros_id_seq'::regclass,'public.propositions_terrain_id_seq'::regclass)
      AND seqstart=1 AND seqincrement=1 AND seqmin=1 AND seqmax=9223372036854775807 AND seqcache=1 AND NOT seqcycle) <> 2 THEN
    RAISE EXCEPTION 'Precondition: parametres des sequences identity differents du dump TEST';
  END IF;
  SELECT last_value, is_called INTO v_seq_last, v_seq_called FROM public.numeros_id_seq;
  IF coalesce(v_seq_last + CASE WHEN v_seq_called THEN 1 ELSE 0 END, 0) <= coalesce((SELECT max(id) FROM public.numeros), 0) THEN
    RAISE EXCEPTION 'Sequence numeros_id_seq en retard sur les identifiants existants';
  END IF;
  IF v_seq_last <> 401 OR NOT v_seq_called THEN
    RAISE WARNING 'numeros_id_seq differe du dump TEST (401,true): etat actuel %, is_called=%; il sera preserve sans reinitialisation', v_seq_last, v_seq_called;
  END IF;
  SELECT last_value, is_called INTO v_seq_last, v_seq_called FROM public.propositions_terrain_id_seq;
  IF coalesce(v_seq_last + CASE WHEN v_seq_called THEN 1 ELSE 0 END, 0) <= coalesce((SELECT max(id) FROM public.propositions_terrain), 0) THEN
    RAISE EXCEPTION 'Sequence propositions_terrain_id_seq en retard sur les identifiants existants';
  END IF;
  IF v_seq_last <> 223 OR NOT v_seq_called THEN
    RAISE WARNING 'propositions_terrain_id_seq differe du dump TEST (223,true): etat actuel %, is_called=%; il sera preserve sans reinitialisation', v_seq_last, v_seq_called;
  END IF;
  IF to_regclass('public.propositions_modifications') IS NOT NULL
     OR to_regclass('public.propositions_suppression') IS NOT NULL
     OR to_regclass('public.nomenclature_admins') IS NOT NULL
     OR to_regclass('public.propositions_suppression_visiteur') IS NOT NULL
     OR to_regclass('public.propositions_terrain_visiteur') IS NOT NULL THEN
    RAISE EXCEPTION 'Une table cible existe deja: examiner son contenu avant migration';
  END IF;
END
$preflight$;

-- Capture les valeurs courantes des sequences afin de prouver qu'elles restent
-- strictement identiques. Le dump TEST indique (401,true) et (223,true), mais
-- ces valeurs ne sont pas forcees : une divergence est signalee ci-dessus.
CREATE TEMP TABLE _migration_sequence_guard ON COMMIT DROP AS
SELECT 'numeros_id_seq'::text AS sequence_name, last_value, is_called FROM public.numeros_id_seq
UNION ALL
SELECT 'propositions_terrain_id_seq', last_value, is_called FROM public.propositions_terrain_id_seq;

-- Copie temporaire exacte des lignes pour une comparaison EXCEPT ALL avant commit.
-- Ces tables temporaires sont locales a la session et supprimees au commit.
CREATE TEMP TABLE _migration_numeros_guard ON COMMIT DROP AS SELECT * FROM public.numeros;
CREATE TEMP TABLE _migration_terrain_guard ON COMMIT DROP AS SELECT * FROM public.propositions_terrain;
CREATE TABLE public.nomenclature_admins (
  user_id uuid NOT NULL,
  ajoute_le timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT nomenclature_admins_pkey PRIMARY KEY (user_id),
  CONSTRAINT nomenclature_admins_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);
ALTER TABLE public.nomenclature_admins OWNER TO postgres;
INSERT INTO public.nomenclature_admins(user_id)
VALUES ('989fb31e-318b-44e7-9855-eb24d1767f69'::uuid);

CREATE TABLE public.propositions_modifications (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  numero_id bigint NOT NULL,
  nom_francais_origine text,
  nom_latin_origine text,
  nom_francais_propose text,
  nom_latin_propose text,
  statut text DEFAULT 'en_attente' NOT NULL,
  cree_le timestamptz DEFAULT now() NOT NULL,
  envoyee_par uuid,
  revue_le timestamptz,
  revue_par uuid,
  note_admin text,
  CONSTRAINT propositions_modifications_champ_propose CHECK (nom_francais_propose IS NOT NULL OR nom_latin_propose IS NOT NULL),
  CONSTRAINT propositions_modifications_noms_non_vides CHECK ((nom_francais_propose IS NULL OR length(btrim(nom_francais_propose)) > 0) AND (nom_latin_propose IS NULL OR length(btrim(nom_latin_propose)) > 0)),
  CONSTRAINT propositions_modifications_statut_check CHECK (statut = ANY (ARRAY['en_attente','acceptee','refusee','conflit']::text[])),
  CONSTRAINT propositions_modifications_envoyee_par_fkey FOREIGN KEY (envoyee_par) REFERENCES auth.users(id) ON DELETE SET NULL,
  CONSTRAINT propositions_modifications_revue_par_fkey FOREIGN KEY (revue_par) REFERENCES auth.users(id) ON DELETE SET NULL
);
ALTER TABLE public.propositions_modifications OWNER TO postgres;
CREATE INDEX propositions_modifications_numero_date_idx ON public.propositions_modifications USING btree (numero_id, cree_le DESC);
CREATE INDEX propositions_modifications_statut_date_idx ON public.propositions_modifications USING btree (statut, cree_le);

CREATE TABLE public.propositions_suppression (
  id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  numero_id bigint NOT NULL,
  statut text DEFAULT 'en_attente' NOT NULL,
  cree_le timestamptz DEFAULT now() NOT NULL,
  CONSTRAINT propositions_suppression_statut_check CHECK (statut = ANY (ARRAY['en_attente','acceptee','refusee']::text[]))
);
ALTER TABLE public.propositions_suppression OWNER TO postgres;
CREATE UNIQUE INDEX propositions_suppression_une_en_attente_par_plante ON public.propositions_suppression USING btree (numero_id) WHERE statut = 'en_attente';

-- Fonctions reprises de public-schema.sql.
-- Les UPDATE/DELETE dans les corps ci-dessous ne sont pas executes par ce script.
CREATE OR REPLACE FUNCTION public.est_admin_nomenclature() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'
AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.nomenclature_admins a WHERE a.user_id = auth.uid()
  );
$$;
ALTER FUNCTION public.est_admin_nomenclature() OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.soumettre_proposition_modification(p_numero_id text, p_nom_francais_propose text, p_nom_latin_propose text) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'
AS $_$
DECLARE
  v_id bigint; v_fr text; v_la text; v_new_fr text; v_new_la text;
BEGIN
  IF p_numero_id IS NULL OR p_numero_id !~ '^[0-9]+$' THEN RAISE EXCEPTION 'Identifiant de plante invalide'; END IF;
  SELECT n."Nom français", n."Nom latin" INTO v_fr, v_la FROM public.numeros n WHERE n.id = p_numero_id::bigint FOR KEY SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Plante introuvable'; END IF;
  v_new_fr := nullif(btrim(p_nom_francais_propose), '');
  v_new_la := nullif(btrim(p_nom_latin_propose), '');
  IF v_new_fr IS NOT DISTINCT FROM v_fr THEN v_new_fr := NULL; END IF;
  IF v_new_la IS NOT DISTINCT FROM v_la THEN v_new_la := NULL; END IF;
  IF v_new_fr IS NULL AND v_new_la IS NULL THEN RAISE EXCEPTION 'Aucune modification proposée'; END IF;
  INSERT INTO public.propositions_modifications (numero_id, nom_francais_origine, nom_latin_origine, nom_francais_propose, nom_latin_propose, envoyee_par)
  VALUES (p_numero_id::bigint, v_fr, v_la, v_new_fr, v_new_la, auth.uid()) RETURNING id INTO v_id;
  RETURN v_id;
END;
$_$;
ALTER FUNCTION public.soumettre_proposition_modification(text,text,text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.traiter_proposition_modification(p_proposition_id bigint, p_decision text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'
AS $$
DECLARE v_p public.propositions_modifications%ROWTYPE; v_fr text; v_la text;
BEGIN
  IF NOT public.est_admin_nomenclature() THEN RAISE EXCEPTION 'Accès administrateur requis'; END IF;
  IF p_decision IS NULL OR p_decision NOT IN ('accepter', 'refuser') THEN RAISE EXCEPTION 'Décision invalide'; END IF;
  SELECT * INTO v_p FROM public.propositions_modifications WHERE id = p_proposition_id FOR UPDATE;
  IF NOT FOUND OR v_p.statut NOT IN ('en_attente', 'conflit') THEN RAISE EXCEPTION 'Proposition indisponible'; END IF;
  IF p_decision = 'refuser' THEN
    UPDATE public.propositions_modifications SET statut='refusee', revue_le=now(), revue_par=auth.uid(), note_admin=NULL WHERE id=v_p.id;
    RETURN 'refusee';
  END IF;
  IF v_p.statut = 'conflit' THEN RETURN 'conflit'; END IF;
  SELECT n."Nom français", n."Nom latin" INTO v_fr, v_la FROM public.numeros n WHERE n.id=v_p.numero_id FOR UPDATE;
  IF NOT FOUND OR (v_p.nom_francais_propose IS NOT NULL AND v_fr IS DISTINCT FROM v_p.nom_francais_origine)
     OR (v_p.nom_latin_propose IS NOT NULL AND v_la IS DISTINCT FROM v_p.nom_latin_origine) THEN
    UPDATE public.propositions_modifications SET statut='conflit', revue_le=now(), revue_par=auth.uid(), note_admin='Les champs officiels concernés ont changé depuis la soumission.' WHERE id=v_p.id;
    RETURN 'conflit';
  END IF;
  UPDATE public.numeros SET "Nom français"=CASE WHEN v_p.nom_francais_propose IS NOT NULL THEN v_p.nom_francais_propose ELSE "Nom français" END,
    "Nom latin"=CASE WHEN v_p.nom_latin_propose IS NOT NULL THEN v_p.nom_latin_propose ELSE "Nom latin" END WHERE id=v_p.numero_id;
  UPDATE public.propositions_modifications SET statut='acceptee', revue_le=now(), revue_par=auth.uid(), note_admin=NULL WHERE id=v_p.id;
  RETURN 'acceptee';
END;
$$;
ALTER FUNCTION public.traiter_proposition_modification(bigint,text) OWNER TO postgres;

CREATE OR REPLACE FUNCTION public.traiter_proposition_suppression(p_numero_id text, p_acceptee boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog', 'public'
AS $_$
DECLARE v_numero_id bigint;
BEGIN
  IF NOT public.est_admin_nomenclature() THEN RAISE EXCEPTION 'Accès réservé à l’administration'; END IF;
  IF p_acceptee IS NULL THEN RAISE EXCEPTION 'Décision invalide'; END IF;
  IF p_numero_id IS NULL OR p_numero_id !~ '^[0-9]+$' THEN RAISE EXCEPTION 'Identifiant de plante invalide'; END IF;
  v_numero_id := p_numero_id::bigint;
  PERFORM ps.id FROM public.propositions_suppression ps WHERE ps.numero_id=v_numero_id AND ps.statut='en_attente' ORDER BY ps.id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aucune demande en attente pour cette plante'; END IF;
  IF p_acceptee THEN
    PERFORM 1 FROM public.numeros n WHERE n.id=v_numero_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'La plante associée est introuvable'; END IF;
    UPDATE public.propositions_suppression SET statut='acceptee' WHERE numero_id=v_numero_id AND statut='en_attente';
    DELETE FROM public.numeros WHERE id=v_numero_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'La plante associée est introuvable'; END IF;
  ELSE
    UPDATE public.propositions_suppression SET statut='refusee' WHERE numero_id=v_numero_id AND statut='en_attente';
  END IF;
END;
$_$;
ALTER FUNCTION public.traiter_proposition_suppression(text,boolean) OWNER TO postgres;

CREATE OR REPLACE VIEW public.propositions_suppression_visiteur WITH (security_barrier=true, security_invoker=false) AS
SELECT numero_id FROM public.propositions_suppression WHERE statut='en_attente';
ALTER VIEW public.propositions_suppression_visiteur OWNER TO postgres;
CREATE OR REPLACE VIEW public.propositions_terrain_visiteur WITH (security_barrier=true) AS
SELECT id,x,y,statut FROM public.propositions_terrain WHERE statut='en_attente';
ALTER VIEW public.propositions_terrain_visiteur OWNER TO postgres;

-- Supprime les politiques TEST existantes sur les tables concernees avant de recreer
-- exactement les politiques du schema public.
DO $policies$
DECLARE r record;
BEGIN
  FOR r IN SELECT schemaname, tablename, policyname FROM pg_policies
    WHERE schemaname='public' AND tablename IN ('numeros','propositions_terrain','nomenclature_admins','propositions_modifications','propositions_suppression')
  LOOP EXECUTE format('DROP POLICY %I ON %I.%I', r.policyname, r.schemaname, r.tablename); END LOOP;
END
$policies$;

ALTER TABLE public.nomenclature_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.numeros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.propositions_modifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.propositions_suppression ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.propositions_terrain ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Administration" ON public.numeros TO authenticated USING (public.est_admin_nomenclature()) WITH CHECK (public.est_admin_nomenclature());
CREATE POLICY "Lecture publique" ON public.numeros FOR SELECT TO anon USING (true);
CREATE POLICY "nomenclature_authenticated_read" ON public.numeros FOR SELECT TO authenticated USING (true);
CREATE POLICY "Envoi public propositions terrain" ON public.propositions_terrain FOR INSERT WITH CHECK (true);
CREATE POLICY "Lecture admin propositions terrain" ON public.propositions_terrain FOR SELECT TO authenticated USING (true);
CREATE POLICY "Modification admin propositions terrain" ON public.propositions_terrain FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Suppression admin propositions terrain" ON public.propositions_terrain FOR DELETE TO authenticated USING (true);
CREATE POLICY "propositions_modifications_admin_select" ON public.propositions_modifications FOR SELECT TO authenticated USING (public.est_admin_nomenclature());
CREATE POLICY "propositions_suppression_admin_select" ON public.propositions_suppression FOR SELECT TO authenticated USING (public.est_admin_nomenclature());
CREATE POLICY "propositions_suppression_public_insert" ON public.propositions_suppression FOR INSERT TO anon WITH CHECK (statut='en_attente' AND EXISTS (SELECT 1 FROM public.numeros WHERE (numeros.id)::text=(propositions_suppression.numero_id)::text));

-- Remise a niveau des ACL objets ; la RLS et les privileges SQL se cumulent.
-- Reinitialise les ACL explicites du schema public (hors proprietaire), puis
-- applique exactement les USAGE attribues dans public-schema.sql.
DO $schema_acl$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT DISTINCT CASE WHEN x.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(x.grantee)) END AS grantee_sql
    FROM pg_namespace n CROSS JOIN LATERAL aclexplode(coalesce(n.nspacl, acldefault('n',n.nspowner))) x
    WHERE n.nspname='public' AND x.grantee <> n.nspowner
  LOOP EXECUTE format('REVOKE ALL ON SCHEMA public FROM %s', r.grantee_sql); END LOOP;
END
$schema_acl$;
REVOKE ALL ON public.nomenclature_admins, public.numeros, public.propositions_modifications, public.propositions_suppression, public.propositions_terrain, public.propositions_suppression_visiteur, public.propositions_terrain_visiteur FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON SEQUENCE public.numeros_id_seq, public.propositions_terrain_id_seq, public.propositions_modifications_id_seq, public.propositions_suppression_id_seq FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.est_admin_nomenclature() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.soumettre_proposition_modification(text,text,text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.traiter_proposition_modification(bigint,text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.traiter_proposition_suppression(text,boolean) FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;
GRANT SELECT, MAINTAIN ON public.numeros TO anon;
GRANT SELECT, INSERT, DELETE, UPDATE, MAINTAIN ON public.numeros TO authenticated;
GRANT SELECT ON public.propositions_modifications TO authenticated;
GRANT INSERT ON public.propositions_suppression TO anon;
GRANT SELECT ON public.propositions_suppression TO authenticated;
GRANT SELECT, USAGE ON SEQUENCE public.propositions_suppression_id_seq TO anon, authenticated;
GRANT SELECT ON public.propositions_suppression_visiteur TO anon, authenticated;
GRANT INSERT, REFERENCES, TRIGGER, TRUNCATE, MAINTAIN ON public.propositions_terrain TO anon;
GRANT ALL ON public.propositions_terrain TO authenticated;
GRANT SELECT ON public.propositions_terrain_visiteur TO anon;
GRANT ALL ON FUNCTION public.est_admin_nomenclature() TO authenticated;
GRANT ALL ON FUNCTION public.soumettre_proposition_modification(text,text,text) TO anon, authenticated;
GRANT ALL ON FUNCTION public.traiter_proposition_modification(bigint,text) TO authenticated;
GRANT ALL ON FUNCTION public.traiter_proposition_suppression(text,boolean) TO authenticated;
GRANT REFERENCES, TRIGGER, TRUNCATE, MAINTAIN ON public.nomenclature_admins, public.numeros, public.propositions_modifications, public.propositions_suppression, public.propositions_terrain, public.propositions_terrain_visiteur TO service_role;

-- Aligne les privileges par defaut sur le dump public (anon/authenticated ne
-- recoivent pas ALL sur les futurs objets ; service_role conserve ses grants).
-- Nettoie tout grantee supplementaire dans les ACL par defaut propres au schema,
-- en preservant les grants du proprietaire postgres, puis reapplique la source.
DO $default_acl$
DECLARE r record;
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_default_acl d
    WHERE d.defaclrole='postgres'::regrole AND d.defaclnamespace='public'::regnamespace
      AND d.defaclobjtype NOT IN ('r','S','f')
  ) THEN
    RAISE EXCEPTION 'Privilege par defaut d un type d objet non prevu detecte dans public';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE d.defaclrole='postgres'::regrole AND d.defaclnamespace=0 AND a.grantee <> 'postgres'::regrole
  ) THEN
    RAISE EXCEPTION 'Privileges par defaut globaux supplementaires detectes; les examiner avant migration';
  END IF;
  FOR r IN
    SELECT DISTINCT d.defaclobjtype,
      CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE quote_ident(pg_get_userbyid(a.grantee)) END AS grantee_sql
    FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE d.defaclrole='postgres'::regrole AND d.defaclnamespace='public'::regnamespace
      AND a.grantee <> 'postgres'::regrole
  LOOP
    EXECUTE format('ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON %s FROM %s',
      CASE r.defaclobjtype WHEN 'r' THEN 'TABLES' WHEN 'S' THEN 'SEQUENCES' WHEN 'f' THEN 'FUNCTIONS' ELSE NULL END,
      r.grantee_sql);
  END LOOP;
END
$default_acl$;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON SEQUENCES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON FUNCTIONS TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT ALL ON TABLES TO postgres;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT REFERENCES, TRIGGER, TRUNCATE, MAINTAIN ON TABLES TO anon, authenticated, service_role;

-- Verifie les invariants de donnees juste avant le commit.
DO $postflight$
BEGIN
  IF (SELECT count(*) FROM public.numeros) <> 371 OR (SELECT count(DISTINCT id) FROM public.numeros) <> 371 THEN
    RAISE EXCEPTION 'Postcondition: les 371 lignes numeros doivent etre intactes';
  END IF;
  IF (SELECT count(*) FROM public.propositions_terrain) <> 72 OR (SELECT count(DISTINCT id) FROM public.propositions_terrain) <> 72 THEN
    RAISE EXCEPTION 'Postcondition: les 72 lignes propositions_terrain doivent etre intactes';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.nomenclature_admins WHERE user_id='989fb31e-318b-44e7-9855-eb24d1767f69'::uuid) THEN
    RAISE EXCEPTION 'Postcondition: acces administrateur absent';
  END IF;
  IF EXISTS (SELECT * FROM _migration_numeros_guard EXCEPT ALL SELECT * FROM public.numeros)
     OR EXISTS (SELECT * FROM public.numeros EXCEPT ALL SELECT * FROM _migration_numeros_guard)
     OR EXISTS (SELECT * FROM _migration_terrain_guard EXCEPT ALL SELECT * FROM public.propositions_terrain)
     OR EXISTS (SELECT * FROM public.propositions_terrain EXCEPT ALL SELECT * FROM _migration_terrain_guard) THEN
    RAISE EXCEPTION 'Postcondition: les donnees avant migration ont change';
  END IF;
  IF EXISTS (
    (SELECT sequence_name,last_value,is_called FROM _migration_sequence_guard)
    EXCEPT ALL
    (SELECT 'numeros_id_seq'::text,last_value,is_called FROM public.numeros_id_seq
     UNION ALL
     SELECT 'propositions_terrain_id_seq',last_value,is_called FROM public.propositions_terrain_id_seq)
  ) THEN
    RAISE EXCEPTION 'Postcondition: etat initial des sequences modifie';
  END IF;
END
$postflight$;

COMMIT;



