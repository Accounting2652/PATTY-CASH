
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-admin-reset-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const respond = (data: object, status = 200) =>
    new Response(JSON.stringify(data), {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
      },
    });

  if (req.method !== "POST") {
    return respond({ error: "Method not allowed" }, 405);
  }

  try {
    const secret = Deno.env.get("ADMIN_RESET_SECRET");
    const providedSecret = req.headers.get("x-admin-reset-secret");

    if (!secret || !providedSecret || providedSecret !== secret) {
      return respond({ error: "Kode pengaman salah." }, 401);
    }

    const { newPassword } = await req.json();

    if (
      typeof newPassword !== "string" ||
      newPassword.length < 8 ||
      newPassword.length > 72
    ) {
      return respond({
        error: "Password harus 8 sampai 72 karakter."
      }, 400);
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const { error } = await supabase.auth.admin.updateUserById(
      "07ad0ba8-ae7b-4720-880c-6543128324dc",
      { password: newPassword }
    );

    if (error) {
      return respond({ error: error.message }, 400);
    }

    return respond({
      success: true,
      message: "Password admin berhasil diperbarui."
    });

  } catch {
    return respond({
      error: "Terjadi kesalahan pada server."
    }, 500);
  }
});
