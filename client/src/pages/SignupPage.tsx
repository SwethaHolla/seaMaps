import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/context';
import { passwordRules, validateSignup } from '../auth/validation';
import type { FieldErrors, PasswordRule } from '../auth/validation';
import { AuthShell } from '../components/AuthShell';
import { DemoLoginButton } from '../components/DemoLoginButton';
import { FormField } from '../components/FormField';

function PasswordRuleList({ rules }: { rules: PasswordRule[] }) {
  return (
    <ul className="mt-2 space-y-1 text-sm" aria-label="Password requirements">
      {rules.map((rule) => (
        <li key={rule.id} className={rule.met ? 'text-emerald-400' : 'text-slate-400'}>
          <span aria-hidden="true" className="mr-1">
            •
          </span>
          <span className="sr-only">{rule.met ? 'Met: ' : 'Not met: '}</span>
          <span>{rule.label}</span>
        </li>
      ))}
    </ul>
  );
}

export function SignupPage() {
  const { signup } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [vessel, setVessel] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const rules = passwordRules(password, email);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const nextErrors = validateSignup({ name, email, password });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      return;
    }

    setSubmitting(true);
    try {
      await signup({
        name: name.trim(),
        email: email.trim(),
        password,
        vessel: vessel.trim() || undefined,
      });
      navigate('/', { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.fields) {
        const serverErrors: FieldErrors = {};
        for (const [field, messages] of Object.entries(err.fields)) {
          serverErrors[field] = messages[0];
        }
        setErrors(serverErrors);
      }
      setFormError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Create an account"
      subtitle="Set your next port and find places to explore with your crew."
      footer={
        <>
          Already have an account?{' '}
          <Link className="font-medium text-cyan-300 hover:text-cyan-200" to="/login">
            Log in
          </Link>
        </>
      }
    >
      <form className="mt-6 space-y-4" onSubmit={handleSubmit} noValidate>
        {formError && (
          <p
            role="alert"
            className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300"
          >
            {formError}
          </p>
        )}

        <FormField
          id="name"
          label="Name"
          value={name}
          onChange={setName}
          error={errors.name}
          autoComplete="name"
        />
        <FormField
          id="email"
          label="Email"
          type="email"
          value={email}
          onChange={setEmail}
          error={errors.email}
          autoComplete="email"
        />
        <FormField
          id="password"
          label="Password"
          type="password"
          value={password}
          onChange={setPassword}
          error={errors.password}
          autoComplete="new-password"
          hint={<PasswordRuleList rules={rules} />}
        />
        <FormField
          id="vessel"
          label="Vessel"
          value={vessel}
          onChange={setVessel}
          optional
          autoComplete="organization"
        />
        <p className="text-xs text-slate-500">Use 8–72 characters with at least one letter and one number.</p>

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-lg bg-cyan-500 px-4 py-2 font-medium text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <div className="mt-4">
        <DemoLoginButton />
      </div>
    </AuthShell>
  );
}
