import { createFileRoute } from "@tanstack/react-router";
import { handleOpenShifts } from "@/lib/open-shifts-api";

// "public" = sem login do app; o acesso exige a chave ROTINAS_API_KEY no cabeçalho x-api-key.
export const Route = createFileRoute("/api/public/turnos-abertos")({
  server: {
    handlers: {
      GET: ({ request }) =>
        handleOpenShifts(request, process.env["ROTINAS_API_KEY"], async () => {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { data, error } = await supabaseAdmin
            .from("shifts")
            .select("id, unit_id, opened_at, units(name)")
            .eq("status", "open")
            .order("opened_at");
          if (error) throw error;
          return data;
        }),
    },
  },
});
