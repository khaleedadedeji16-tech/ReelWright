import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { GoogleButton } from "../_components/google-button";
import { SignupForm } from "../_components/signup-form";
import { TextLink } from "../_components/text-link";

export const metadata: Metadata = { title: "Sign up | ReelWright" };

const googleEnabled = process.env.NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN === "true";

export default function SignupPage() {
  return (
    <Card>
      <h1 className="font-heading text-3xl font-semibold">Create your account</h1>
      <p className="mt-1.5 mb-5 text-muted">
        One character, a linked 14-day story, tracked links and clear results.
        Payments are not switched on yet.
      </p>
      <div className="flex flex-col gap-4">
        {googleEnabled ? <GoogleButton /> : null}
        <SignupForm />
      </div>
      <p className="mt-4 text-sm text-muted">
        Already have an account? <TextLink href="/login">Log in</TextLink>
      </p>
    </Card>
  );
}
