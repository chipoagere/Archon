"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Loader2, UserPlus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { inviteMemberAction } from "@/src/lib/actions/members";
import { inviteMemberSchema } from "@/src/lib/validations/member";
import { type Organization } from "@/src/types";
import {
  DEFAULT_PERMISSIONS,
  PERMISSION_LABELS,
  PRESET_LABELS,
  applyPreset,
} from "@/src/lib/permissions/presets";
import type { MemberPermissionSet } from "@/src/lib/db/schema";

interface InviteMemberDialogProps {
  organization: Organization;
}

const MEMBER_PRESETS = ["researcher", "inventory_manager", "compliance_officer", "read_only", "custom"] as const;

export function InviteMemberDialog({ organization }: InviteMemberDialogProps) {
  const [open, setOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<string>("researcher");
  const [customPermissions, setCustomPermissions] = useState<MemberPermissionSet>(
    applyPreset("researcher")
  );

  const form = useForm<{ email: string; role: "owner" | "admin" | "member" }>({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: {
      email: "",
      role: "member",
    },
  });

  const watchedRole = form.watch("role");
  const showPermissions = watchedRole === "member";

  function handlePresetChange(preset: string) {
    setSelectedPreset(preset);
    if (preset !== "custom") {
      setCustomPermissions(applyPreset(preset));
    }
  }

  function togglePermission(key: keyof MemberPermissionSet) {
    setCustomPermissions((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function onSubmit(values: { email: string; role: "owner" | "admin" | "member" }) {
    setIsLoading(true);
    try {
      const result = await inviteMemberAction(organization.id, values);

      if (result.error) {
        toast.error("Failed to invite member", {
          description: result.error,
        });
      } else {
        form.reset();
        setSelectedPreset("researcher");
        setCustomPermissions(applyPreset("researcher"));
        if (result.inviteUrl) {
          setInviteUrl(result.inviteUrl);
        } else {
          toast.success("Invitation sent", {
            description: `An invitation has been sent to ${values.email}`,
          });
          setOpen(false);
        }
      }
    } catch (error: unknown) {
      toast.error("An unexpected error occurred", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsLoading(false);
    }
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setInviteUrl(null);
      setCopiedUrl(false);
    }
  }

  async function copyUrl() {
    if (!inviteUrl) return;
    await navigator.clipboard.writeText(inviteUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <UserPlus className="mr-2 h-4 w-4" />
          Invite Member
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Invite Member</DialogTitle>
          <DialogDescription>
            Invite a new member to your organization. They will receive an email to join.
          </DialogDescription>
        </DialogHeader>
        {inviteUrl ? (
          <div className="space-y-4">
            <div className="rounded-md border border-green-200 bg-green-50 dark:border-green-900 dark:bg-green-950/30 p-4 text-sm text-green-800 dark:text-green-300">
              Invitation created. Share this link with the researcher — it expires in 7 days.
            </div>
            <div className="flex items-center gap-2">
              <Input readOnly value={inviteUrl} className="font-mono text-xs" />
              <Button type="button" size="sm" variant="outline" onClick={copyUrl} className="shrink-0">
                {copiedUrl ? "Copied!" : "Copy"}
              </Button>
            </div>
            <DialogFooter>
              <Button type="button" onClick={() => handleOpenChange(false)}>Done</Button>
            </DialogFooter>
          </div>
        ) : (
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl>
                    <Input placeholder="name@example.com" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="role"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Role</FormLabel>
                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <FormControl>
                      <SelectTrigger>
                        <SelectValue placeholder="Select a role" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="member">Member</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="owner">Owner</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {showPermissions && (
              <>
                <Separator />
                <div className="space-y-3">
                  <div>
                    <Label className="text-sm font-medium">Permissions Preset</Label>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Choose a preset or configure custom permissions.
                    </p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {MEMBER_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handlePresetChange(preset)}
                        className={`text-left px-3 py-2 rounded-md border text-sm transition-colors ${
                          selectedPreset === preset
                            ? "border-primary bg-primary/5 text-primary font-medium"
                            : "border-border hover:border-muted-foreground/40 text-muted-foreground"
                        }`}
                      >
                        {PRESET_LABELS[preset]}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-2 pt-1">
                    <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Permission Details
                    </Label>
                    <div className="grid grid-cols-1 gap-2 rounded-md border border-border bg-muted/30 p-3">
                      {(Object.keys(DEFAULT_PERMISSIONS) as Array<keyof MemberPermissionSet>).map((key) => (
                        <div key={key} className="flex items-center gap-2">
                          <Checkbox
                            id={`perm-${key}`}
                            checked={!!customPermissions[key]}
                            onCheckedChange={() => {
                              if (selectedPreset !== "custom") {
                                setSelectedPreset("custom");
                              }
                              togglePermission(key);
                            }}
                          />
                          <label
                            htmlFor={`perm-${key}`}
                            className="text-sm cursor-pointer select-none"
                          >
                            {PERMISSION_LABELS[key]}
                          </label>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </>
            )}

            <DialogFooter>
              <Button type="submit" disabled={isLoading}>
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Send Invitation
              </Button>
            </DialogFooter>
          </form>
        </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
