"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ApiError, login } from "@/lib/auth-api";
import { Checkbox, Field } from "./Field";
import { SocialButtons } from "./SocialButtons";
import { MilqWordmark } from "@/components/milk/MilqWordmark";
import { ArrowIcon, LockIcon, MailIcon } from "./icons";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Props = { onSwitch: () => void };

export function LoginForm({ onSwitch }: Props) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formMessage, setFormMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!EMAIL_RE.test(email.trim())) next.email = "Saisissez une adresse e-mail valide.";
    if (!password) next.password = "Le mot de passe est requis.";
    setErrors(next);
    setFormMessage(null);
    if (Object.keys(next).length) return;

    setLoading(true);
    try {
      await login({ email: email.trim(), password, remember });
      // back to the page that required sign-in (same-site paths only), else the dashboard
      const next = new URLSearchParams(window.location.search).get("next");
      router.push(next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard");
    } catch (err) {
      const text = err instanceof ApiError ? err.message : "Une erreur est survenue.";
      setFormMessage({ kind: "error", text });
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="auth-form">
      <header className="auth-header">
        <MilqWordmark className="auth-wordmark" />
        <h1 className="auth-title">
          Connexion
        </h1>
        <p className="auth-subtitle">Connectez-vous pour suivre la réception, les lots et la ligne de traitement.</p>
      </header>

      <div className="auth-fields">
        <Field
          label="Adresse e-mail"
          type="email"
          icon={<MailIcon />}
          placeholder="nom@laiterie.tn"
          autoComplete="email"
          value={email}
          onChange={setEmail}
          error={errors.email}
        />
        <Field
          label="Mot de passe"
          type="password"
          icon={<LockIcon />}
          placeholder="••••••••••••"
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          error={errors.password}
        />
      </div>

      <div className="auth-rowBetween">
        <Checkbox checked={remember} onChange={setRemember}>
          Se souvenir de moi
        </Checkbox>
        <button type="button" className="auth-linkMuted">
          Mot de passe oublié ?
        </button>
      </div>

      {formMessage && (
        <p className={formMessage.kind === "error" ? "auth-formError" : "auth-formInfo"} role="alert">
          {formMessage.text}
        </p>
      )}

      <button type="submit" className="auth-primary" disabled={loading}>
        {loading ? <span className="auth-spinner" aria-label="Connexion en cours" /> : (
          <>
            Se connecter <ArrowIcon width={17} height={17} />
          </>
        )}
      </button>

      <SocialButtons
        label="Ou continuer avec"
        onSelect={(p) => setFormMessage({ kind: "info", text: `Connexion avec ${p} bientôt disponible.` })}
      />

      <p className="auth-switchText">
        Pas encore de compte ?{" "}
        <button type="button" className="auth-switchLink" onClick={onSwitch}>
          Créer un compte
        </button>
      </p>
    </form>
  );
}
