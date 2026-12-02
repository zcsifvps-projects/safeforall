import { useState } from "react";
import { Outlet, NavLink } from "react-router-dom";
import {
  LayoutDashboard, Shield, MapPin, Building2, BarChart3, Users, MessageSquare,
  LifeBuoy, Lock, LogOut, Menu, X, KeyRound,
} from "lucide-react";
import { useAuth } from "@/lib/AuthContext";
import NotificationDropdown from "./NotificationDropdown";

const ALL = [
  { label: "Dashboard", icon: LayoutDashboard, to: "/beka/", end: true, roles: ["admin", "responder"] },
  { label: "Cases", icon: Shield, to: "/beka/cases", roles: ["admin", "responder"] },
  { label: "Live Alert Map", icon: MapPin, to: "/beka/alerts-map", roles: ["admin", "responder"] },
  { label: "Messages", icon: MessageSquare, to: "/beka/messages", roles: ["admin", "responder"] },
  { label: "Response Units", icon: Building2, to: "/beka/response-units", roles: ["admin"] },
  { label: "Resources", icon: LifeBuoy, to: "/beka/resources", roles: ["admin", "responder"] },
  { label: "Analytics", icon: BarChart3, to: "/beka/analytics", roles: ["admin"] },
  { label: "Team & Access", icon: Users, to: "/beka/team", roles: ["admin"] },
  { label: "Security & Audit", icon: Lock, to: "/beka/security", roles: ["admin"] },
];

function NavItems({ items, onNavigate }) {
  return items.map(({ label, icon: Icon, to, end }) => (
    <NavLink
      key={to} to={to} end={end} onClick={onNavigate}
      className={({ isActive }) =>
        `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
          isActive ? "bg-primary/15 text-primary" : "text-sidebar-foreground/70 hover:bg-white/5 hover:text-sidebar-foreground"
        }`}
    >
      <Icon className="w-4 h-4" /> {label}
    </NavLink>
  ));
}

/** Staff console: wide layout with a persistent sidebar. No survivor chrome (no Quick Exit, no tab bar). */
export default function AdminShell() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const items = ALL.filter((i) => i.roles.includes(user?.role));

  const signOut = () => logout();

  const sidebar = (onNavigate) => (
    <div className="flex flex-col h-full">
      <div className="px-4 py-5 border-b border-sidebar-border">
        <div className="text-lg font-bold tracking-tight">BEKA</div>
        <div className="text-[11px] uppercase tracking-wider text-orange-400 font-semibold flex items-center gap-1 mt-0.5">
          <KeyRound className="w-3 h-3" /> {user?.role === "admin" ? "Administrator console" : "Responder console"}
        </div>
      </div>
      <nav className="flex-1 overflow-y-auto p-3 space-y-1"><NavItems items={items} onNavigate={onNavigate} /></nav>
      <div className="p-3 border-t border-sidebar-border">
        <div className="px-3 pb-2 text-xs text-sidebar-foreground/60 truncate">{user?.full_name || user?.email}</div>
        <button onClick={signOut} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-sidebar-foreground/70 hover:bg-white/5">
          <LogOut className="w-4 h-4" /> Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex h-[100dvh] bg-background text-foreground overflow-hidden">
      <aside className="hidden lg:block w-64 flex-shrink-0 bg-sidebar text-sidebar-foreground border-r border-sidebar-border">{sidebar()}</aside>

      {open && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="w-64 bg-sidebar text-sidebar-foreground">{sidebar(() => setOpen(false))}</div>
          <button aria-label="Close menu" className="flex-1 bg-black/60" onClick={() => setOpen(false)} />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        <header className="flex items-center justify-between gap-3 px-4 h-14 border-b border-border bg-sidebar/60 flex-shrink-0">
          <button className="lg:hidden p-2 -ml-2" aria-label="Open menu" onClick={() => setOpen(true)}>{open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}</button>
          <div className="hidden lg:block text-sm text-muted-foreground">Gender-based violence response coordination</div>
          <div className="flex items-center gap-2"><NotificationDropdown /></div>
        </header>
        <main className="flex-1 overflow-y-auto p-4 lg:p-6"><div className="mx-auto w-full max-w-7xl"><Outlet /></div></main>
      </div>
    </div>
  );
}
