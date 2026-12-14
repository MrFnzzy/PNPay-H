"use client";

import Link from "next/link";
import { useActionState } from "react";
import { resetPasswordAction, type ResetState } from "@/app/actions/auth";
import { PASSWORD_RULES } from "@/lib/validation";
import { Alert, Field, SubmitButton } from "./ui";

const failures = {
  expired: "This reset link has expired. Request a new one.",
  used: "This reset link was already used. Request a new one if you still need to reset your password.",
  invalid: "This reset link is not valid. Request a new one.",
} as const;

export default function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState<ResetState, FormData>(resetPasswordAction, {});
  if (state.outcome === "reset") {
    return (
      <>
        <Alert kind="success">Your password has been changed and you have been signed out everywhere. You can now log in.</Alert>
        <p><Link className="btn" href="/login">Go to login</Link></p>
      </>
    );
  }
  if (state.outcome) {
    return (
      <>
        <Alert kind="error">{failures[state.outcome]}</Alert>
        <p><Link className="btn" href="/forgot-password">Request a new link</Link></p>
      </>
    );
  }
  const e = state.fieldErrors ?? {};
  return (
    <form action={action}>
      {state.message && <Alert kind="error">{state.message}</Alert>}
      <input type="hidden" name="token" value={token} />
      <Field label="New password" name="password" type="password" error={e.password} autoComplete="new-password" hint={PASSWORD_RULES} required />
      <Field label="Confirm new password" name="confirmPassword" type="password" error={e.confirmPassword} autoComplete="new-password" required />
      <SubmitButton pending="Saving…">Change password</SubmitButton>
    </form>
  );
}
