"use client";

import Link from "next/link";
import { useActionState } from "react";
import { forgotPasswordAction, type FormState } from "@/app/actions/auth";
import { Alert, Field, SubmitButton } from "./ui";

export default function ForgotPasswordForm() {
  const [state, action] = useActionState<FormState, FormData>(forgotPasswordAction, {});
  return (
    <form action={action}>
      {state.message && <Alert kind={state.ok ? "success" : "error"}>{state.message}</Alert>}
      <Field label="Email" name="email" type="email" defaultValue={state.values?.email} error={state.fieldErrors?.email} autoComplete="email" required />
      <SubmitButton pending="Sending…">Send reset link</SubmitButton>
      <p className="muted">
        Remembered it? <Link href="/login">Back to login</Link>
      </p>
    </form>
  );
}
