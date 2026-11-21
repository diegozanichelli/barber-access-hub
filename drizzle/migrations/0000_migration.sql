UPDATE public.partner_withdrawals SET source='drawer' WHERE id='51c64a8f-354b-4390-bec0-c40fd7b0334b';
DROP POLICY IF EXISTS units_select_authenticated ON public.units;
CREATE POLICY units_select_approved ON public.units FOR SELECT TO authenticated USING (public.is_approved(auth.uid()));