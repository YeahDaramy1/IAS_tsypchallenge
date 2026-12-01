"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ApiError, login } from "@/lib/auth-api";
import { Checkbox, Field } from "./Field";
import { SocialButtons } from "./SocialButtons";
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
    if (!EMAIL_RE.test(email.trim())) next.email = "Enter a valid email address.";
    if (!password) next.password = "Password is required.";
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
          Welcome <span className="auth-accent">Back</span>
        </h1>
        <p className="auth-subtitle">Enter your credentials to access your secure account</p>
      </header>

      <div className="auth-fields">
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
        <Field
          label="Password"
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
          Remember me
        </Checkbox>
        <button type="button" className="auth-linkMuted">
          Forgot password?
        </button>
      </div>

      {formMessage && (
        <p className={formMessage.kind === "error" ? "auth-formError" : "auth-formInfo"} role="alert">
          {formMessage.text}
        </p>
      )}

      <button type="submit" className="auth-primary" disabled={loading}>
        {loading ? <span className="auth-spinner" aria-label="Signing in" /> : (
          <>
            Sign In <ArrowIcon width={17} height={17} />
          </>
        )}
      </button>

      <SocialButtons
        label="Or continue with"
        onSelect={(p) => setFormMessage({ kind: "info", text: `${p} sign-in is coming soon.` })}
      />

      <p className="auth-switchText">
        Don&apos;t have an account?{" "}
        <button type="button" className="auth-switchLink" onClick={onSwitch}>
          Sign Up
        </button>
      </p>
    </form>
  );
}
