"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useCombinedReportController, useCombinedReport } from "@/components/shell/combinedReport";
import { formatCounts } from "@/lib/engine/mergeRules";
import { clearActiveApartment, getActiveApartmentId } from "@/lib/session/activeApartment";
import { forgetDeviceSession, getDeviceSession } from "@/lib/session/deviceSession";
import { Logo } from "@/components/Logo";
import { getRole, setRole, subscribeSession } from "@/lib/session/role";
import { getTenantUser } from "@/lib/session/tenantUser";
import { applyTheme, getTheme, setTheme, type ThemeChoice } from "@/lib/session/theme";
import type { Role } from "@/types/mietproof";

type IconName = "home" | "users" | "setup" | "in" | "shared" | "out" | "report" | "chat";
interface NavItem { label: string; href: string | null; icon: IconName; match: (path: string) => boolean }

const SIDEBAR_KEY = "mietproof.sidebar";

const ICONS: Record<IconName, string> = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  users: "M16 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM4 21a8 8 0 0 1 16 0",
  setup: "M4 7h16M4 12h16M4 17h10",
  in: "M10 17l5-5-5-5M15 12H3M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5",
  shared: "M8 12h8M12 8v8M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z",
  out: "M14 17l5-5-5-5M19 12H7M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5",
  report: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  chat: "M4 5h16v11H9l-5 4zM8 9h8M8 12h5",
};

function Icon({ name }: { name: IconName }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  );
}

function readCollapsed(): boolean {
  return typeof document !== "undefined" && document.documentElement.dataset.sidebar === "collapsed";
}

function subscribeSidebar(callback: () => void): () => void {
  window.addEventListener("mietproof-sidebar", callback);
  return () => window.removeEventListener("mietproof-sidebar", callback);
}

function subscribeTheme(callback: () => void): () => void {
  window.addEventListener("mietproof-theme", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("mietproof-theme", callback);
    window.removeEventListener("storage", callback);
  };
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id?: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const role = useSyncExternalStore(subscribeSession, getRole, () => "tenant" as Role);
  const storedId = useSyncExternalStore(subscribeSession, getActiveApartmentId, () => null);
  const tenantUser = useSyncExternalStore(subscribeSession, getTenantUser, () => null);
  const hasJoinedRental = useSyncExternalStore(subscribeSession, () => Boolean(getDeviceSession()?.tenancies.length), () => false);
  const [openOn, setOpenOn] = useState<string | null>(null);
  const collapsed = useSyncExternalStore(subscribeSidebar, readCollapsed, () => false);
  const [profileOpen, setProfileOpen] = useState(false);
  const theme = useSyncExternalStore(subscribeTheme, getTheme, () => "system" as ThemeChoice);
  const personName = useSyncExternalStore(subscribeSession, () => {
    if (getRole() === "landlord") return "Landlord";
    const activeId = getActiveApartmentId();
    return getDeviceSession()?.tenancies.find((t) => t.tenancyId === activeId)?.tenantName ?? getTenantUser() ?? "Tenant";
  }, () => "Tenant");
  const open = openOn === pathname;
  const setOpen = (value: boolean) => setOpenOn(value ? pathname : null);

  const id = params.id ?? storedId;
  useCombinedReportController(params.id ?? null);
  const combined = useCombinedReport();
  const apt = (suffix: string) => (id ? `/apartment/${id}${suffix}` : null);
  const listHref = role === "landlord" ? "/landlord" : tenantUser || hasJoinedRental ? "/tenant/home" : "/tenant";

  useEffect(() => {
    applyTheme(getTheme());
    const onThemeChange = () => applyTheme(getTheme());
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", onThemeChange);
    let frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => document.documentElement.classList.add("sidebar-anim")); });
    return () => {
      cancelAnimationFrame(frame);
      media.removeEventListener("change", onThemeChange);
    };
  }, []);

  useEffect(() => {
    if (!open && !profileOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpenOn(null); setProfileOpen(false); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, profileOpen]);

  const items: NavItem[] = [
    { label: "Dashboard", icon: "home", href: apt("") ?? listHref, match: (p) => /^\/apartment\/[^/]+\/?$/.test(p) },
    { label: role === "landlord" ? "Tenants" : "My properties", icon: "users", href: listHref, match: (p) => p.startsWith("/landlord") || p.startsWith("/tenant") },
    ...(role === "tenant" && combined.mode === "shared" ? [] : [{ label: "Property setup", icon: "setup", href: apt("/setup"), match: (p: string) => p.endsWith("/setup") } as NavItem]),
    { label: "Move-In", icon: "in", href: apt("/move_in"), match: (p) => p.includes("/move_in") },
    { label: "Shared report", icon: "shared", href: apt("/shared"), match: (p) => p.endsWith("/shared") },
    { label: "Move-Out", icon: "out", href: apt("/move_out"), match: (p) => p.includes("/move_out") },
    { label: "Settlement & Report", icon: "report", href: apt("/settlement"), match: (p) => p.endsWith("/settlement") || p.endsWith("/report") },
    ...(combined.mode === "shared" ? [{ label: role === "landlord" ? "Chat with Tenant" : "Chat with Landlord", icon: "chat", href: apt("/chat"), match: (p: string) => p.endsWith("/chat") } as NavItem] : []),
  ];

  function toggleCollapsed() {
    const next = !collapsed;
    document.documentElement.dataset.sidebar = next ? "collapsed" : "expanded";
    try { window.localStorage.setItem(SIDEBAR_KEY, next ? "collapsed" : "expanded"); } catch { /* storage unavailable */ }
    window.dispatchEvent(new Event("mietproof-sidebar"));
    setProfileOpen(false);
  }

  function switchRole() {
    const next: Role = role === "landlord" ? "tenant" : "landlord";
    setRole(next);
    const hasTenantAccess = Boolean(getDeviceSession()?.tenancies.length || tenantUser);
    router.push(next === "landlord" ? "/landlord" : hasTenantAccess ? "/tenant/home" : "/tenant");
    setProfileOpen(false);
  }

  function logOut() {
    forgetDeviceSession();
    clearActiveApartment();
    router.push("/");
    setProfileOpen(false);
  }

  function chooseTheme(value: ThemeChoice) {
    setTheme(value);
  }

  const showCombined = Boolean(params.id) && combined.applicable && combined.apartmentId === params.id
    && /\/(move_in|move_out|settlement|report)/.test(pathname);

  return (
    <div className="app-shell">
      <header className="mobile-bar">
        <button className="menu-button" type="button" aria-expanded={open} aria-controls="app-nav" aria-label="Open menu" onClick={() => setOpen(true)}>☰ Menu</button>
        <Link className="brand brand-logo" href="/" aria-label="MietProof home"><Logo size="sm" /></Link>
        <span className="role-pill">{role === "landlord" ? "Landlord" : "Tenant"}</span>
      </header>

      <button className={`nav-scrim${open ? " is-open" : ""}`} type="button" aria-label="Close menu" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)} />

      <aside id="app-nav" className={`sidebar${open ? " is-open" : ""}`} aria-label="Main navigation">
        <div className="sidebar-top">
          <Link className="brand brand-logo" href="/" aria-label="MietProof home"><Logo size="sm" textClassName="sidebar-text" /></Link>
          <button className="collapse-button desktop-only" type="button" onClick={toggleCollapsed} aria-expanded={!collapsed} aria-controls="app-nav" aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            <span className="collapse-icon" aria-hidden="true">«</span>
          </button>
          <button className="collapse-button mobile-only" type="button" onClick={() => setOpen(false)} aria-label="Close menu">✕</button>
        </div>
        <nav className="sidebar-nav">
          {items.map((item) => item.href ? (
            <Link key={item.label} href={item.href} data-tooltip={item.label} title={collapsed ? item.label : undefined}
              className={`nav-link${item.match(pathname) ? " active" : ""}`} aria-current={item.match(pathname) ? "page" : undefined} aria-label={collapsed ? item.label : undefined}>
              <Icon name={item.icon} /><span className="sidebar-text">{item.label}</span>
            </Link>
          ) : (
            <span key={item.label} data-tooltip={item.label} className="nav-link disabled" aria-disabled="true" title={collapsed ? item.label : undefined}>
              <Icon name={item.icon} /><span className="sidebar-text">{item.label}</span>
            </span>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="profile-button" type="button" aria-expanded={profileOpen} aria-haspopup="menu" aria-label={`${personName} · ${role === "landlord" ? "Landlord" : "Tenant"}`}
            onClick={() => setProfileOpen((value) => !value)}>
            <span className="profile-avatar" aria-hidden="true">{personName.slice(0, 1).toUpperCase()}</span>
            <span className="sidebar-text profile-name"><strong>{personName}</strong><small>{role === "landlord" ? "Landlord" : "Tenant"}</small></span>
          </button>
          {profileOpen && <div className="profile-menu" role="menu" aria-label="Profile menu">
            <div className="theme-menu" role="group" aria-label="Theme">
              <span>Theme</span>
              {(["light", "dark", "system"] as ThemeChoice[]).map((value) => <button key={value} type="button" role="menuitemradio" aria-checked={theme === value} onClick={() => chooseTheme(value)}>{value[0].toUpperCase()}{value.slice(1)}</button>)}
            </div>
            <button type="button" role="menuitem" onClick={switchRole}>Switch role</button>
            <button type="button" role="menuitem" onClick={logOut}>Log out of this device</button>
          </div>}
        </div>
      </aside>

      <div className="app-main">
        {showCombined && (
          <div className={`combined-banner${combined.report?.counts?.different ? " has-differences" : ""}`} role="status" aria-live="polite">
            <span><strong>Combined Move-In report:</strong> {combined.updating ? "Updating…" : combined.report?.counts ? formatCounts(combined.report.counts) : combined.stale ? "Changes detected – updating shortly…" : "Not created yet"}</span>
            {params.id && <Link className="text-link" href={`/apartment/${params.id}/shared`}>Open</Link>}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}
