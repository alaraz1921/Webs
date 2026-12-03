BEGIN;

ALTER TABLE public.fintin_financiaciones
  ALTER COLUMN total_cuotas DROP NOT NULL;

NOTIFY pgrst, 'reload schema';
COMMIT;
