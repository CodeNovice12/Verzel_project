import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, ScanLine, XCircle } from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { fetchEvents, type EventData } from "../events/api";
import { validateTicket, type ValidationResult } from "./api";
import { AppShell } from "../../ui/AppShell";
import { Alert, Button, Field, PageHeader, inputClass } from "../../ui/primitives";
import { formatDateTime } from "../../ui/format";

const resultView: Record<
  ValidationResult["result"],
  { title: string; icon: typeof CheckCircle2; panel: string; iconColor: string }
> = {
  valid: { title: "Pode entrar", icon: CheckCircle2, panel: "border-ok bg-ok-soft", iconColor: "text-ok" },
  already_used: {
    title: "Ingresso já usado",
    icon: AlertTriangle,
    panel: "border-warn bg-warn-soft",
    iconColor: "text-warn",
  },
  wrong_event: {
    title: "Ingresso de outra sessão",
    icon: XCircle,
    panel: "border-bad bg-bad-soft",
    iconColor: "text-bad",
  },
  invalid: { title: "Ingresso inválido", icon: XCircle, panel: "border-bad bg-bad-soft", iconColor: "text-bad" },
};

export function GatePage() {
  const { token } = useAuth();
  const [code, setCode] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [events, setEvents] = useState<EventData[]>([]);
  const [result, setResult] = useState<ValidationResult | null>(null);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    fetchEvents()
      .then(setEvents)
      .catch(() => setError("Não foi possível carregar as sessões."));
  }, []);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setError("");
    setResult(null);
    setIsSubmitting(true);
    try {
      const res = await validateTicket(code.trim(), sessionId, token);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao validar");
    } finally {
      setIsSubmitting(false);
    }
  }

  const view = result ? resultView[result.result] : null;

  return (
    <AppShell>
      <PageHeader
        title="Portaria"
        description="Escolha a sessão que você está atendendo e cole o código do QR do cliente."
      />

      <div className="grid gap-8 lg:grid-cols-2">
        <form onSubmit={handleSubmit} className="space-y-5 rounded-lg border border-line bg-white p-6">
          <Field label="Sessão" htmlFor="session">
            <select
              id="session"
              value={sessionId}
              onChange={(e) => setSessionId(e.target.value)}
              required
              className={inputClass}
            >
              <option value="">Escolha a sessão</option>
              {events.map((event) => (
                <optgroup key={event.id} label={event.title}>
                  {event.sessions.map((session) => (
                    <option key={session.id} value={session.id}>
                      {session.venue}, {formatDateTime(session.starts_at)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>

          <Field
            label="Código do ingresso"
            htmlFor="code"
            hint="Num leitor de QR, o código chega aqui sozinho. Na demonstração, copie em Meus ingressos."
          >
            <textarea
              id="code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              required
              rows={4}
              spellCheck={false}
              className={`${inputClass} font-mono text-xs`}
            />
          </Field>

          {error && <Alert tone="error">{error}</Alert>}

          <Button type="submit" isLoading={isSubmitting} className="w-full">
            {isSubmitting ? "Validando..." : "Validar ingresso"}
          </Button>
        </form>

        <div aria-live="polite">
          {view && result ? (
            <div
              key={`${result.result}-${result.message}`}
              className={`flex h-full min-h-64 animate-result-in flex-col items-center justify-center rounded-lg border-2 p-8 text-center ${view.panel}`}
            >
              <view.icon className={`h-16 w-16 ${view.iconColor}`} aria-hidden />
              <p className="mt-4 font-display text-3xl font-bold text-ink">{view.title}</p>
              <p className="mt-2 max-w-xs text-sm text-ink/70">{result.message}</p>
            </div>
          ) : (
            <div className="flex h-full min-h-64 flex-col items-center justify-center rounded-lg border-2 border-dashed border-line p-8 text-center text-muted">
              <ScanLine className="h-12 w-12" aria-hidden />
              <p className="mt-3 text-sm">O resultado da validação aparece aqui.</p>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
