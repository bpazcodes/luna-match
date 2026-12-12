"use client";
import { useActionState } from "react";
import { Button, Spinner } from "@/components/ui";
import { signIn } from "../actions";

const field =
  "mt-1.5 w-full rounded-xl border border-teal-800/15 bg-paper px-4 py-2.5 text-teal-900 focus:border-teal-700 focus:outline-none";

export function LoginForm({ demo }: { demo?: { name: string; passcode: string } }) {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="mt-6 space-y-4">
      <label className="block text-sm font-semibold text-teal-900">
        Your name
        <input
          name="name"
          autoComplete="name"
          required
          minLength={2}
          defaultValue={state?.name ?? demo?.name}
          key={state?.name}
          className={field}
        />
      </label>
      <label className="block text-sm font-semibold text-teal-900">
        Passcode
        <input
          name="passcode"
          type="password"
          autoComplete="current-password"
          required
          defaultValue={demo?.passcode}
          className={field}
        />
      </label>
      {state?.error && (
        <p role="alert" className="text-sm text-clay-700">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full justify-center" disabled={pending}>
        {pending && <Spinner />} Sign in
      </Button>
    </form>
  );
}
