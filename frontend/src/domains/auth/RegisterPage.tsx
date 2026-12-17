import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { registerRequest } from "./api";
import { AuthLayout } from "../../ui/AuthLayout";
import { Alert, Button, Field, inputClass } from "../../ui/primitives";
import { roleLabels } from "../../ui/format";

export function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const role = searchParams.get("role") || "customer";

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();

    setError("");
    setMessage("");

    if (password !== confirmPassword) {
      setError("As senhas não coincidem.");
      return;
    }

    if (password.length < 6) {
      setError("A senha deve possuir pelo menos 6 caracteres.");
      return;
    }

    setIsSubmitting(true);

    try {
      await registerRequest(name, email, password, role);

      setMessage("Conta criada. Levando você para o login...");

      setTimeout(() => {
        navigate(`/login?role=${role}`);
      }, 1200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao realizar cadastro");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthLayout
      aside={
        <>
          <p className="font-display text-4xl font-bold leading-tight">
            Seus ingressos ficam guardados na sua conta, prontos para a portaria.
          </p>
          <p className="mt-4 text-white/60">Cada ingresso tem um QR code assinado que vale uma entrada.</p>
        </>
      }
    >
      <h1 className="text-3xl font-bold text-ink">Criar conta</h1>
      <p className="mt-2 text-sm text-muted">
        Você vai entrar como {(roleLabels[role] ?? role).toLowerCase()}.
      </p>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <Field label="Nome" htmlFor="name">
          <input
            id="name"
            type="text"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            className={inputClass}
          />
        </Field>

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

        <Field label="Senha" htmlFor="password" hint="Pelo menos 6 caracteres.">
          <input
            id="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className={inputClass}
          />
        </Field>

        <Field label="Confirmar senha" htmlFor="confirm-password">
          <input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            className={inputClass}
          />
        </Field>

        {error && <Alert tone="error">{error}</Alert>}
        {message && <Alert tone="success">{message}</Alert>}

        <Button type="submit" isLoading={isSubmitting} className="w-full">
          {isSubmitting ? "Criando conta..." : "Criar conta"}
        </Button>
      </form>

      <p className="mt-6 text-sm text-muted">
        Já tem conta?{" "}
        <Link to={`/login?role=${role}`} className="rounded-sm font-semibold text-plum hover:underline">
          Entrar
        </Link>
      </p>
    </AuthLayout>
  );
}
