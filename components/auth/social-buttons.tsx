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
      const { error } = await authClient.loginWithGoogle();
      if (error) {
        toast.error("Google login failed", {
          description: error.message,
        });
      } else {
        // Redirection is handled by Better Auth
      }
    } catch (error: unknown) {
      toast.error("An unexpected error occurred during Google login", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsLoadingGoogle(false);
    }
  };

  const handleGitHubLogin = async () => {
    setIsLoadingGitHub(true);
    try {
      const { error } = await authClient.loginWithGitHub();
      if (error) {
        toast.error("GitHub login failed", {
          description: error.message,
        });
      } else {
        // Redirection is handled by Better Auth
      }
    } catch (error: unknown) {
      toast.error("An unexpected error occurred during GitHub login", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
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
