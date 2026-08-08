"use client";

import { useState } from "react";
import { format } from "date-fns";
import { MoreHorizontal, Loader2, Trash2, Shield } from "lucide-react";
import { toast } from "sonner";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  updateMemberRoleAction,
  removeMemberAction,
} from "@/src/lib/actions/members";
import { setMemberPermissionsAction, getMemberPermissionsAction } from "@/src/lib/actions/permissions";
import { type MemberWithUser, type Organization } from "@/src/types";
import {
  DEFAULT_PERMISSIONS,
  PERMISSION_LABELS,
  PRESET_LABELS,
  applyPreset,
  detectPreset,
} from "@/src/lib/permissions/presets";
import type { MemberPermissionSet } from "@/src/lib/db/schema";

type MemberRole = "owner" | "admin" | "member" | "collaborator";

const MEMBER_PRESETS = ["researcher", "inventory_manager", "compliance_officer", "read_only", "custom"] as const;

interface MembersTableProps {
  members: MemberWithUser[];
  organization: Organization;
  currentUserId: string;
}

function EditPermissionsSheet({
  member,
  organization,
  open,
  onOpenChange,
}: {
  member: MemberWithUser;
  organization: Organization;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedPreset, setSelectedPreset] = useState<string>("researcher");
  const [permissions, setPermissions] = useState<MemberPermissionSet>(applyPreset("researcher"));

  async function loadPermissions() {
    setIsLoading(true);
    try {
      const result = await getMemberPermissionsAction(member.id, organization.slug);
      if (result.permissions) {
        setPermissions(result.permissions);
        setSelectedPreset(detectPreset(result.permissions));
      } else {
        setPermissions(applyPreset("researcher"));
        setSelectedPreset("researcher");
      }
    } catch {
      // use defaults
    } finally {
      setIsLoading(false);
    }
  }

  function handleOpenChange(isOpen: boolean) {
    if (isOpen) {
      loadPermissions();
    }
    onOpenChange(isOpen);
  }

  function handlePresetChange(preset: string) {
    setSelectedPreset(preset);
    if (preset !== "custom") {
      setPermissions(applyPreset(preset));
    }
  }

  function togglePermission(key: keyof MemberPermissionSet) {
    setPermissions((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  async function handleSave() {
    setIsSaving(true);
    try {
      const result = await setMemberPermissionsAction(member.id, organization.slug, permissions);
      if (result.error) {
        toast.error("Failed to update permissions", { description: result.error });
      } else {
        toast.success("Permissions updated");
        onOpenChange(false);
      }
    } catch {
      toast.error("An unexpected error occurred");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent className="sm:max-w-md overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Edit Permissions</SheetTitle>
          <SheetDescription>
            Configure granular permissions for {member.user.name}.
          </SheetDescription>
        </SheetHeader>

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="space-y-5 mt-6">
            <div className="space-y-2">
              <Label className="text-sm font-medium">Preset</Label>
              <Select value={selectedPreset} onValueChange={handlePresetChange}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MEMBER_PRESETS.map((preset) => (
                    <SelectItem key={preset} value={preset}>
                      {PRESET_LABELS[preset]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                Individual Permissions
              </Label>
              <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3">
                {(Object.keys(DEFAULT_PERMISSIONS) as Array<keyof MemberPermissionSet>).map((key) => (
                  <div key={key} className="flex items-center gap-2">
                    <Checkbox
                      id={`edit-perm-${key}`}
                      checked={!!permissions[key]}
                      onCheckedChange={() => {
                        if (selectedPreset !== "custom") setSelectedPreset("custom");
                        togglePermission(key);
                      }}
                    />
                    <label
                      htmlFor={`edit-perm-${key}`}
                      className="text-sm cursor-pointer select-none"
                    >
                      {PERMISSION_LABELS[key]}
                    </label>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <Button onClick={handleSave} disabled={isSaving} className="flex-1">
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Save Permissions
              </Button>
              <Button variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function MembersTable({
  members,
  organization,
  currentUserId,
}: MembersTableProps) {
  const [isLoadingId, setIsLoadingId] = useState<string | null>(null);
  const [editingPermissionsMemberId, setEditingPermissionsMemberId] = useState<string | null>(null);

  async function handleUpdateRole(memberId: string, newRole: MemberRole) {
    setIsLoadingId(memberId);
    try {
      const result = await updateMemberRoleAction(
        organization.slug,
        memberId,
        newRole,
      );
      if (result.error) {
        toast.error("Failed to update role", { description: result.error });
      } else {
        toast.success("Role updated");
      }
    } catch (error) {
      toast.error("An unexpected error occurred");
    } finally {
      setIsLoadingId(null);
    }
  }

  async function handleRemoveMember(memberId: string) {
    if (!confirm("Are you sure you want to remove this member?")) return;

    setIsLoadingId(memberId);
    try {
      const result = await removeMemberAction(organization.slug, memberId);
      if (result.error) {
        toast.error("Failed to remove member", { description: result.error });
      } else {
        toast.success("Member removed");
      }
    } catch (error) {
      toast.error("An unexpected error occurred");
    } finally {
      setIsLoadingId(null);
    }
  }

  const editingMember = members.find((m) => m.id === editingPermissionsMemberId);

  return (
    <>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[80px]">User</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="hidden md:table-cell">Permissions</TableHead>
              <TableHead className="hidden md:table-cell">Joined</TableHead>
              <TableHead className="w-[50px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((member) => (
              <TableRow key={member.id}>
                <TableCell>
                  <Avatar className="h-9 w-9">
                    <AvatarImage
                      src={member.user.image || ""}
                      alt={member.user.name}
                    />
                    <AvatarFallback>
                      {member.user.name.substring(0, 2).toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                </TableCell>
                <TableCell>
                  <div className="flex flex-col">
                    <span className="font-medium">{member.user.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {member.user.email}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="capitalize">
                    {member.role}
                  </Badge>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  {member.role === "owner" || member.role === "admin" ? (
                    <Badge variant="secondary" className="text-xs">Full Access</Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs text-muted-foreground">
                      Member
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="hidden md:table-cell text-muted-foreground text-sm">
                  {format(new Date(member.createdAt), "MMM d, yyyy")}
                </TableCell>
                <TableCell>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        className="h-8 w-8 p-0"
                        disabled={isLoadingId === member.id}
                      >
                        {isLoadingId === member.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <MoreHorizontal className="h-4 w-4" />
                        )}
                        <span className="sr-only">Open menu</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuLabel>Actions</DropdownMenuLabel>
                      <DropdownMenuItem
                        onClick={() =>
                          navigator.clipboard.writeText(member.user.email)
                        }
                      >
                        Copy email
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />

                      <DropdownMenuSub>
                        <DropdownMenuSubTrigger>
                          Change role
                        </DropdownMenuSubTrigger>
                        <DropdownMenuSubContent>
                          <DropdownMenuRadioGroup
                            value={member.role}
                            onValueChange={(val) =>
                              handleUpdateRole(member.id, val as MemberRole)
                            }
                          >
                            <DropdownMenuRadioItem value="member">
                              Member
                            </DropdownMenuRadioItem>
                            <DropdownMenuRadioItem value="admin">
                              Admin
                            </DropdownMenuRadioItem>
                            <DropdownMenuRadioItem value="owner">
                              Owner
                            </DropdownMenuRadioItem>
                            {/* Moves somebody out of the laboratory and into
                                their studies alone. Useful when a member's
                                involvement narrows — a departing staffer
                                finishing one study, a contractor whose
                                contract ended. */}
                            <DropdownMenuRadioItem value="collaborator">
                              Research collaborator
                            </DropdownMenuRadioItem>
                          </DropdownMenuRadioGroup>
                        </DropdownMenuSubContent>
                      </DropdownMenuSub>

                      {member.role === "member" && (
                        <DropdownMenuItem
                          onClick={() => setEditingPermissionsMemberId(member.id)}
                        >
                          <Shield className="mr-2 h-4 w-4" />
                          Edit Permissions
                        </DropdownMenuItem>
                      )}

                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onClick={() => handleRemoveMember(member.id)}
                        disabled={member.userId === currentUserId}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        Remove member
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {editingMember && (
        <EditPermissionsSheet
          member={editingMember}
          organization={organization}
          open={!!editingPermissionsMemberId}
          onOpenChange={(open) => {
            if (!open) setEditingPermissionsMemberId(null);
          }}
        />
      )}
    </>
  );
}
