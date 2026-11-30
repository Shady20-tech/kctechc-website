import { AdminSidebar } from "@/components/admin/AdminSidebar";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { SessionKeepalive } from "@/components/account/SessionKeepalive";
import { AdminUserMenu } from "@/components/admin/AdminUserMenu";
import { ViewSiteLink } from "@/components/layout/ViewSiteLink";
import { Notice } from "@/components/ui/Notice";
import { resolveAvatarUrl } from "@/components/admin/Avatar";
import { navSectionsForRoleClient } from "@/lib/admin/navigation";
import { loadNotifications } from "@/lib/notifications/loaders";
import { requireAdmin } from "@/lib/auth/guards";
import { isSupabaseConfigured } from "@/lib/config/env";
import { isSupabaseAdminConfigured } from "@/lib/config/server-env";
import { createTranslator } from "@/lib/i18n/translator";

export const dynamic = "force-dynamic";

/**
 * The console shell.
 *
 * Every route in this group is internal, so this layout is the one place the
 * console authenticates: `requireAdmin` redirects an anonymous visitor to sign-in
 * and a signed-in non-admin to the access-denied page before any child renders.
 * Pages underneath still apply their own finer role checks — a real-estate page
 * narrows to the real-estate roles — but none of them has to establish that the
 * viewer is an admin at all.
 *
 * The shell owns the sidebar, the account menu and the page frame, so the console
 * pages render only their own content. The account menu carries the profile,
 * password and settings links plus sign-out; the sidebar carries the navigation
 * a role is entitled to. Both are built from `src/lib/admin/navigation.ts`.
 */
export default async function ConsoleLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const profile = await requireAdmin("/admin");
  const t = createTranslator("en").t;
  // The queues this account can act on, resolved with the shell so the bell has
  // its count in the first paint rather than after a second request.
  const notifications = await loadNotifications({
    userId: profile.id,
    role: profile.role,
    locale: "en",
  });
  const sections = navSectionsForRoleClient(profile.role);
  // Every privileged admin write, audit insert and Storage upload uses the
  // service-role client. Its absence is a deployment problem, not a database
  // migration problem, so say so at the top of the console instead of letting
  // each form report the misleading "store is not connected to a database".
  const serviceRoleConfigured =
    isSupabaseConfigured() && isSupabaseAdminConfigured();

  const labels: Record<string, string> = {
    consoleName: t("adminNav.consoleName"),
    sidebarLabel: t("adminNav.sidebarLabel"),
    openMenu: t("adminNav.openMenu"),
    closeMenu: t("adminNav.closeMenu"),
    accountMenu: t("adminNav.accountMenu"),
    profile: t("adminNav.profile"),
    settings: t("adminNav.settings"),
    password: t("adminNav.password"),
    signOut: t("adminNav.signOut"),
    viewSite: t("adminNav.viewSite"),
  };
  for (const role of [
    "super_admin",
    "real_estate_admin",
    "real_estate_agent",
    "digital_marketing_admin",
    "digital_marketing_staff",
    "electrical_admin",
    "electrical_staff",
    "department_staff",
    "customer",
  ]) {
    labels[`role.${role}`] = t(`roleName.${role}`);
  }
  for (const section of sections) {
    labels[section.headingKey] = t(`adminNav.${section.headingKey}`);
    for (const item of section.items) {
      labels[item.labelKey] = t(`adminNav.${item.labelKey}`);
    }
  }

  const user = {
    name: profile.fullName ?? "",
    email: profile.email ?? "",
    role: profile.role,
    avatarUrl: resolveAvatarUrl(profile.avatarPath),
  };

  return (
    <div className="min-h-screen bg-surface-alt lg:flex">
      <SessionKeepalive />
      <AdminSidebar
        sections={sections}
        labels={labels}
        user={user}
        siteLabel={t("adminNav.viewSite")}
        accountMenu={
          <div className="flex items-center gap-2">
            <NotificationBell
              locale="en"
              items={notifications.items}
              total={notifications.total}
            />
            <AdminUserMenu
              name={user.name}
              email={user.email}
              avatarUrl={user.avatarUrl}
              labels={{
                openMenu: t("adminNav.accountMenu"),
                profile: t("adminNav.profile"),
                settings: t("adminNav.settings"),
                password: t("adminNav.password"),
                signOut: t("adminNav.signOut"),
                menuLabel: t(`roleName.${profile.role}`),
              }}
            />
          </div>
        }
      />

      <div className="min-w-0 flex-1">
        <header className="hidden items-center justify-between gap-4 border-b border-border bg-surface px-8 py-3 lg:flex">
          <ViewSiteLink href="/" label={t("adminNav.viewSite")} tone="light" />
          <div className="flex items-center gap-2">
            <NotificationBell
              locale="en"
              items={notifications.items}
              total={notifications.total}
              tone="light"
            />
            <AdminUserMenu
              name={user.name}
              email={user.email}
              avatarUrl={user.avatarUrl}
              labels={{
                openMenu: t("adminNav.accountMenu"),
                profile: t("adminNav.profile"),
                settings: t("adminNav.settings"),
                password: t("adminNav.password"),
                signOut: t("adminNav.signOut"),
                menuLabel: t(`roleName.${profile.role}`),
              }}
            />
          </div>
        </header>

        <main id="main" className="px-4 py-8 sm:px-8">
          {!serviceRoleConfigured ? (
            <div className="mb-6">
              <Notice
                tone="warning"
                title={t("adminNav.serviceRoleMissingTitle")}
              >
                <p>{t("adminNav.serviceRoleMissingBody")}</p>
              </Notice>
            </div>
          ) : null}
          {children}
        </main>
      </div>
    </div>
  );
}
