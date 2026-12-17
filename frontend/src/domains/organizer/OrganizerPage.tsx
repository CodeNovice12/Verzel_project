import { useEffect, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { fetchEvents, type EventData } from "../events/api";
import { fetchCatalog, createEvent, createSession, type CatalogItem } from "./api";
import { AppShell } from "../../ui/AppShell";
import { Alert, Button, EmptyState, Field, PageHeader, inputClass } from "../../ui/primitives";
import { formatDateTime, formatPrice } from "../../ui/format";

export function OrganizerPage() {
  const { token, user } = useAuth();

  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [myEvents, setMyEvents] = useState<EventData[]>([]);
  const [selectedItem, setSelectedItem] = useState<CatalogItem | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  // formulário de sessão (por evento selecionado)
  const [sessionEventId, setSessionEventId] = useState<string | null>(null);
  const [venue, setVenue] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [capacity, setCapacity] = useState(20);
  const [price, setPrice] = useState("30.00");
  const [mode, setMode] = useState<"seat_map" | "quantity">("seat_map");

  async function loadData() {
    const [catalogData, eventsData] = await Promise.all([fetchCatalog(), fetchEvents()]);
    setCatalog(catalogData);
    setMyEvents(eventsData.filter((e) => e.organizer_id === user?.id));
  }

  useEffect(() => {
    loadData().catch(() => setError("Erro ao carregar dados"));
  }, []);

  async function handleCreateEvent(e: FormEvent) {
    e.preventDefault();
    if (!token || !selectedItem) return;
    setError("");
    setMessage("");
    try {
      await createEvent(selectedItem.title, selectedItem.external_ref, selectedItem.category, token);
      setMessage(`Evento "${selectedItem.title}" criado. Agora adicione uma sessão a ele.`);
      setSelectedItem(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar evento");
    }
  }

  async function handleCreateSession(e: FormEvent) {
    e.preventDefault();
    if (!token || !sessionEventId) return;
    setError("");
    setMessage("");
    try {
      await createSession(
        sessionEventId,
        { starts_at: startsAt, venue, capacity, price, mode },
        token
      );
      setMessage("Sessão criada. Ela já aparece em cartaz para os clientes.");
      setSessionEventId(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar sessão");
    }
  }

  return (
    <AppShell>
      <PageHeader
        title="Painel do organizador"
        description="Crie um evento a partir do catálogo e abra as sessões que vão a venda."
      />

      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        {message && <Alert tone="success">{message}</Alert>}
      </div>

      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[320px_minmax(0,1fr)]">
        <form onSubmit={handleCreateEvent} className="space-y-4 rounded-lg border border-line bg-white p-5">
          <h2 className="text-lg font-bold text-ink">Novo evento</h2>
          <Field label="Título do catálogo" htmlFor="catalog">
            <select
              id="catalog"
              value={selectedItem?.external_ref ?? ""}
              onChange={(e) =>
                setSelectedItem(catalog.find((c) => c.external_ref === e.target.value) ?? null)
              }
              required
              className={inputClass}
            >
              <option value="">Escolha um título</option>
              {catalog.map((item) => (
                <option key={item.external_ref} value={item.external_ref}>
                  {item.title} ({item.category})
                </option>
              ))}
            </select>
          </Field>
          <Button type="submit" disabled={!selectedItem} className="w-full">
            Criar evento
          </Button>
        </form>

        <section aria-labelledby="my-events">
          <h2 id="my-events" className="text-lg font-bold text-ink">
            Seus eventos
          </h2>

          {myEvents.length === 0 ? (
            <div className="mt-4">
              <EmptyState title="Você ainda não criou eventos">
                Escolha um título no catálogo ao lado para começar.
              </EmptyState>
            </div>
          ) : (
            <ul className="mt-4 space-y-4">
              {myEvents.map((event) => {
                const isOpen = sessionEventId === event.id;
                return (
                  <li key={event.id} className="rounded-lg border border-line bg-white">
                    <div className="flex items-center justify-between gap-4 p-5">
                      <div>
                        <p className="font-display text-xl font-bold text-ink">{event.title}</p>
                        <p className="text-sm text-muted">
                          {event.sessions.length === 1
                            ? "1 sessão"
                            : `${event.sessions.length} sessões`}
                        </p>
                      </div>
                      <Button
                        variant={isOpen ? "ghost" : "secondary"}
                        onClick={() => setSessionEventId(isOpen ? null : event.id)}
                        aria-expanded={isOpen}
                      >
                        {isOpen ? <X className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}
                        {isOpen ? "Fechar" : "Adicionar sessão"}
                      </Button>
                    </div>

                    {event.sessions.length > 0 && (
                      <ul className="divide-y divide-line border-t border-line px-5 text-sm">
                        {event.sessions.map((session) => (
                          <li key={session.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                            <span className="tabular text-ink">{formatDateTime(session.starts_at)}</span>
                            <span className="text-muted">{session.venue}</span>
                            <span className="tabular text-muted">
                              {session.capacity} lugares, {formatPrice(session.price)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {isOpen && (
                      <form
                        onSubmit={handleCreateSession}
                        className="grid gap-4 border-t border-line bg-paper/60 p-5 sm:grid-cols-2"
                      >
                        <Field label="Local" htmlFor={`venue-${event.id}`}>
                          <input
                            id={`venue-${event.id}`}
                            placeholder="Sala 1"
                            value={venue}
                            onChange={(e) => setVenue(e.target.value)}
                            required
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Data e hora" htmlFor={`starts-${event.id}`}>
                          <input
                            id={`starts-${event.id}`}
                            type="datetime-local"
                            value={startsAt}
                            onChange={(e) => setStartsAt(e.target.value)}
                            required
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Capacidade" htmlFor={`capacity-${event.id}`}>
                          <input
                            id={`capacity-${event.id}`}
                            type="number"
                            min={1}
                            value={capacity}
                            onChange={(e) => setCapacity(Number(e.target.value))}
                            required
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Preço (R$)" htmlFor={`price-${event.id}`}>
                          <input
                            id={`price-${event.id}`}
                            inputMode="decimal"
                            placeholder="30.00"
                            value={price}
                            onChange={(e) => setPrice(e.target.value)}
                            required
                            className={inputClass}
                          />
                        </Field>
                        <Field label="Tipo de venda" htmlFor={`mode-${event.id}`}>
                          <select
                            id={`mode-${event.id}`}
                            value={mode}
                            onChange={(e) => setMode(e.target.value as "seat_map" | "quantity")}
                            className={inputClass}
                          >
                            <option value="seat_map">Lugar marcado</option>
                            <option value="quantity">Pista (por quantidade)</option>
                          </select>
                        </Field>
                        <div className="flex items-end">
                          <Button type="submit" className="w-full">
                            Salvar sessão
                          </Button>
                        </div>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
