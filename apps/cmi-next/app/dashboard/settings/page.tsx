import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ProjectCanvasVisibility } from "@/components/dashboard/project-canvas-visibility";
import { ExtensionAccessPanel } from "@/components/dashboard/extension-access-panel";
import { FabVisibility } from "@/components/dashboard/fab-visibility";
import { NavVisibilityPanel } from "@/components/dashboard/nav-visibility-panel";
import { ClaudeAccessPanel } from "@/components/dashboard/claude-access-panel";
import { ClaudeActivityPanel } from "@/components/dashboard/claude-activity-panel";
import { getSessionStaff } from "@/lib/auth/server-session";
import { getSupabaseAdmin } from "@/lib/supabase/server";
import type { FeatureFlag } from "@/lib/flags";
import { FeatureFlagsPanel } from "./features/feature-flags-panel";
import { CalendarEditor } from "@/components/schedules/calendar-editor";
import { InspectionSettingsPanel } from "@/components/inspections/inspection-settings-panel";
import { SettingsTabs } from "./settings-tabs";
import { YellowBusPanel } from "@/components/yellow-bus/yellow-bus-panel";
import { canUseYellowBus } from "@/lib/yellow-bus/access";
import { BackupsPanel } from "./backups-panel";
import { WarrantySettingsPanel } from "@/components/jobs/job-warranty-panel";
import { loadWarrantySettings } from "@/lib/jobs/warranty-data";
import { DashboardSettingsPanel } from "@/components/dashboard/home/dashboard-settings-panel";

export const metadata = { title: "Settings — CMI Dashboard" };
export const dynamic = "force-dynamic";

async function loadFlags(): Promise<FeatureFlag[]> {
  try {
    const { data } = await getSupabaseAdmin().from("feature_flags").select("*").order("key");
    return (data ?? []) as FeatureFlag[];
  } catch {
    return [];
  }
}

/** One environment variable: whether it's set, and its value unless secret. */
function EnvRow({ label, envKey, masked }: { label: string; envKey: string; masked?: boolean }) {
  const value = process.env[envKey];
  const isSet = Boolean(value);
  const display = isSet ? (masked ? "••••••••••••" : value) : "Not configured";
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        <code className="text-xs text-muted-foreground">{envKey}</code>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate text-xs text-muted-foreground">{display}</span>
        <Badge tone={isSet ? "success" : "danger"}>{isSet ? "Set" : "Missing"}</Badge>
      </div>
    </div>
  );
}

function CredentialCard({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle>{title}</CardTitle>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </CardHeader>
      <CardContent className="divide-y divide-border pt-0">{children}</CardContent>
    </Card>
  );
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const [staff, { tab }, flags] = await Promise.all([getSessionStaff(), searchParams, loadFlags()]);
  const yellowBus = await canUseYellowBus(staff);
  const canSeeAiActivity = staff?.role_slug === "super_admin" || staff?.role_slug === "admin";

  const general = (
    <div className="grid max-w-2xl gap-4">
      <Card>
        <CardHeader><CardTitle>Appearance</CardTitle></CardHeader>
        <CardContent className="pt-0"><FabVisibility /></CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Project Canvas Visibility</CardTitle></CardHeader>
        <CardContent className="pt-0"><ProjectCanvasVisibility /></CardContent>
      </Card>
    </div>
  );

  const features = (
    <div className="max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle>Feature Flags</CardTitle>
          <CardDescription>Turn staged features on or off without a redeploy; changes take effect within about 30 seconds. Super Admin and Admin only. A flag gates a feature&apos;s nav entry, pages and API routes.</CardDescription>
        </CardHeader>
        <CardContent className="pt-0"><FeatureFlagsPanel initial={flags} /></CardContent>
      </Card>
    </div>
  );

  const scheduling = (
    <div className="max-w-3xl">
      <Card>
        <CardHeader>
          <CardTitle>Company work calendar</CardTitle>
          <CardDescription>The working days and holidays every schedule on the critical path counts by. Jobs can add their own days (Saturdays, weather, owner or inspector days) from a schedule&apos;s Calendar button. Saving recalculates the schedules that use it. Admins edit; everyone can view.</CardDescription>
        </CardHeader>
        <CardContent className="pt-0">
          {flags.some((f) => f.key === "schedule_engine" && f.enabled)
            ? <CalendarEditor scope="company" />
            : <p className="text-sm text-muted-foreground">Turn on the schedule engine (Features → schedule_engine) to use work calendars.</p>}
        </CardContent>
      </Card>
      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Inspections</CardTitle>
          <CardDescription>
            The building jurisdictions jobs pick from, how each takes inspection requests and its next-day cutoff, and who can update an inspection&apos;s status. Claude can change these too.
            {flags.some((f) => f.key === "inspection_milestones" && f.enabled) ? null : " Inspection milestones are off (Features → inspection_milestones); you can set these up first."}
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-0"><InspectionSettingsPanel /></CardContent>
      </Card>
    </div>
  );

  const extension = (
    <div className="max-w-2xl">
      <Card>
        <CardHeader><CardTitle>Extension Access</CardTitle></CardHeader>
        <CardContent className="pt-0"><ExtensionAccessPanel /></CardContent>
      </Card>
    </div>
  );

  const claude = (
    <div className="max-w-6xl">
      <Card>
        <CardHeader>
          <CardTitle>Claude &amp; AI Access</CardTitle>
          <p className="text-xs text-muted-foreground">
            Who can use Claude with CMI data, who has the company-wide view, and who may receive AI-generated email, SMS, DMs and notifications.
          </p>
        </CardHeader>
        <CardContent className="pt-0"><ClaudeAccessPanel /></CardContent>
      </Card>
      {canSeeAiActivity && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle>AI Apps, Activity &amp; Trash</CardTitle>
            <p className="text-xs text-muted-foreground">
              Which AI apps (Claude, ChatGPT, Codex) may connect and what they may do, everything they did, and anything they deleted (restorable).
            </p>
          </CardHeader>
          <CardContent className="pt-0"><ClaudeActivityPanel /></CardContent>
        </Card>
      )}
    </div>
  );

  const sidebar = (
    <div className="max-w-2xl">
      <Card>
        <CardHeader><CardTitle>Sidebar Navigation</CardTitle></CardHeader>
        <CardContent className="pt-0"><NavVisibilityPanel canEdit={staff?.role_slug === "super_admin"} /></CardContent>
      </Card>
    </div>
  );

  // Values come from the server's environment (Coolify). Secrets show as dots;
  // nothing here can change them, so a redeploy is needed after an edit.
  const credentials = (
    <div className="grid max-w-3xl gap-4 lg:grid-cols-2">
      <CredentialCard title="Supabase">
        <EnvRow label="Supabase URL" envKey="SUPABASE_URL" />
        <EnvRow label="Anon (public) key" envKey="SUPABASE_ANON_KEY" masked />
        <EnvRow label="Service Role Key" envKey="SUPABASE_SERVICE_ROLE_KEY" masked />
      </CredentialCard>

      <CredentialCard title="Hermes Agent" note="The AI gateway behind Bolt and the morning briefing summary.">
        <EnvRow label="Gateway URL" envKey="HERMES_AGENT_URL" />
        <EnvRow label="API Key" envKey="HERMES_AGENT_API_KEY" masked />
        <EnvRow label="Model" envKey="HERMES_AGENT_MODEL" />
      </CredentialCard>

      <CredentialCard title="Email (SMTP)" note="Not used by the dashboard today; all email goes out through Resend.">
        <EnvRow label="SMTP Host" envKey="SMTP_HOST" />
        <EnvRow label="SMTP Port" envKey="SMTP_PORT" />
        <EnvRow label="SMTP User" envKey="SMTP_USER" />
        <EnvRow label="SMTP Password" envKey="SMTP_PASSWORD" masked />
        <EnvRow label="From Address" envKey="EMAIL_FROM" />
      </CredentialCard>

      <CredentialCard title="Resend" note="Sends every dashboard email: invites, notifications, briefings.">
        <EnvRow label="API Key" envKey="RESEND_API_KEY" masked />
        <EnvRow label="From Address" envKey="RESEND_FROM_EMAIL" />
        <EnvRow label="Reply-To" envKey="RESEND_REPLY_TO" />
      </CredentialCard>

      <CredentialCard title="OpenAI" note="Transcribes voice notes and meeting recordings.">
        <EnvRow label="API Key" envKey="OPENAI_API_KEY" masked />
      </CredentialCard>

      <CredentialCard title="Google Workspace" note="Read-only Gmail, Drive, Sheets and Calendar for the Claude connector (domain-wide delegation). Setup: docs/ai-os/google-dwd-setup.md.">
        <EnvRow label="Service account key (JSON)" envKey="GOOGLE_SERVICE_ACCOUNT_JSON" masked />
        <EnvRow label="Workspace domain" envKey="GOOGLE_WORKSPACE_DOMAIN" />
      </CredentialCard>

      <CredentialCard title="Cloudflare Turnstile" note="Spam protection on the Contact page and trade partner forms. Optional; without it, honeypot and timing checks still run.">
        <EnvRow label="Site key" envKey="TURNSTILE_SITE_KEY" />
        <EnvRow label="Secret key" envKey="TURNSTILE_SECRET_KEY" masked />
      </CredentialCard>

      <CredentialCard title="Claude (Anthropic API)" note="Reads uploaded certificates of insurance, W-9s and licenses for Trade Partners and checks them against our minimums. Optional; without it, documents are simply not read.">
        <EnvRow label="API key" envKey="ANTHROPIC_API_KEY" masked />
        <EnvRow label="Compliance reminder CC" envKey="TRADE_PARTNER_COMPLIANCE_CC" />
      </CredentialCard>

      <CredentialCard title="Twilio (SMS & Voice)">
        <EnvRow label="Account SID" envKey="TWILIO_ACCOUNT_SID" />
        <EnvRow label="Auth Token" envKey="TWILIO_AUTH_TOKEN" masked />
        <EnvRow label="Phone Number" envKey="TWILIO_PHONE_NUMBER" />
        <EnvRow label="Voice API Key SID" envKey="TWILIO_API_KEY_SID" />
        <EnvRow label="Voice API Key Secret" envKey="TWILIO_API_KEY_SECRET" masked />
        <EnvRow label="TwiML App SID" envKey="TWILIO_TWIML_APP_SID" />
      </CredentialCard>

      <CredentialCard title="App">
        <EnvRow label="App URL" envKey="NEXT_PUBLIC_APP_URL" />
      </CredentialCard>
    </div>
  );

  const warrantyOn = flags.some((f) => f.key === "job_lifecycle" && f.enabled);
  return (
    <div className="p-4 md:p-6">
      <div className="mb-5">
        <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground">Configuration</div>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Credentials are managed in Coolify. Redeploy after changing them.</p>
      </div>
      <SettingsTabs initialTab={tab} panels={{
        general, features, scheduling, claude, sidebar, extension, credentials,
        dashboard: <DashboardSettingsPanel flagOn={flags.some((f) => f.key === "dashboard_v2" && f.enabled)} canSetDefault={staff?.role_slug === "super_admin"} />,
        backups: staff?.role_slug === "super_admin" || staff?.role_slug === "admin" ? <BackupsPanel flagOn={flags.some((f) => f.key === "office_backup" && f.enabled)} canManage={staff?.role_slug === "super_admin"} /> : null,
        warranty: <WarrantySettingsPanel flagOn={warrantyOn} initial={warrantyOn ? await loadWarrantySettings() : null} canEdit={staff?.role_slug === "super_admin"} />,
        "yellow-bus": yellowBus ? <YellowBusPanel /> : undefined,
      }} />
    </div>
  );
}
