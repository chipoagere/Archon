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
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  updateMemberRoleAction,
  removeMemberAction,
} from "@/src/lib/actions/members";
import { type MemberWithUser, type Organization } from "@/src/types";

interface MembersTableProps {
  members: MemberWithUser[];
  organization: Organization;
  currentUserId: string;
}

export function MembersTable({
  members,
  organization,
  currentUserId,
}: MembersTableProps) {
  const [isLoadingId, setIsLoadingId] = useState<string | null>(null);

  async function handleUpdateRole(
    memberId: string,
    newRole: "owner" | "admin" | "member",
  ) {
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

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-[80px]">User</TableHead>
            <TableHead>Name</TableHead>
            <TableHead>Role</TableHead>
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
                        </DropdownMenuRadioGroup>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>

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
  );
}
