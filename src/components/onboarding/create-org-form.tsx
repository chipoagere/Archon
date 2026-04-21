"use client";

import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2, Check, X } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  CreateOrganizationInput,
  createOrganizationSchema,
} from "@/src/lib/validations/organization";
import {
  createOrganizationAction,
  checkSlugAvailabilityAction,
} from "@/src/actions/onboarding";
import { useDebounce } from "@/src/hooks/use-debounce";
import { siteConfig } from "@/src/config/site";

export function CreateOrgForm() {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);
  const [isCheckingSlug, setIsCheckingSlug] = useState(false);
  const [slugAvailable, setSlugAvailable] = useState<boolean | null>(null);

  const form = useForm<CreateOrganizationInput>({
    resolver: zodResolver(createOrganizationSchema),
    defaultValues: {
      name: "",
      slug: "",
    },
  });

  const slugValue = form.watch("slug");
  const debouncedSlug = useDebounce(slugValue, 500);

  // Auto-generate slug from name
  const nameValue = form.watch("name");
  useEffect(() => {
    if (!form.formState.dirtyFields.slug && nameValue) {
      const generatedSlug = nameValue
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
      form.setValue("slug", generatedSlug, { shouldValidate: true });
    }
  }, [nameValue, form]);

  // Check slug availability
  useEffect(() => {
    async function checkSlug() {
      if (!debouncedSlug || debouncedSlug.length < 3) {
        setSlugAvailable(null);
        return;
      }

      setIsCheckingSlug(true);
      try {
        const isAvailable = await checkSlugAvailabilityAction(debouncedSlug);
        setSlugAvailable(isAvailable);
        if (!isAvailable) {
            form.setError("slug", { message: "Slug is already taken" });
        } else {
            form.clearErrors("slug");
        }
      } catch (error) {
        console.error("Failed to check slug", error);
      } finally {
        setIsCheckingSlug(false);
      }
    }

    checkSlug();
  }, [debouncedSlug, form]);

  async function onSubmit(values: CreateOrganizationInput) {
    setIsLoading(true);
    try {
      const result = await createOrganizationAction(values);
      if (result.error) {
        toast.error("Failed to create organization", {
          description: result.error,
        });
      } else if (result.success && result.org) {
        toast.success("Organization created!");
        window.location.href = `/${result.org.slug}`;
      }
    } catch (error) {
      toast.error("An unexpected error occurred");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Organization Name</FormLabel>
              <FormControl>
                <Input placeholder={siteConfig.name} {...field} disabled={isLoading} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="slug"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Slug (URL)</FormLabel>
              <div className="relative">
                <FormControl>
                  <Input
                    placeholder="archon-labs"
                    {...field}
                    disabled={isLoading}
                    className={slugAvailable === true ? "border-green-500 pr-10" : slugAvailable === false ? "border-red-500 pr-10" : "pr-10"}
                  />
                </FormControl>
                <div className="absolute inset-y-0 right-0 flex items-center pr-3 pointer-events-none">
                  {isCheckingSlug ? (
                    <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                  ) : slugAvailable === true ? (
                    <Check className="h-4 w-4 text-green-500" />
                  ) : slugAvailable === false ? (
                    <X className="h-4 w-4 text-red-500" />
                  ) : null}
                </div>
              </div>
              <FormDescription>
                This will be used for your organization URL.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        <Button type="submit" className="w-full" disabled={isLoading || isCheckingSlug || slugAvailable === false}>
          {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Create Organization
        </Button>
      </form>
    </Form>
  );
}
