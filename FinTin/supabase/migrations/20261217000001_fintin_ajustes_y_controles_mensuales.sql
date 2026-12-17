BEGIN;

ALTER TABLE public.fintin_financiacion_pagos
  DROP CONSTRAINT fintin_financiacion_pagos_importe_check,
  ADD CONSTRAINT fintin_financiacion_pagos_importe_check CHECK (importe <> 0);

CREATE TABLE public.fintin_controles_mensuales (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
  ejercicio integer NOT NULL CHECK (ejercicio BETWEEN 1 AND 9999),
  moneda text NOT NULL CHECK (moneda ~ '^[A-Z]{3}$'),
  mes integer NOT NULL CHECK (mes BETWEEN 1 AND 12),
  ingreso numeric(18,2) NOT NULL,
  gasto numeric(18,2) NOT NULL,
  balance numeric(18,2) NOT NULL,
  no_computable numeric(18,2) NOT NULL,
  PRIMARY KEY (user_id, ejercicio, moneda, mes)
);

ALTER TABLE public.fintin_controles_mensuales ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.fintin_controles_mensuales FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE ON public.fintin_controles_mensuales TO authenticated;
CREATE POLICY acceso_propio ON public.fintin_controles_mensuales FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()) AND (SELECT public.fintin_usuario_habilitado()))
  WITH CHECK (user_id = (SELECT auth.uid()) AND (SELECT public.fintin_usuario_habilitado()));

NOTIFY pgrst, 'reload schema';
COMMIT;
