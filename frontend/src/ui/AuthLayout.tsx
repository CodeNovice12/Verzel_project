import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Brand } from "./Brand";

export function AuthLayout({ aside, children }: { aside: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="hidden flex-col justify-between bg-ink p-12 text-white lg:flex">
        <Link to="/select-role" className="self-start rounded-sm">
          <Brand tone="light" />
        </Link>
        <div className="max-w-md">{aside}</div>
        <p className="text-xs text-white/40">Projeto de portfólio. Pagamentos são simulados.</p>
      </aside>

      <div className="flex flex-col px-6 py-10 sm:px-12">
        <Link to="/select-role" className="self-start rounded-sm lg:hidden">
          <Brand />
        </Link>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </div>
    </div>
  );
}
