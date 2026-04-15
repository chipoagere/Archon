import type { MemberPermissionSet } from "@/src/lib/db/schema";

export const PERMISSION_PRESETS: Record<string, Partial<MemberPermissionSet> | "all"> = {
  admin: "all",
  researcher: {
    canAccessResearch: true,
    canManageResearch: true,
    canAccessProtocols: true,
    canManageProtocols: true,
    canAccessSops: true,
    canManageSops: true,
  },
  inventory_manager: {
    canAccessInventory: true,
    canManageInventory: true,
  },
  compliance_officer: {
    canAccessCompliance: true,
    canManageCompliance: true,
    canAccessAudit: true,
  },
  read_only: {
    canAccessResearch: true,
    canAccessProtocols: true,
    canAccessSops: true,
    canAccessInventory: true,
    canAccessCompliance: true,
  },
};

export const PRESET_LABELS: Record<string, string> = {
  admin: "Administrator",
  researcher: "Researcher",
  inventory_manager: "Inventory Manager",
  compliance_officer: "Compliance Officer",
  read_only: "Read Only",
  custom: "Custom",
};

export const DEFAULT_PERMISSIONS: MemberPermissionSet = {
  canAccessInventory: false,
  canManageInventory: false,
  canAccessResearch: false,
  canManageResearch: false,
  canAccessCompliance: false,
  canManageCompliance: false,
  canAccessAudit: false,
  canManageMembers: false,
  canManageSettings: false,
  canAccessProtocols: false,
  canManageProtocols: false,
  canAccessSops: false,
  canManageSops: false,
};

export const PERMISSION_LABELS: Record<keyof MemberPermissionSet, string> = {
  canAccessInventory: "Access Inventory",
  canManageInventory: "Manage Inventory",
  canAccessResearch: "Access Research",
  canManageResearch: "Manage Research",
  canAccessCompliance: "Access Compliance",
  canManageCompliance: "Manage Compliance",
  canAccessAudit: "Access Audit Logs",
  canManageMembers: "Manage Members",
  canManageSettings: "Manage Settings",
  canAccessProtocols: "Access Protocols",
  canManageProtocols: "Manage Protocols",
  canAccessSops: "Access SOPs",
  canManageSops: "Manage SOPs",
};

export function applyPreset(preset: string): MemberPermissionSet {
  if (preset === "admin") {
    return Object.fromEntries(
      Object.keys(DEFAULT_PERMISSIONS).map((k) => [k, true])
    ) as MemberPermissionSet;
  }
  const partial = PERMISSION_PRESETS[preset];
  if (!partial || partial === "all") return DEFAULT_PERMISSIONS;
  return { ...DEFAULT_PERMISSIONS, ...partial };
}

export function detectPreset(permissions: MemberPermissionSet): string {
  for (const [presetKey, presetValue] of Object.entries(PERMISSION_PRESETS)) {
    if (presetValue === "all") {
      if (Object.values(permissions).every(Boolean)) return presetKey;
      continue;
    }
    const applied = applyPreset(presetKey);
    const matches = (Object.keys(DEFAULT_PERMISSIONS) as Array<keyof MemberPermissionSet>).every(
      (k) => applied[k] === permissions[k]
    );
    if (matches) return presetKey;
  }
  return "custom";
}
