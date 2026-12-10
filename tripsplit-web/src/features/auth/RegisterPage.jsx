import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from 'react-router-dom';
import { login as loginRequest, register as registerRequest } from '../../api/auth.js';
import { useAuthStore } from '../../stores/authStore.js';
import { registerSchema } from './schemas.js';

export function RegisterPage() {
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const [serverError, setServerError] = useState('');

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', password: '' },
  });

  async function onSubmit(values) {
    setServerError('');
    try {
      await registerRequest(values);
      const data = await loginRequest({ email: values.email, password: values.password });
      setSession({ user: data.user, accessToken: data.accessToken });
      navigate('/', { replace: true });
    } catch (err) {
      const message = err?.response?.data?.error?.message;
      setServerError(
        typeof message === 'string' && message.trim()
          ? message
          : 'Unable to create account. Please try again.',
      );
    }
  }

  return (
    <div className="mx-auto max-w-md p-6">
      <h1 className="mb-4 text-2xl font-semibold">Create account</h1>

      {serverError ? (
        <div role="alert" className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {serverError}
        </div>
      ) : null}

      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <div>
          <label htmlFor="register-name" className="mb-1 block text-sm font-medium">
            Name
          </label>
          <input
            id="register-name"
            type="text"
            autoComplete="name"
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'register-name-error' : undefined}
            {...register('name')}
            className="w-full rounded border px-3 py-2"
          />
          {errors.name ? (
            <p id="register-name-error" className="mt-1 text-sm text-red-600">
              {errors.name.message}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="register-email" className="mb-1 block text-sm font-medium">
            Email
          </label>
          <input
            id="register-email"
            type="email"
            autoComplete="email"
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'register-email-error' : undefined}
            {...register('email')}
            className="w-full rounded border px-3 py-2"
          />
          {errors.email ? (
            <p id="register-email-error" className="mt-1 text-sm text-red-600">
              {errors.email.message}
            </p>
          ) : null}
        </div>

        <div>
          <label htmlFor="register-password" className="mb-1 block text-sm font-medium">
            Password
          </label>
          <input
            id="register-password"
            type="password"
            autoComplete="new-password"
            aria-invalid={Boolean(errors.password)}
            aria-describedby={
              errors.password ? 'register-password-error register-password-hint' : 'register-password-hint'
            }
            {...register('password')}
            className="w-full rounded border px-3 py-2"
          />
          <p id="register-password-hint" className="mt-1 text-xs text-slate-600">
            8 to 72 characters, with at least one letter and one number.
          </p>
          {errors.password ? (
            <p id="register-password-error" className="mt-1 text-sm text-red-600">
              {errors.password.message}
            </p>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded bg-slate-900 px-4 py-2 text-white disabled:opacity-50"
        >
          {isSubmitting ? 'Creating account...' : 'Create account'}
        </button>
      </form>

      <p className="mt-4 text-sm text-slate-600">
        Already have an account?{' '}
        <Link to="/login" className="underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
