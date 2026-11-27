"use client";

import Link from "next/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { getActiveApartmentId } from "@/lib/session/activeApartment";
import { getRole, setRole, subscribeSession } from "@/lib/session/role";
import { getTenantUser } from "@/lib/session/tenantUser";
import type { Role } from "@/types/mietproof";

interface NavItem { label: string; href: string | null; match: (path: string) => boolean }

export function AppShell({ children }: { children: React.ReactNode }) {
  const params = useParams<{ id?: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const role = useSyncExternalStore(subscribeSession, getRole, () => "tenant" as Role);
  const storedId = useSyncExternalStore(subscribeSession, getActiveApartmentId, () => null);
  const tenantUser = useSyncExternalStore(subscribeSession, getTenantUser, () => null);
  const [openOn, setOpenOn] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const open = openOn === pathname;
  const setOpen = (value: boolean) => setOpenOn(value ? pathname : null);

  const id = params.id ?? storedId;
  const apt = (suffix: string) => (id ? `/apartment/${id}${suffix}` : null);
  const listHref = role === "landlord" ? "/landlord" : tenantUser ? "/tenant/home" : "/tenant";

  const items: NavItem[] = [
    { label: "Dashboard", href: apt("") ?? listHref, match: (p) => /^\/apartment\/[^/]+\/?$/.test(p) },
    { label: role === "landlord" ? "Tenants" : "My properties", href: listHref, match: (p) => p.startsWith("/landlord") || p.startsWith("/tenant") },
    { label: "Property setup", href: apt("/setup"), match: (p) => p.endsWith("/setup") },
    { label: "Move-In", href: apt("/move_in"), match: (p) => p.includes("/move_in") },
    { label: "Shared report", href: apt("/shared"), match: (p) => p.endsWith("/shared") },
    { label: "Move-Out", href: apt("/move_out"), match: (p) => p.includes("/move_out") },
    { label: "Settlement & Report", href: apt("/settlement"), match: (p) => p.endsWith("/settlement") || p.endsWith("/report") },
  ];

  function switchRole() {
    const next: Role = role === "landlord" ? "tenant" : "landlord";
    setRole(next);
    router.push(next === "landlord" ? "/landlord" : "/tenant");
  }

  return (
    <div className={`app-shell${collapsed ? " is-collapsed" : ""}`}>
      <header className="mobile-bar">
        <button className="menu-button" type="button" aria-expanded={open} aria-controls="app-nav" onClick={() => setOpen(true)}>☰ Menu</button>
        <Link className="brand" href="/">MietProof</Link>
        <span className="role-pill">{role === "landlord" ? "Landlord" : "Tenant"}</span>
      </header>

      {open && <button className="nav-scrim" type="button" aria-label="Close menu" onClick={() => setOpen(false)} />}

      <aside id="app-nav" className={`sidebar${open ? " is-open" : ""}`} aria-label="Main navigation">
        <div className="sidebar-top">
          <Link className="brand" href="/">MietProof</Link>
          <button className="collapse-button" type="button" onClick={() => (open ? setOpen(false) : setCollapsed((c) => !c))} aria-label={open ? "Close menu" : collapsed ? "Expand sidebar" : "Collapse sidebar"}>
            {open ? "✕" : collapsed ? "»" : "«"}
          </button>
        </div>
        <nav className="sidebar-nav">
          {items.map((item) => item.href ? (
            <Link key={item.label} href={item.href} className={`nav-link${item.match(pathname) ? " active" : ""}`} aria-current={item.match(pathname) ? "page" : undefined}>
              {item.label}
            </Link>
          ) : (
            <span key={item.label} className="nav-link disabled" aria-disabled="true">{item.label}</span>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <p className="sidebar-role">Signed in as <strong>{role === "landlord" ? "Landlord" : tenantUser ? `Tenant · ${tenantUser}` : "Tenant"}</strong></p>
          <button className="secondary-button full-width" type="button" onClick={switchRole}>Switch to {role === "landlord" ? "Tenant" : "Landlord"}</button>
        </div>
      </aside>

      <div className="app-main">{children}</div>
    </div>
  );
}
