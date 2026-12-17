import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { loginRequest, fetchCurrentUser } from "./api";
import { useAuth } from "./AuthContext";
import { AuthLayout } from "../../ui/AuthLayout";
import { Alert, Button, Field, inputClass } from "../../ui/primitives";
import { roleLabels } from "../../ui/format";

// Accounts created by backend/seed.py. Shown so a reviewer can try each role.
const demoAccounts: Record<string, string> = {
  customer: "cliente@teste.com",
  organizer: "organizador@teste.com",
  gate: "portaria@teste.com",
};
const DEMO_PASSWORD = "senha123";

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const expectedRole = searchParams.get("role");
  const demoEmail = expectedRole ? demoAccounts[expectedRole] : undefined;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError("");
    setIsSubmitting(true);
    try {
      const token = await loginRequest(email, password);

      if (expectedRole) {
        const user = await fetchCurrentUser(token);
        if (user.role !== expectedRole) {
          setError(
            `Essa conta é de ${roleLabels[user.role]}, não de ${roleLabels[expectedRole]}. Volte e escolha o papel certo.`
          );
          setIsSubmitting(false);
          return;
        }
      }

      await login(token);
      navigate("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao entrar");
    } finally {
      setIsSubmitting(false);
    }
  }

  function fillDemo() {
    if (!demoEmail) return;
    setEmail(demoEmail);
    setPassword(DEMO_PASSWORD);
  }

  return (
    <AuthLayout
      aside={
        <>
          <p className="font-display text-4xl font-bold leading-tight">
            Do lugar marcado à catraca, cada ingresso só entra uma vez.
          </p>
          <p className="mt-4 text-white/60">
            Reserva com trava no banco, ingresso assinado e validação na portaria.
          </p>
        </>
      }
    >
      <Link
        to="/select-role"
        className="mb-8 inline-flex items-center gap-1.5 rounded-sm text-sm text-muted hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Trocar papel
      </Link>

      <h1 className="text-3xl font-bold text-ink">
        {expectedRole ? `Entrar como ${roleLabels[expectedRole]?.toLowerCase()}` : "Entrar"}
      </h1>
      <p className="mt-2 text-sm text-muted">Use seu e-mail e senha.</p>

      {demoEmail && (
        <div className="mt-6 flex items-center justify-between gap-3 rounded-md border border-marquee/50 bg-marquee-soft px-3 py-2.5 text-sm">
          <span className="text-ink">
            Conta de demonstração: <span className="font-medium">{demoEmail}</span>
          </span>
          <button
            type="button"
            onClick={fillDemo}
            className="shrink-0 rounded-sm font-semibold text-marquee-deep hover:underline"
          >
            Preencher
          </button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <Field label="E-mail" htmlFor="email">
          <input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            placeholder="voce@email.com"
            className={inputClass}
          />
        </Field>

        <Field label="Senha" htmlFor="password">
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className={inputClass}
          />
        </Field>

        {error && <Alert tone="error">{error}</Alert>}

        <Button type="submit" isLoading={isSubmitting} className="w-full">
          {isSubmitting ? "Entrando..." : "Entrar"}
        </Button>
      </form>

      {expectedRole === "customer" && (
        <p className="mt-6 text-sm text-muted">
          Ainda não tem conta?{" "}
          <Link to="/register?role=customer" className="rounded-sm font-semibold text-plum hover:underline">
            Criar conta
          </Link>
        </p>
      )}
    </AuthLayout>
  );
}
