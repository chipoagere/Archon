import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { AuthPageHeader } from "@/components/auth/auth-page-header";
import { Metadata } from "next";
import { Suspense } from "react";
import { siteConfig } from "@/src/config/site";

export const metadata: Metadata = {
  title: "Reset Password",
  description: siteConfig.description,
};

export default function ResetPasswordPage() {
  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 bg-muted p-6 md:p-10">
      <div className="flex w-full max-w-sm flex-col gap-6">
        <AuthPageHeader />
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-6 rounded-lg bg-card text-card-foreground shadow-sm border p-6 md:p-8">
            <div className="flex flex-col gap-2 text-center">
              <h1 className="text-2xl font-bold">Reset Password</h1>
              <p className="text-balance text-sm text-muted-foreground">
                Enter your new password below.
              </p>
            </div>
            <Suspense fallback={<div>Loading...</div>}>
                <ResetPasswordForm />
            </Suspense>
          </div>
        </div>
      </div>
    </div>
  );
}
