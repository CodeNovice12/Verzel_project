import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MapPin } from "lucide-react";
import { fetchEvents, type EventData, type SessionData } from "./api";
import { useAuth } from "../auth/AuthContext";
import { AppShell } from "../../ui/AppShell";
import { Alert, EmptyState, LoadingState, PageHeader } from "../../ui/primitives";
import { dateParts, formatPrice, formatTime } from "../../ui/format";

const modeLabels: Record<SessionData["mode"], string> = {
  seat_map: "Lugar marcado",
  quantity: "Pista",
};

const descriptionByRole: Record<string, string> = {
  customer: "Escolha uma sessão para ver os lugares livres.",
  organizer: "É isso que os clientes veem. Crie eventos e sessões no painel.",
  gate: "Sessões em cartaz. A validação fica na aba Portaria.",
};

export function EventsPage() {
  const [events, setEvents] = useState<EventData[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const { user } = useAuth();

  useEffect(() => {
    fetchEvents()
      .then(setEvents)
      .catch(() => setError("Não foi possível carregar os eventos. Confira se a API está no ar."))
      .finally(() => setIsLoading(false));
  }, []);

  return (
    <AppShell>
      <PageHeader title="Em cartaz" description={user ? descriptionByRole[user.role] : undefined} />

      {isLoading && <LoadingState label="Carregando eventos..." />}
      {error && <Alert tone="error">{error}</Alert>}

      {!isLoading && !error && events.length === 0 && (
        <EmptyState title="Nenhum evento publicado ainda">
          {user?.role === "organizer" ? (
            <Link to="/organizer" className="font-semibold text-plum hover:underline">
              Criar o primeiro evento no painel
            </Link>
          ) : (
            "Assim que um organizador publicar uma sessão, ela aparece aqui."
          )}
        </EmptyState>
      )}

      <div className="space-y-10">
        {events.map((event) => (
          <section key={event.id} aria-labelledby={`event-${event.id}`}>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line pb-3">
              <h2 id={`event-${event.id}`} className="text-2xl font-bold text-ink">
                {event.title}
              </h2>
              <span className="text-sm capitalize text-muted">{event.category}</span>
            </div>

            {event.sessions.length === 0 ? (
              <p className="py-4 text-sm text-muted">Nenhuma sessão aberta para este evento.</p>
            ) : (
              <ul className="divide-y divide-line">
                {event.sessions.map((session) => {
                  const date = dateParts(session.starts_at);
                  return (
                    <li key={session.id} className="flex items-center gap-5 py-4">
                      <div className="w-14 shrink-0 text-center leading-none">
                        <p className="font-display text-3xl font-bold tabular text-plum">{date.day}</p>
                        <p className="mt-1 text-xs capitalize text-muted">
                          {date.month}, {date.weekday}
                        </p>
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-ink">
                          {formatTime(session.starts_at)}
                          <span className="ml-2 text-sm font-normal text-muted">
                            {modeLabels[session.mode]}
                          </span>
                        </p>
                        <p className="mt-0.5 flex items-center gap-1 truncate text-sm text-muted">
                          <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
                          {session.venue}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold tabular text-ink sm:hidden">
                          {formatPrice(session.price)}
                        </p>
                      </div>

                      <p className="hidden font-semibold tabular text-ink sm:block">
                        {formatPrice(session.price)}
                      </p>

                      {user?.role === "customer" && (
                        <Link
                          to={`/sessions/${session.id}/reserve`}
                          className="shrink-0 rounded-md bg-plum px-4 py-2 text-sm font-semibold text-white hover:bg-plum-hover"
                        >
                          Escolher lugar
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ))}
      </div>
    </AppShell>
  );
}
