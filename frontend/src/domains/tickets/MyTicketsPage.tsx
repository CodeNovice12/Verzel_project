import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { fetchEvents, type EventData, type SessionData } from "../events/api";
import { fetchMyTickets, type TicketData } from "./api";
import { AppShell } from "../../ui/AppShell";
import { Alert, EmptyState, LoadingState, PageHeader } from "../../ui/primitives";
import { formatDateTime } from "../../ui/format";

// The QR code is a signed JWT. Reading its payload (without verifying it) is
// enough to show which session the ticket is for; the backend still verifies
// the signature at the gate.
function readSessionId(qrSignature: string): string | null {
  try {
    const payload = qrSignature.split(".")[1];
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(json).session_id ?? null;
  } catch {
    return null;
  }
}

type SessionIndex = Record<string, { event: EventData; session: SessionData }>;

function CopyCodeButton({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold text-plum hover:bg-plum-soft"
    >
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
      {copied ? "Código copiado" : "Copiar código"}
    </button>
  );
}

export function MyTicketsPage() {
  const { token } = useAuth();
  const [tickets, setTickets] = useState<TicketData[]>([]);
  const [sessions, setSessions] = useState<SessionIndex>({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;
    fetchMyTickets(token)
      .then(setTickets)
      .catch(() => setError("Erro ao carregar ingressos"))
      .finally(() => setIsLoading(false));
  }, [token]);

  useEffect(() => {
    fetchEvents()
      .then((events) => {
        const index: SessionIndex = {};
        for (const event of events) {
          for (const session of event.sessions) index[session.id] = { event, session };
        }
        setSessions(index);
      })
      .catch(() => undefined);
  }, []);

  return (
    <AppShell>
      <PageHeader
        title="Meus ingressos"
        description="Mostre o QR code na entrada. Cada ingresso vale uma única entrada."
      />

      {isLoading && <LoadingState label="Carregando ingressos..." />}
      {error && <Alert tone="error">{error}</Alert>}

      {!isLoading && !error && tickets.length === 0 && (
        <EmptyState title="Você ainda não tem ingressos">
          <Link to="/" className="font-semibold text-plum hover:underline">
            Ver eventos em cartaz
          </Link>
        </EmptyState>
      )}

      <ul className="space-y-6">
        {tickets.map((ticket) => {
          const sessionId = readSessionId(ticket.qr_signature);
          const info = sessionId ? sessions[sessionId] : undefined;
          const isUsed = ticket.status === "used";

          return (
            <li key={ticket.id} className="ticket-frame">
              <article
                className={`ticket ticket-stack grid rounded-lg sm:grid-cols-[minmax(0,1fr)_200px] ${
                  isUsed ? "opacity-70" : ""
                }`}
                style={{ ["--cut" as string]: "calc(100% - 200px)", ["--stub-h" as string]: "228px" }}
              >
                <span className="ticket-perforation" aria-hidden />

                <div className="p-6 sm:p-7">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-2xl font-bold text-ink">{info?.event.title ?? "Ingresso"}</h2>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        isUsed ? "bg-line/70 text-muted" : "bg-ok-soft text-ok"
                      }`}
                    >
                      {isUsed ? "Usado" : "Válido"}
                    </span>
                  </div>

                  {info ? (
                    <dl className="mt-5 grid grid-cols-2 gap-4 text-sm">
                      <div>
                        <dt className="text-muted">Quando</dt>
                        <dd className="mt-0.5 font-medium tabular text-ink">
                          {formatDateTime(info.session.starts_at)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted">Onde</dt>
                        <dd className="mt-0.5 font-medium text-ink">{info.session.venue}</dd>
                      </div>
                    </dl>
                  ) : (
                    <p className="mt-4 text-sm text-muted">Detalhes da sessão indisponíveis.</p>
                  )}

                  <p className="mt-5 text-xs text-muted">
                    Ingresso <span className="tabular">{ticket.id.slice(0, 8)}</span>
                  </p>
                </div>

                <div className="flex flex-col items-center justify-center gap-3 p-5">
                  <QRCodeSVG
                    value={ticket.qr_signature}
                    size={136}
                    fgColor="#1E1B2E"
                    aria-label="QR code do ingresso"
                  />
                  <CopyCodeButton code={ticket.qr_signature} />
                </div>
              </article>
            </li>
          );
        })}
      </ul>
    </AppShell>
  );
}
