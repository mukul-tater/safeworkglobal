DO $migration$
DECLARE
  definition text;
  assignment_line text := '    custom_fields = CASE WHEN p_patch ? ''custom_fields'' THEN COALESCE(p_patch->''custom_fields'', ''[]''::jsonb) ELSE custom_fields END,' || chr(10);
BEGIN
  SELECT pg_get_functiondef('public.admin_update_job(uuid,jsonb,text[])'::regprocedure) INTO definition;
  IF strpos(definition, assignment_line) = 0 THEN
    RAISE EXCEPTION 'Expected custom fields assignment was not found';
  END IF;
  WHILE strpos(definition, assignment_line || assignment_line) > 0 LOOP
    definition := replace(definition, assignment_line || assignment_line, assignment_line);
  END LOOP;
  definition := replace(definition,
    '    experience_level = COALESCE(p_patch->>''experience_level'', experience_level),',
    '    experience_level = CASE WHEN p_patch ? ''experience_level'' THEN NULLIF(p_patch->>''experience_level'', '''') ELSE experience_level END,');
  EXECUTE definition;
END;
$migration$;