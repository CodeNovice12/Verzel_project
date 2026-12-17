import type { ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { LogOut } from "lucide-react";
import { useAuth } from "../domains/auth/AuthContext";
import { Brand } from "./Brand";
import { roleLabels } from "./format";

const navByRole: Record<string, { to: string; label: string }[]> = {
  customer: [
    { to: "/", label: "Eventos" },
    { to: "/my-tickets", label: "Meus ingressos" },
  ],
  organizer: [
    { to: "/", label: "Eventos" },
    { to: "/organizer", label: "Painel" },
  ],
  gate: [
    { to: "/", label: "Eventos" },
    { to: "/gate", label: "Portaria" },
  ],
};

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const links = user ? navByRole[user.role] ?? [] : [];

  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-8 gap-y-3 px-4 py-3 sm:px-6">
          <Link to="/" className="rounded-sm">
            <Brand />
          </Link>

          <nav aria-label="Principal" className="order-3 flex w-full gap-1 sm:order-none sm:w-auto">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                end
                className={({ isActive }) =>
                  `rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive ? "bg-plum-soft text-plum" : "text-muted hover:text-ink"
                  }`
                }
              >
                {link.label}
              </NavLink>
            ))}
          </nav>

          {user && (
            <div className="ml-auto flex items-center gap-3">
              <div className="text-right leading-tight">
                <p className="text-sm font-medium text-ink">{user.name}</p>
                <p className="text-xs text-muted">{roleLabels[user.role]}</p>
              </div>
              <button
                onClick={logout}
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm text-muted hover:bg-plum-soft hover:text-ink"
              >
                <LogOut className="h-4 w-4" aria-hidden />
                Sair
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">{children}</main>
    </div>
  );
}
