"use client";

import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useOrg } from "@/src/components/providers/org-provider";
import { siteConfig } from "@/src/config/site";
import { updateOrganization } from "@/src/lib/actions/organization";
import {
  UpdateOrganizationSchema,
  updateOrganizationSchema,
} from "@/src/lib/validations/organization";
import { zodResolver } from "@hookform/resolvers/zod";
import { useParams } from "next/navigation";
import { useTransition } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { MemberRole } from "@/src/types";

export function OrgSettingsForm() {
  const { organization, setOrganization } = useOrg();
  const [isPending, startTransition] = useTransition();

  const form = useForm({
    resolver: zodResolver(updateOrganizationSchema),
    defaultValues: {
      name: organization?.name ?? "",
      slug: organization?.slug ?? "",
      description: organization?.description ?? "",
      defaultRole: (organization?.defaultRole as "member" | "owner" | "admin" | undefined) ?? MemberRole.MEMBER,
      contactEmail: organization?.contactEmail ?? "",
      contactAddress: organization?.contactAddress ?? "",
    },
  });

  async function onSubmit(values: UpdateOrganizationSchema) {
    if (!organization) return;

    startTransition(async () => {
      const { data, error } = await updateOrganization(organization.id, values);

      if (error) {
        toast.error(error);
        return;
      }

      setOrganization(data ?? null);
      toast.success("Organization updated successfully.");
    });
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Name</FormLabel>
              <FormControl>
                <Input placeholder={siteConfig.name} disabled={isPending} {...field} />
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
              <FormLabel>Slug</FormLabel>
              <FormControl>
                <Input placeholder="archon-labs" disabled={isPending} {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Description</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="Tell us a little bit about your organization"
                  className="resize-none"
                  disabled={isPending}
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="contactEmail"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Laboratory contact email</FormLabel>
              <FormControl>
                <Input
                  type="email"
                  placeholder="lab@yourdomain.com"
                  disabled={isPending}
                  {...field}
                />
              </FormControl>
              <p className="text-sm text-muted-foreground">
                Shown on accreditation evidence packs and other laboratory-facing documents —
                not any individual&apos;s personal account email.
              </p>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="contactAddress"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Laboratory contact address</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="Postal or physical address shown on compliance documents"
                  className="resize-none"
                  disabled={isPending}
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="defaultRole"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Default Role</FormLabel>
              <Select onValueChange={field.onChange} defaultValue={field.value}>
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a default role for new members" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  {Object.values(MemberRole).map((role) => (
                    <SelectItem key={role} value={role}>
                      {role.charAt(0).toUpperCase() +
                        role.slice(1).toLowerCase()}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <Button type="submit" disabled={isPending}>
          Save changes
        </Button>
      </form>
    </Form>
  );
}
