import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import { AuthError } from "@/lib/auth/require-admin";
import { assertAccountChange, requireAccountManager } from "@/lib/users/guard";

const VALID_ROLES = ["admin", "project_manager", "designer", "estimator", "superintendent", "viewer"];

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { staff } = await requireAccountManager(req);
    const { id } = await params;
    const body = await req.json() as { role_slug?: string };

    const role_slug = body.role_slug ?? "viewer";
    if (!VALID_ROLES.includes(role_slug)) {
      return NextResponse.json({ error: "Invalid role_slug." }, { status: 400 });
    }
    assertAccountChange(staff.role_slug, null, role_slug);

    const supabase = getSupabaseAdmin();

    // Load the contact
    const { data: contact, error: contactErr } = await supabase
      .from("contacts")
      .select("*")
      .eq("id", id)
      .single();

    if (contactErr || !contact) {
      return NextResponse.json({ error: "Contact not found." }, { status: 404 });
    }

    const email = contact.email as string;
    const first_name = (contact.first_name as string) ?? "";
    const last_name = (contact.last_name as string) ?? "";
    const display_name = [first_name, last_name].filter(Boolean).join(" ") || email;

    // Someone who already has an account is changed in User Management, not here.
    const { data: already } = await supabase.from("staff_users").select("id").in("email", [email, (email ?? "").trim().toLowerCase()]).limit(1);
    if (already?.length) {
      return NextResponse.json({ error: "This person already has an account. Change their role in User Management." }, { status: 409 });
    }

    // Add to staff_users (status: invited — no auth user yet)
    const { error: staffErr } = await supabase
      .from("staff_users")
      .insert({
        email,
        first_name,
        last_name,
        display_name,
        role_slug,
        status: "invited",
        updated_at: new Date().toISOString(),
      });

    if (staffErr) {
      return NextResponse.json({ error: staffErr.message }, { status: 500 });
    }

    // Log in user_invites if the table exists (non-critical, ignore errors)
    try {
      await supabase.from("user_invites").insert({
        email,
        name: display_name,
        role_slug,
        contact_id: id,
        notify_email: false,
        notify_sms: false,
        invited_by_email: null,
      });
    } catch { /* non-critical */ }

    // Update the contact type to Client (moved out of Leads)
    const { data: updatedContact, error: updateErr } = await supabase
      .from("contacts")
      .update({ type: "Client", updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("*")
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    return NextResponse.json(updatedContact);
  } catch (error) {
    if (error instanceof AuthError) return NextResponse.json({ error: error.message, message: error.message }, { status: error.status });
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
