import { SignupForm } from "@/components/auth/signup-form";
import { AuthShowcasePanel } from "@/components/auth/auth-showcase-panel";
import { AuthPageHeader } from "@/components/auth/auth-page-header";
import { Metadata } from "next";
import { siteConfig } from "@/src/config/site";

export const metadata: Metadata = {
  title: "Sign Up",
  description: siteConfig.description,
};

export default function SignUpPage() {
  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="flex flex-col gap-4 p-6 md:p-10">
        <AuthPageHeader />
        <div className="flex flex-1 items-center justify-center">
          <div className="w-full max-w-xs">
            <div className="flex flex-col gap-6">
              <div className="flex flex-col items-center gap-2 text-center">
                <h1 className="text-2xl font-bold">Create an account</h1>
                <p className="text-balance text-sm text-muted-foreground">
                  Enter your email below to create your account
                </p>
              </div>
              <SignupForm />
            </div>
          </div>
        </div>
      </div>
      <AuthShowcasePanel />
    </div>
  );
}

