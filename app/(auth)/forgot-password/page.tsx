import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { AuthShowcasePanel } from "@/components/auth/auth-showcase-panel";
import { AuthPageHeader } from "@/components/auth/auth-page-header";
import { Metadata } from "next";
import { siteConfig } from "@/src/config/site";

export const metadata: Metadata = {
  title: "Forgot Password",
  description: siteConfig.description,
};

export default function ForgotPasswordPage() {
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="flex flex-col gap-4 p-6 md:p-10">
        <AuthPageHeader />
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-xs">
            <div className="flex flex-col gap-6">
              <div className="flex flex-col items-center gap-2 text-center">
                <h1 className="text-2xl font-bold">Forgot your password?</h1>
                <p className="text-balance text-sm text-muted-foreground">
                  Enter your email below to reset your password.
                </p>
              </div>
              <ForgotPasswordForm />
            </div>
          </div>
        </div>
      </div>
      <AuthShowcasePanel />
    </div>
  );
}
