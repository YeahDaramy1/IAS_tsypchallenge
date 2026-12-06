"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ApiError, register, type SignupRole } from "@/lib/auth-api";
import { Checkbox, Field } from "./Field";
import { SocialButtons } from "./SocialButtons";
import { MilqWordmark } from "@/components/milk/MilqWordmark";
import { ArrowIcon, LockIcon, MailIcon, UserIcon } from "./icons";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Errors = {
  fullName?: string;
  email?: string;
  password?: string;
  confirm?: string;
  role?: string;
  terms?: string;
};

const ROLE_OPTIONS: { value: SignupRole; label: string; hint: string }[] = [
  { value: "technicien", label: "Technicien", hint: "Équipements, NEP, interventions" },
  { value: "controle_qualite", label: "Contrôle qualité", hint: "Réception, lots, analyses" },
];

type Props = { onSwitch: () => void };

export function SignupForm({ onSwitch }: Props) {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [role, setRole] = useState<SignupRole | null>(null);
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formMessage, setFormMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    if (fullName.trim().length < 2) next.fullName = "Saisissez votre nom complet.";
    if (!EMAIL_RE.test(email.trim())) next.email = "Saisissez une adresse e-mail valide.";
    if (password.length < 8) next.password = "Au moins 8 caractères.";
    if (confirm !== password) next.confirm = "Les mots de passe ne correspondent pas.";
    if (!role) next.role = "Choisissez votre rôle.";
    if (!terms) next.terms = "Vous devez accepter les conditions et la politique de confidentialité.";
    setErrors(next);
    setFormMessage(null);
    if (Object.keys(next).length || !role) return;

    setLoading(true);
    try {
      await register({ fullName: fullName.trim(), email: email.trim(), password, role });
      router.push("/dashboard");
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
          Créer un compte
        </h1>
        <p className="auth-subtitle">Rejoignez l’espace de travail de votre laiterie.</p>
      </header>

      <div className="auth-fields">
        <Field
          label="Nom complet"
          icon={<UserIcon />}
          placeholder="Amira Ben Salah"
          autoComplete="name"
          value={fullName}
          onChange={setFullName}
          error={errors.fullName}
        />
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
        <div className="auth-twoCols">
          <Field
            label="Mot de passe"
            type="password"
            icon={<LockIcon />}
            placeholder="••••••••"
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
            error={errors.password}
          />
          <Field
            label="Confirmer le mot de passe"
            type="password"
            icon={<LockIcon />}
            placeholder="••••••••"
            autoComplete="new-password"
            value={confirm}
            onChange={setConfirm}
            error={errors.confirm}
          />
        </div>
        <fieldset className="auth-field auth-roleSet">
          <legend className="auth-label">Rôle</legend>
          <div className="auth-roles" role="radiogroup" aria-label="Rôle">
            {ROLE_OPTIONS.map((o) => (
              <label key={o.value} className={`auth-role ${role === o.value ? "auth-roleOn" : ""}`}>
                <input
                  type="radio"
                  name="role"
                  value={o.value}
                  checked={role === o.value}
                  onChange={() => setRole(o.value)}
                />
                <span className="auth-roleName">{o.label}</span>
                <span className="auth-roleHint">{o.hint}</span>
              </label>
            ))}
          </div>
          {errors.role && <p className="auth-error">{errors.role}</p>}
        </fieldset>
      </div>

      <Checkbox checked={terms} onChange={setTerms} error={errors.terms}>
        J’accepte les conditions d’utilisation et la politique de confidentialité
      </Checkbox>

      {formMessage && (
        <p className={formMessage.kind === "error" ? "auth-formError" : "auth-formInfo"} role="alert">
          {formMessage.text}
        </p>
      )}

      <button type="submit" className="auth-primary" disabled={loading}>
        {loading ? <span className="auth-spinner" aria-label="Création du compte" /> : (
          <>
            Créer le compte <ArrowIcon width={17} height={17} />
          </>
        )}
      </button>

      <SocialButtons
        label="Ou s’inscrire avec"
        onSelect={(p) => setFormMessage({ kind: "info", text: `Inscription avec ${p} bientôt disponible.` })}
      />

      <p className="auth-switchText">
        Déjà un compte ?{" "}
        <button type="button" className="auth-switchLink" onClick={onSwitch}>
          Se connecter
        </button>
      </p>
    </form>
  );
}
