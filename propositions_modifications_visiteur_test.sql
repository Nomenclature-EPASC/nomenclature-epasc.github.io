-- Vue publique minimale pour signaler les corrections en attente.
-- AVANT EXECUTION : confirmer dans Supabase Studio que le projet affiché est
-- Nomenclature EPASC -TEST, référence wcdhghogvargjwsvljzy.
-- Ce script ne peut pas, à lui seul, garantir l'identité du projet distant.
-- Il n'expose ni les noms proposés, ni les valeurs d'origine, ni les notes admin.

BEGIN;

DO $preflight$
BEGIN
    IF current_user <> 'postgres' THEN
        RAISE EXCEPTION 'Exécuter ce script avec le rôle postgres dans le projet TEST confirmé.';
    END IF;

    IF to_regclass('public.propositions_modifications') IS NULL THEN
        RAISE EXCEPTION 'Table public.propositions_modifications absente ; arrêt sans modification.';
    END IF;

    IF to_regclass('public.propositions_modifications_visiteur') IS NOT NULL THEN
        RAISE EXCEPTION 'La vue visiteur existe déjà ; inspecter sa définition et ses droits avant toute modification.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_attribute a
        WHERE a.attrelid = 'public.propositions_modifications'::regclass
          AND a.attname = 'numero_id'
          AND a.atttypid = 'bigint'::regtype
          AND a.attnum > 0
          AND NOT a.attisdropped
    ) OR NOT EXISTS (
        SELECT 1
        FROM pg_attribute a
        WHERE a.attrelid = 'public.propositions_modifications'::regclass
          AND a.attname = 'statut'
          AND a.atttypid = 'text'::regtype
          AND a.attnum > 0
          AND NOT a.attisdropped
    ) THEN
        RAISE EXCEPTION 'Les colonnes numero_id bigint et statut text attendues sont absentes.';
    END IF;

    IF NOT (SELECT c.relrowsecurity
            FROM pg_class c
            WHERE c.oid = 'public.propositions_modifications'::regclass) THEN
        RAISE EXCEPTION 'RLS doit rester activée sur propositions_modifications.';
    END IF;

    IF has_table_privilege('anon', 'public.propositions_modifications', 'SELECT') THEN
        RAISE EXCEPTION 'anon possède déjà un accès SELECT direct à la table privée ; auditer avant de continuer.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_policies p
        WHERE p.schemaname = 'public'
          AND p.tablename = 'propositions_modifications'
          AND p.cmd IN ('ALL', 'SELECT')
          AND p.roles && ARRAY['anon'::name, 'public'::name]
    ) THEN
        RAISE EXCEPTION 'Une politique de lecture anon/PUBLIC existe sur la table privée ; auditer avant de continuer.';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies p
        WHERE p.schemaname = 'public'
          AND p.tablename = 'propositions_modifications'
          AND p.cmd IN ('ALL', 'SELECT')
          AND p.roles && ARRAY['authenticated'::name]
          AND position('est_admin_nomenclature' IN lower(coalesce(p.qual, ''))) > 0
    ) THEN
        RAISE EXCEPTION 'La politique de lecture administrateur attendue est absente ; arrêt sans modification.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_policies p
        WHERE p.schemaname = 'public'
          AND p.tablename = 'propositions_modifications'
          AND p.cmd IN ('ALL', 'SELECT')
          AND p.roles && ARRAY['authenticated'::name]
          AND position('est_admin_nomenclature' IN lower(coalesce(p.qual, ''))) = 0
    ) THEN
        RAISE EXCEPTION 'Une politique de lecture authenticated ne vérifie pas explicitement l''administrateur ; arrêt sans modification.';
    END IF;
END;
$preflight$;

-- La vue, détenue par postgres, projette uniquement les identifiants de plante.
-- SECURITY BARRIER protège l'évaluation du filtre ; le mode non-invoker permet
-- à la vue de lire la table privée sans ouvrir celle-ci aux visiteurs.
CREATE VIEW public.propositions_modifications_visiteur
WITH (security_barrier = true, security_invoker = false)
AS
SELECT DISTINCT numero_id
FROM public.propositions_modifications
WHERE statut IN ('en_attente', 'conflit');

ALTER VIEW public.propositions_modifications_visiteur OWNER TO postgres;

REVOKE ALL ON TABLE public.propositions_modifications_visiteur
    FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.propositions_modifications_visiteur
    TO anon, authenticated;

DO $postconditions$
DECLARE
    v_definition text;
    v_reloptions text[];
BEGIN
    SELECT lower(pg_get_viewdef(c.oid, true)), c.reloptions
      INTO v_definition, v_reloptions
      FROM pg_class c
     WHERE c.oid = 'public.propositions_modifications_visiteur'::regclass
       AND c.relkind = 'v';

    IF v_definition IS NULL
       OR position('propositions_modifications' IN v_definition) = 0
       OR position('numero_id' IN v_definition) = 0
       OR position('en_attente' IN v_definition) = 0
       OR position('conflit' IN v_definition) = 0 THEN
        RAISE EXCEPTION 'Postcondition : définition de la vue visiteur inattendue.';
    END IF;

    IF (SELECT pg_get_userbyid(c.relowner)
        FROM pg_class c
        WHERE c.oid = 'public.propositions_modifications_visiteur'::regclass) <> 'postgres'
       OR NOT ('security_barrier=true' = ANY(coalesce(v_reloptions, ARRAY[]::text[])))
       OR ('security_invoker=true' = ANY(coalesce(v_reloptions, ARRAY[]::text[]))) THEN
        RAISE EXCEPTION 'Postcondition : propriétaire ou options de sécurité de la vue inattendus.';
    END IF;

    IF (SELECT count(*)
        FROM pg_attribute a
        WHERE a.attrelid = 'public.propositions_modifications_visiteur'::regclass
          AND a.attnum > 0
          AND NOT a.attisdropped) <> 1
       OR NOT EXISTS (
        SELECT 1
        FROM pg_attribute a
        WHERE a.attrelid = 'public.propositions_modifications_visiteur'::regclass
          AND a.attname = 'numero_id'
          AND a.atttypid = 'bigint'::regtype
          AND a.attnum > 0
          AND NOT a.attisdropped
       ) THEN
        RAISE EXCEPTION 'Postcondition : la vue doit exposer uniquement numero_id bigint.';
    END IF;

    IF NOT has_table_privilege('anon', 'public.propositions_modifications_visiteur', 'SELECT')
       OR NOT has_table_privilege('authenticated', 'public.propositions_modifications_visiteur', 'SELECT')
       OR has_table_privilege('anon', 'public.propositions_modifications_visiteur', 'INSERT')
       OR has_table_privilege('anon', 'public.propositions_modifications_visiteur', 'UPDATE')
       OR has_table_privilege('anon', 'public.propositions_modifications_visiteur', 'DELETE')
       OR has_table_privilege('anon', 'public.propositions_modifications_visiteur', 'TRUNCATE')
       OR has_table_privilege('anon', 'public.propositions_modifications_visiteur', 'REFERENCES')
       OR has_table_privilege('anon', 'public.propositions_modifications_visiteur', 'TRIGGER')
       OR has_table_privilege('authenticated', 'public.propositions_modifications_visiteur', 'INSERT')
       OR has_table_privilege('authenticated', 'public.propositions_modifications_visiteur', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.propositions_modifications_visiteur', 'DELETE')
       OR has_table_privilege('authenticated', 'public.propositions_modifications_visiteur', 'TRUNCATE')
       OR has_table_privilege('authenticated', 'public.propositions_modifications_visiteur', 'REFERENCES')
       OR has_table_privilege('authenticated', 'public.propositions_modifications_visiteur', 'TRIGGER') THEN
        RAISE EXCEPTION 'Postcondition : privilèges de la vue visiteur inattendus.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_class c
        CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) acl
        WHERE c.oid = 'public.propositions_modifications_visiteur'::regclass
          AND acl.grantee = 0
    ) THEN
        RAISE EXCEPTION 'Postcondition : PUBLIC conserve des privilèges sur la vue.';
    END IF;

    IF has_table_privilege('anon', 'public.propositions_modifications', 'SELECT') THEN
        RAISE EXCEPTION 'Postcondition : anon ne doit pas lire directement la table privée.';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_policies p
        WHERE p.schemaname = 'public'
          AND p.tablename = 'propositions_modifications'
          AND p.cmd IN ('ALL', 'SELECT')
          AND p.roles && ARRAY['anon'::name, 'public'::name]
    ) OR EXISTS (
        SELECT 1
        FROM pg_policies p
        WHERE p.schemaname = 'public'
          AND p.tablename = 'propositions_modifications'
          AND p.cmd IN ('ALL', 'SELECT')
          AND p.roles && ARRAY['authenticated'::name]
          AND position('est_admin_nomenclature' IN lower(coalesce(p.qual, ''))) = 0
    ) THEN
        RAISE EXCEPTION 'Postcondition : une politique pourrait exposer les détails des corrections aux non-administrateurs.';
    END IF;
END;
$postconditions$;

COMMIT;
