import Image from "next/image";
import { GalleryVerticalEnd } from "lucide-react";
import { SignupForm } from "@/components/auth/signup-form";
import Link from "next/link";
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
        <div className="flex justify-center gap-2 md:justify-start">
          <Link href="/" className="flex items-center gap-2 font-medium">
            <div className="bg-primary text-primary-foreground flex size-6 items-center justify-center rounded-md">
              <GalleryVerticalEnd className="size-4" />
            </div>
            {siteConfig.name}
          </Link>
        </div>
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
      <div className="relative hidden lg:flex flex-col items-center justify-center gap-6 bg-gradient-to-br from-blue-950 via-slate-900 to-slate-950 px-12">
        <div className="flex flex-col items-center gap-4 text-center">
          <Image
            src="/images/vaccine-development.svg"
            alt="Vaccine development illustration"
            width={420}
            height={420}
            className="object-contain drop-shadow-2xl"
          />
          <div className="space-y-2">
            <h2 className="text-xl font-semibold text-white">Built for R&D Teams</h2>
            <p className="text-sm text-slate-400 max-w-sm">
              From ELN entries to compliance tracking — everything your research team needs in one place.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

