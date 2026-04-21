// components/auth/social-buttons.tsx
"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Loader2, Chrome } from "lucide-react";
import { authClient } from "@/src/lib/auth/auth-client";

export function SocialButtons() {
  const [isLoadingGoogle, setIsLoadingGoogle] = useState<boolean>(false);

  const handleGoogleLogin = async () => {
    setIsLoadingGoogle(true);
    try {
      const { error } = await authClient.loginWithGoogle();
      if (error) {
        toast.error("Google login failed", {
          description: error.message,
        });
      }
    } catch (error: unknown) {
      toast.error("An unexpected error occurred during Google login", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsLoadingGoogle(false);
    }
  };

  return (
    <div className="flex flex-col space-y-2">
      <Button
        variant="outline"
        type="button"
        disabled={isLoadingGoogle}
        onClick={handleGoogleLogin}
      >
        {isLoadingGoogle ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Chrome className="mr-2 h-4 w-4" />
        )}{" "}
        Google
      </Button>
    </div>
  );
}
