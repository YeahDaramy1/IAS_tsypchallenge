"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ApiError, register, type SignupRole } from "@/lib/auth-api";
import { Checkbox, Field } from "./Field";
import { SocialButtons } from "./SocialButtons";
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
  { value: "technicien", label: "Technician", hint: "Equipment, CIP, interventions" },
  { value: "controle_qualite", label: "Quality Control", hint: "Reception, batches, analyses" },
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
    if (fullName.trim().length < 2) next.fullName = "Enter your full name.";
    if (!EMAIL_RE.test(email.trim())) next.email = "Enter a valid email address.";
    if (password.length < 8) next.password = "At least 8 characters.";
    if (confirm !== password) next.confirm = "Passwords do not match.";
    if (!role) next.role = "Choose your role.";
    if (!terms) next.terms = "You must accept the Terms & Privacy Policy.";
    setErrors(next);
    setFormMessage(null);
    if (Object.keys(next).length || !role) return;

    setLoading(true);
    try {
      await register({ fullName: fullName.trim(), email: email.trim(), password, role });
      router.push("/dashboard");
    } catch (err) {
      const text = err instanceof ApiError ? err.message : "Something went wrong.";
      setFormMessage({ kind: "error", text });
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="auth-form">
      <header className="auth-header">
        <h1 className="auth-title">
          Create <span className="auth-accent">Account</span>
        </h1>
        <p className="auth-subtitle">Join us today to access your secure workspace</p>
      </header>

      <div className="auth-fields">
        <Field
          label="Full Name"
          icon={<UserIcon />}
          placeholder="Alex Johnson"
          autoComplete="name"
          value={fullName}
          onChange={setFullName}
          error={errors.fullName}
        />
        <Field
          label="Email Address"
          type="email"
          icon={<MailIcon />}
          placeholder="name@domain.com"
          autoComplete="email"
          value={email}
          onChange={setEmail}
          error={errors.email}
        />
        <div className="auth-twoCols">
          <Field
            label="Password"
            type="password"
            icon={<LockIcon />}
            placeholder="••••••••"
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
            error={errors.password}
          />
          <Field
            label="Confirm Password"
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
          <legend className="auth-label">Role</legend>
          <div className="auth-roles" role="radiogroup" aria-label="Role">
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
        I agree to the Terms &amp; Privacy Policy
      </Checkbox>

      {formMessage && (
        <p className={formMessage.kind === "error" ? "auth-formError" : "auth-formInfo"} role="alert">
          {formMessage.text}
        </p>
      )}

      <button type="submit" className="auth-primary" disabled={loading}>
        {loading ? <span className="auth-spinner" aria-label="Creating account" /> : (
          <>
            Create Account <ArrowIcon width={17} height={17} />
          </>
        )}
      </button>

      <SocialButtons
        label="Or sign up with"
        onSelect={(p) => setFormMessage({ kind: "info", text: `${p} sign-up is coming soon.` })}
      />

      <p className="auth-switchText">
        Already have an account?{" "}
        <button type="button" className="auth-switchLink" onClick={onSwitch}>
          Sign In
        </button>
      </p>
    </form>
  );
}
