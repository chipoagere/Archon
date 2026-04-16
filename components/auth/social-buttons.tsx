// components/auth/social-buttons.tsx
"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Loader2, Github, Chrome } from "lucide-react"; // Import Lucide icons
import { authClient } from "@/src/lib/auth/auth-client";


export function SocialButtons() {
  const [isLoadingGoogle, setIsLoadingGoogle] = useState<boolean>(false);
  const [isLoadingGitHub, setIsLoadingGitHub] = useState<boolean>(false);

  const handleGoogleLogin = async () => {
    setIsLoadingGoogle(true);
    try {
      await authClient.signIn.social({ provider: "google" });
    } catch (error: unknown) {
      toast.error("Google login failed", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
      setIsLoadingGoogle(false);
    }
  };

  const handleGitHubLogin = async () => {
    setIsLoadingGitHub(true);
    try {
      await authClient.signIn.social({ provider: "github" });
    } catch (error: unknown) {
      toast.error("GitHub login failed", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
      setIsLoadingGitHub(false);
    }
  };

  return (
    <div className="flex flex-col space-y-2">
      <Button
        variant="outline"
        type="button"
        disabled={isLoadingGoogle || isLoadingGitHub}
        onClick={handleGoogleLogin}
      >
        {isLoadingGoogle ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Chrome className="mr-2 h-4 w-4" /> // Using Chrome icon for Google
        )}{" "}
        Google
      </Button>
      <Button
        variant="outline"
        type="button"
        disabled={isLoadingGoogle || isLoadingGitHub}
        onClick={handleGitHubLogin}
      >
        {isLoadingGitHub ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Github className="mr-2 h-4 w-4" />
        )}{" "}
        GitHub
      </Button>
    </div>
  );
}
