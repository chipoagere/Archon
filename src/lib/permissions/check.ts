import type { MemberPermissionSet } from "@/src/lib/db/schema";
import { DEFAULT_PERMISSIONS } from "./presets";

export function hasPermission(
  perms: MemberPermissionSet | null,
  role: string,
  key: keyof MemberPermissionSet
): boolean {
  if (role === "owner" || role === "admin") return true;
  if (!perms) return false;
  return !!perms[key];
}

export function getEffectivePermissions(
  perms: MemberPermissionSet | null,
  role: string
): MemberPermissionSet {
  if (role === "owner" || role === "admin") {
    return Object.fromEntries(
      Object.keys(DEFAULT_PERMISSIONS).map((k) => [k, true])
    ) as MemberPermissionSet;
  }
  return perms ?? DEFAULT_PERMISSIONS;
}
