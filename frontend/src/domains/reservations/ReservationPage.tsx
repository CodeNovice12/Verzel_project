import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, XCircle } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { fetchEvents, type EventData, type SessionData } from "../events/api";
import { fetchSeats, createReservation, payReservation, type PaymentResult } from "./api";
import { AppShell } from "../../ui/AppShell";
import { Alert, Button, EmptyState, LoadingState } from "../../ui/primitives";
import { formatDateTime, formatPrice } from "../../ui/format";

interface Seat {
  id: string;
  code: string;
  status: "available" | "reserved" | "sold";
}

type Step = "choosing" | "paying" | "done";

const steps: { key: Step; label: string }[] = [
  { key: "choosing", label: "Lugar" },
  { key: "paying", label: "Pagamento" },
  { key: "done", label: "Ingresso" },
];

// "B10" -> { row: "B", number: 10 }
function splitCode(code: string) {
  const match = code.match(/^([A-Za-z]+)(\d+)$/);
  return match ? { row: match[1], number: Number(match[2]) } : { row: "", number: 0 };
}

function groupByRow(seats: Seat[]) {
  const rows = new Map<string, Seat[]>();
  for (const seat of seats) {
    const { row } = splitCode(seat.code);
    rows.set(row, [...(rows.get(row) ?? []), seat]);
  }
  return [...rows.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([row, list]) => ({
      row,
      seats: list.sort((a, b) => splitCode(a.code).number - splitCode(b.code).number),
    }));
}

const seatStyles: Record<Seat["status"] | "selected", string> = {
  available: "border-line bg-white text-ink hover:border-plum hover:bg-plum-soft",
  selected: "border-marquee bg-marquee text-ink",
  reserved: "border-transparent bg-line/60 text-muted line-through",
  sold: "border-transparent bg-ink/80 text-white/50",
};

const seatStatusLabels: Record<Seat["status"], string> = {
  available: "livre",
  reserved: "reservado",
  sold: "vendido",
};

function Stepper({ current }: { current: Step }) {
  const currentIndex = steps.findIndex((s) => s.key === current);
  return (
    <ol className="flex items-center gap-3 text-sm" aria-label="Etapas da compra">
      {steps.map((step, index) => {
        const isDone = index < currentIndex;
        const isCurrent = index === currentIndex;
        return (
          <li key={step.key} className="flex items-center gap-3" aria-current={isCurrent ? "step" : undefined}>
            <span
              className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                isCurrent ? "bg-plum text-white" : isDone ? "bg-plum-soft text-plum" : "bg-line/60 text-muted"
              }`}
            >
              {index + 1}
            </span>
            <span className={isCurrent ? "font-semibold text-ink" : "text-muted"}>{step.label}</span>
            {index < steps.length - 1 && <span className="h-px w-6 bg-line" aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}

export function ReservationPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { token } = useAuth();

  const [seats, setSeats] = useState<Seat[]>([]);
  const [session, setSession] = useState<{ event: EventData; session: SessionData } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [step, setStep] = useState<Step>("choosing");
  const [selectedSeat, setSelectedSeat] = useState<Seat | null>(null);
  const [reservationId, setReservationId] = useState<string | null>(null);
  const [payment, setPayment] = useState<PaymentResult | null>(null);
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (!sessionId || !token) return;
    fetchSeats(sessionId, token)
      .then(setSeats)
      .catch(() => setError("Erro ao carregar assentos"))
      .finally(() => setIsLoading(false));
  }, [sessionId, token]);

  // Event title, venue and price for the summary. Seats still work without it.
  useEffect(() => {
    fetchEvents()
      .then((events) => {
        for (const event of events) {
          const found = event.sessions.find((s) => s.id === sessionId);
          if (found) setSession({ event, session: found });
        }
      })
      .catch(() => undefined);
  }, [sessionId]);

  const rows = useMemo(() => groupByRow(seats), [seats]);

  async function handleReserve() {
    if (!sessionId || !token || !selectedSeat) return;
    setError("");
    setIsBusy(true);
    try {
      const reservation = await createReservation(sessionId, selectedSeat.id, token);
      setReservationId(reservation.id);
      setStep("paying");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao reservar");
      // Someone else may have taken the seat: refresh the map.
      if (token) fetchSeats(sessionId, token).then(setSeats).catch(() => undefined);
      setSelectedSeat(null);
    } finally {
      setIsBusy(false);
    }
  }

  async function handlePay() {
    if (!reservationId || !token) return;
    setError("");
    setIsBusy(true);
    try {
      const result = await payReservation(reservationId, token);
      setPayment(result);
      setStep("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro no pagamento");
    } finally {
      setIsBusy(false);
    }
  }

  function chooseAnotherSeat() {
    if (!sessionId || !token) return;
    setPayment(null);
    setReservationId(null);
    setSelectedSeat(null);
    setStep("choosing");
    fetchSeats(sessionId, token).then(setSeats).catch(() => setError("Erro ao carregar assentos"));
  }

  const paymentApproved = payment?.status === "confirmed";

  return (
    <AppShell>
      <Link
        to="/"
        className="mb-6 inline-flex items-center gap-1.5 rounded-sm text-sm text-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Voltar para eventos
      </Link>

      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-ink sm:text-4xl">
            {session?.event.title ?? "Escolha seu lugar"}
          </h1>
          {session && (
            <p className="mt-2 text-muted">
              {session.session.venue}, {formatDateTime(session.session.starts_at)}
            </p>
          )}
        </div>
        <Stepper current={step} />
      </div>

      {error && (
        <div className="mb-6">
          <Alert tone="error">{error}</Alert>
        </div>
      )}

      {isLoading && <LoadingState label="Carregando lugares..." />}

      {!isLoading && step === "choosing" && seats.length === 0 && (
        <EmptyState title="Nenhum lugar para escolher">
          Essa sessão não tem mapa de assentos.
        </EmptyState>
      )}

      {!isLoading && step === "choosing" && seats.length > 0 && (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="overflow-x-auto rounded-lg border border-line bg-white p-6">
            <div className="mx-auto w-fit min-w-full">
              <div className="mx-auto mb-8 w-4/5 border-t-4 border-plum/30 pt-2 text-center text-xs text-muted">
                Tela
              </div>
              <div className="space-y-2">
                {rows.map(({ row, seats: rowSeats }) => (
                  <div key={row} className="flex items-center justify-center gap-2">
                    <span className="w-5 text-center text-xs font-semibold text-muted">{row}</span>
                    {rowSeats.map((seat) => {
                      const isSelected = selectedSeat?.id === seat.id;
                      const style = isSelected ? seatStyles.selected : seatStyles[seat.status];
                      return (
                        <button
                          key={seat.id}
                          type="button"
                          disabled={seat.status !== "available"}
                          onClick={() => setSelectedSeat(isSelected ? null : seat)}
                          aria-pressed={isSelected}
                          aria-label={`Lugar ${seat.code}, ${seatStatusLabels[seat.status]}`}
                          className={`h-9 w-9 shrink-0 rounded-t-lg rounded-b-sm border text-xs font-medium tabular transition-colors disabled:cursor-not-allowed ${style}`}
                        >
                          {splitCode(seat.code).number || seat.code}
                        </button>
                      );
                    })}
                    <span className="w-5" aria-hidden />
                  </div>
                ))}
              </div>
            </div>

            <ul className="mt-8 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-muted">
              <li className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm border border-line bg-white" /> Livre
              </li>
              <li className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm bg-marquee" /> Sua escolha
              </li>
              <li className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm bg-line/60" /> Reservado
              </li>
              <li className="flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm bg-ink/80" /> Vendido
              </li>
            </ul>
          </div>

          <aside className="h-fit rounded-lg border border-line bg-white p-5 lg:sticky lg:top-6">
            <p className="text-sm text-muted">Lugar escolhido</p>
            <p className="mt-1 font-display text-4xl font-bold text-ink">{selectedSeat?.code ?? "Nenhum"}</p>
            {session && (
              <p className="mt-4 flex justify-between border-t border-line pt-4 text-sm">
                <span className="text-muted">Valor</span>
                <span className="font-semibold tabular">{formatPrice(session.session.price)}</span>
              </p>
            )}
            <Button
              onClick={handleReserve}
              disabled={!selectedSeat}
              isLoading={isBusy}
              className="mt-5 w-full"
            >
              {selectedSeat ? `Reservar ${selectedSeat.code}` : "Escolha um lugar no mapa"}
            </Button>
          </aside>
        </div>
      )}

      {step === "paying" && (
        <div className="max-w-md rounded-lg border border-line bg-white p-6">
          <p className="text-sm text-muted">Lugar reservado para você</p>
          <p className="mt-1 font-display text-4xl font-bold text-ink">{selectedSeat?.code}</p>
          {session && (
            <p className="mt-4 flex justify-between border-t border-line pt-4 text-sm">
              <span className="text-muted">Total</span>
              <span className="font-semibold tabular">{formatPrice(session.session.price)}</span>
            </p>
          )}
          <Button onClick={handlePay} isLoading={isBusy} className="mt-5 w-full">
            {session ? `Pagar ${formatPrice(session.session.price)}` : "Pagar agora"}
          </Button>
          <p className="mt-3 text-xs text-muted">
            O pagamento é simulado e recusa cerca de 15% das tentativas, para mostrar esse caminho também.
          </p>
        </div>
      )}

      {step === "done" && payment && (
        <div className="max-w-md rounded-lg border border-line bg-white p-6">
          {paymentApproved ? (
            <>
              <CheckCircle2 className="h-8 w-8 text-ok" aria-hidden />
              <h2 className="mt-3 text-2xl font-bold text-ink">Ingresso emitido</h2>
              <p className="mt-2 text-muted">{payment.message}</p>
              <Link
                to="/my-tickets"
                className="mt-6 inline-flex w-full items-center justify-center rounded-md bg-plum px-4 py-2.5 text-sm font-semibold text-white hover:bg-plum-hover"
              >
                Ver meus ingressos
              </Link>
            </>
          ) : (
            <>
              <XCircle className="h-8 w-8 text-bad" aria-hidden />
              <h2 className="mt-3 text-2xl font-bold text-ink">Pagamento recusado</h2>
              <p className="mt-2 text-muted">{payment.message}</p>
              <Button onClick={chooseAnotherSeat} variant="secondary" className="mt-6 w-full">
                Escolher lugar de novo
              </Button>
            </>
          )}
        </div>
      )}
    </AppShell>
  );
}
