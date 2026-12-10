export interface PasswordRule {
  id: string;
  label: string;
  met: boolean;
}

export type FieldErrors = Record<string, string | undefined>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function passwordRules(password: string, email: string): PasswordRule[] {
  const normalizedEmail = email.trim().toLowerCase();
  return [
    { id: 'length', label: 'At least 8 characters', met: password.length >= 8 },
    { id: 'max', label: 'At most 72 characters', met: password.length <= 72 },
    { id: 'letter', label: 'At least one letter', met: /[A-Za-z]/.test(password) },
    { id: 'number', label: 'At least one number', met: /[0-9]/.test(password) },
    {
      id: 'email',
      label: 'Different from your email',
      met: password.length > 0 && password.toLowerCase() !== normalizedEmail,
    },
  ];
}

function firstPasswordError(password: string, email: string): string | undefined {
  if (password.length < 8) {
    return 'Password must be at least 8 characters';
  }
  if (password.length > 72) {
    return 'Password must be at most 72 characters';
  }
  if (!/[A-Za-z]/.test(password)) {
    return 'Password must contain at least one letter';
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must contain at least one number';
  }
  if (password.toLowerCase() === email.trim().toLowerCase()) {
    return 'Password must not equal the email';
  }
  return undefined;
}

export function validateLogin(input: { email: string; password: string }): FieldErrors {
  const errors: FieldErrors = {};
  if (!EMAIL_PATTERN.test(input.email.trim())) {
    errors.email = 'Enter a valid email';
  }
  if (input.password.length === 0) {
    errors.password = 'Password is required';
  }
  return errors;
}

export function validateSignup(input: {
  name: string;
  email: string;
  password: string;
}): FieldErrors {
  const errors: FieldErrors = {};
  if (input.name.trim().length === 0) {
    errors.name = 'Name is required';
  }
  if (!EMAIL_PATTERN.test(input.email.trim())) {
    errors.email = 'Enter a valid email';
  }
  const passwordError = firstPasswordError(input.password, input.email);
  if (passwordError) {
    errors.password = passwordError;
  }
  return errors;
}
