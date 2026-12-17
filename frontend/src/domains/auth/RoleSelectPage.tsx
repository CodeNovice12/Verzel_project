import { Link } from "react-router-dom";
import { CalendarPlus, ScanLine, Ticket } from "lucide-react";
import { Brand } from "../../ui/Brand";

const roles = [
  {
    key: "customer",
    label: "Cliente",
    desc: "Escolha um lugar, pague e receba o ingresso com QR code.",
    icon: Ticket,
  },
  {
    key: "organizer",
    label: "Organizador",
    desc: "Crie eventos a partir do catálogo e abra sessões.",
    icon: CalendarPlus,
  },
  {
    key: "gate",
    label: "Portaria",
    desc: "Valide ingressos na entrada e barre os já usados.",
    icon: ScanLine,
  },
];

export function RoleSelectPage() {
  return (
    <div className="mx-auto flex min-h-screen max-w-xl flex-col px-6 py-10">
      <Brand />
      <div className="flex flex-1 flex-col justify-center py-12">
        <h1 className="text-4xl font-bold text-ink sm:text-5xl">Como você quer entrar?</h1>
        <p className="mt-3 text-muted">
          Cada papel vê uma parte do sistema. Dá para testar os três com as contas de demonstração.
        </p>

        <ul className="mt-10 space-y-4">
          {roles.map((role) => (
            <li
              key={role.key}
              className="ticket-frame rounded-lg has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-plum"
            >
              <Link
                to={`/login?role=${role.key}`}
                className="ticket group grid grid-cols-[76px_1fr] items-center rounded-lg transition-colors hover:bg-marquee-soft focus-visible:outline-none"
                style={{ ["--cut" as string]: "76px" }}
              >
                <span className="ticket-perforation" aria-hidden />
                <span className="flex justify-center text-plum">
                  <role.icon className="h-7 w-7" aria-hidden />
                </span>
                <span className="py-5 pl-6 pr-5">
                  <span className="block font-display text-xl font-bold text-ink">{role.label}</span>
                  <span className="mt-1 block text-sm text-muted">{role.desc}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
