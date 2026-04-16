"use client";

import * as React from "react";
import {
  IconDownload,
  IconSearch,
  IconShieldCheck,
  IconFilter,
  IconX,
  IconSettings2,
  IconCheck,
  IconUser,
} from "@tabler/icons-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from "@/components/ui/table";
import { 
  ColumnDef, 
  flexRender, 
  getCoreRowModel, 
  useReactTable,
  getFilteredRowModel,
  getPaginationRowModel,
  getFacetedRowModel,
  getFacetedUniqueValues,
  ColumnFiltersState,
  VisibilityState,
} from "@tanstack/react-table";
import { format } from "date-fns";
import { exportAuditLogsAction, exportInventoryLogsAction } from "@/src/lib/actions/audit";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { useOrg } from "@/src/components/providers/org-provider";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { cn } from "@/src/lib/utils";

// --- Types ---
type AuditLog = {
  id: string;
  timestamp: string;
  action: string;
  resourceType: string;
  resourceId: string;
  ipAddress: string;
  userAgent: string;
  metadata: any;
  user: {
    name: string | null;
    image: string | null;
    email?: string;
  } | null;
};

// --- Column Definitions ---
const columns: ColumnDef<AuditLog>[] = [
  {
    accessorKey: "timestamp",
    header: "Timestamp",
    cell: ({ row }) => (
      <div className="flex flex-col min-w-[100px]">
        <span className="text-foreground text-xs font-medium tabular-nums">
            {format(new Date(row.original.timestamp), "MMM d, yyyy")}
        </span>
        <span className="text-muted-foreground text-[10px] tabular-nums">
            {format(new Date(row.original.timestamp), "HH:mm:ss")}
        </span>
      </div>
    ),
  },
  {
    accessorKey: "user",
    header: "User",
    cell: ({ row }) => {
      const user = row.original.user;
      return (
        <div className="flex items-center gap-2">
          <Avatar className="h-7 w-7 rounded-md">
            <AvatarImage src={user?.image || undefined} />
            <AvatarFallback className="text-[10px] rounded-md">{user?.name?.[0] || "?"}</AvatarFallback>
          </Avatar>
          <div className="flex flex-col overflow-hidden">
            <span className="text-xs font-semibold truncate max-w-[140px] text-foreground">{user?.name || "System"}</span>
            <span className="text-[10px] text-muted-foreground truncate max-w-[140px]">{user?.email || "internal.system"}</span>
          </div>
        </div>
      );
    },
    filterFn: (row, id, value) => {
        return value.includes(row.original.user?.name || "System")
    },
  },
  {
    accessorKey: "action",
    header: "Action",
    cell: ({ row }) => {
      const action = row.original.action;
      const meta = row.original.metadata;
      return (
        <div className="flex flex-col gap-1">
            <Badge variant="secondary" className="text-[9px] w-fit uppercase font-bold tracking-tight px-1.5 h-4 border-none bg-muted text-muted-foreground">
                {action}
            </Badge>
            <span className="text-[10px] text-muted-foreground truncate max-w-[150px]">
                {meta?.title || meta?.name || meta?.field || "No additional info"}
            </span>
        </div>
      );
    },
    filterFn: (row, id, value) => {
      return value.includes(row.getValue(id))
    },
  },
  {
    accessorKey: "resourceType",
    header: "Resource",
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="text-[10px] text-foreground uppercase tracking-widest font-bold">{row.original.resourceType}</span>
      </div>
    ),
    filterFn: (row, id, value) => {
      return value.includes(row.getValue(id))
    },
  },
  {
    accessorKey: "userAgent",
    header: "Client Context",
    cell: ({ row }) => {
        const ua = row.original.userAgent || "";
        const browser = ua.includes("Chrome") ? "Chrome" : ua.includes("Firefox") ? "Firefox" : ua.includes("Safari") ? "Safari" : "Browser";
        const platform = ua.includes("Windows") ? "Windows" : ua.includes("Mac") ? "macOS" : ua.includes("Linux") ? "Linux" : "Platform";
        return (
            <div className="flex flex-col max-w-[120px]">
                <span className="text-xs font-medium text-foreground">{browser} on {platform}</span>
                <span className="text-[9px] text-muted-foreground truncate" title={ua}>{ua}</span>
            </div>
        )
    },
  },
];

// --- Faceted Filter Component ---
interface DataTableFacetedFilterProps<TData, TValue> {
  column?: any
  title?: string
  options: {
    label: string
    value: string
    icon?: React.ComponentType<{ className?: string }>
  }[]
}

export function DataTableFacetedFilter<TData, TValue>({
  column,
  title,
  options,
}: DataTableFacetedFilterProps<TData, TValue>) {
  const facets = column?.getFacetedUniqueValues()
  const selectedValues = new Set(column?.getFilterValue() as string[])

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-8 border-dashed shadow-none text-xs">
          <IconFilter className="mr-2 h-3.5 w-3.5" />
          {title}
          {selectedValues?.size > 0 && (
            <>
              <Separator orientation="vertical" className="mx-2 h-4" />
              <Badge
                variant="secondary"
                className="rounded-sm px-1 font-normal lg:hidden"
              >
                {selectedValues.size}
              </Badge>
              <div className="hidden space-x-1 lg:flex">
                {selectedValues.size > 2 ? (
                  <Badge
                    variant="secondary"
                    className="rounded-sm px-1 font-normal"
                  >
                    {selectedValues.size} selected
                  </Badge>
                ) : (
                  options
                    .filter((option) => selectedValues.has(option.value))
                    .map((option) => (
                      <Badge
                        variant="secondary"
                        key={option.value}
                        className="rounded-sm px-1 font-normal"
                      >
                        {option.label}
                      </Badge>
                    ))
                )}
              </div>
            </>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[200px] p-0 shadow-none border-muted/60" align="start">
        <Command>
          <CommandInput placeholder={title} />
          <CommandList>
            <CommandEmpty>No results found.</CommandEmpty>
            <CommandGroup>
              {options.map((option) => {
                const isSelected = selectedValues.has(option.value)
                return (
                  <CommandItem
                    key={option.value}
                    onSelect={() => {
                      if (isSelected) {
                        selectedValues.delete(option.value)
                      } else {
                        selectedValues.add(option.value)
                      }
                      const filterValues = Array.from(selectedValues)
                      column?.setFilterValue(
                        filterValues.length ? filterValues : undefined
                      )
                    }}
                  >
                    <div
                      className={cn(
                        "mr-2 flex h-4 w-4 items-center justify-center rounded-sm border border-primary",
                        isSelected
                          ? "bg-primary text-primary-foreground"
                          : "opacity-50 [&_svg]:invisible"
                      )}
                    >
                      <IconCheck className={cn("h-4 w-4")} />
                    </div>
                    {option.icon && (
                      <option.icon className="mr-2 h-4 w-4 text-muted-foreground" />
                    )}
                    <span>{option.label}</span>
                    {facets?.get(option.value) && (
                      <span className="ml-auto flex h-4 w-4 items-center justify-center text-[10px]">
                        {facets.get(option.value)}
                      </span>
                    )}
                  </CommandItem>
                )
              })}
            </CommandGroup>
            {selectedValues.size > 0 && (
              <>
                <CommandSeparator />
                <CommandGroup>
                  <CommandItem
                    onSelect={() => column?.setFilterValue(undefined)}
                    className="justify-center text-center"
                  >
                    Clear filters
                  </CommandItem>
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

type OrgMember = { user: { id: string; name: string; email: string; image?: string | null } };

// --- Main View Component ---
export function AuditLogView({ logs, members = [] }: { logs: AuditLog[]; members?: OrgMember[] }) {
  const { organization } = useOrg();
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = React.useState<VisibilityState>({});
  const [isExporting, setIsExporting] = React.useState(false);
  const [isExportingInventory, setIsExportingInventory] = React.useState(false);
  const [selectedMemberId, setSelectedMemberId] = React.useState<string | null>(null);

  const filteredLogs = React.useMemo(
    () => selectedMemberId ? logs.filter((l) => (l as any).userId === selectedMemberId) : logs,
    [logs, selectedMemberId],
  );

  const table = useReactTable({
    data: filteredLogs,
    columns,
    state: {
      columnFilters,
      columnVisibility,
    },
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getFacetedRowModel: getFacetedRowModel(),
    getFacetedUniqueValues: getFacetedUniqueValues(),
  });

  const triggerDownload = (csvData: string, filename: string) => {
    const blob = new Blob([csvData], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  const handleExport = async () => {
    if (!organization) return;
    setIsExporting(true);
    const result = await exportAuditLogsAction(organization.id);
    setIsExporting(false);

    if (result.success && result.data) {
      triggerDownload(result.data, `audit-log-${format(new Date(), "yyyy-MM-dd")}.csv`);
      toast.success("Audit log exported successfully");
    } else {
      toast.error("Failed to export logs");
    }
  };

  const handleExportInventory = async () => {
    if (!organization) return;
    setIsExportingInventory(true);
    const result = await exportInventoryLogsAction(organization.id);
    setIsExportingInventory(false);

    if (result.success && result.data) {
      triggerDownload(result.data, `inventory-log-${format(new Date(), "yyyy-MM-dd")}.csv`);
      toast.success("Inventory log exported successfully");
    } else {
      toast.error("Failed to export inventory logs");
    }
  };

  const actionOptions = React.useMemo(() => {
    const actions = Array.from(new Set(filteredLogs.map(l => l.action)));
    return actions.map(a => ({ label: a, value: a }));
  }, [filteredLogs]);

  const resourceOptions = React.useMemo(() => {
    const resources = Array.from(new Set(filteredLogs.map(l => l.resourceType)));
    return resources.map(r => ({ label: r, value: r }));
  }, [filteredLogs]);

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">Audit Log</h1>
          <p className="text-xs text-muted-foreground">Detailed history of research operations and access.</p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              disabled={isExporting || isExportingInventory}
              className="gap-2 h-9 shadow-none"
              size="sm"
            >
              <IconDownload className="h-4 w-4" />
              {isExporting || isExportingInventory ? "Generating..." : "Download Logs"}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-[200px] shadow-none border-muted/60">
            <DropdownMenuLabel className="text-xs">Select log type</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={handleExport} className="text-xs cursor-pointer">
              <IconDownload className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
              All Audit Logs
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={handleExportInventory} className="text-xs cursor-pointer">
              <IconDownload className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
              Inventory Logs Only
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex flex-1 items-center space-x-2 flex-wrap gap-y-2">
            {members.length > 0 && (
              <Select
                value={selectedMemberId ?? "all"}
                onValueChange={(v) => setSelectedMemberId(v === "all" ? null : v)}
              >
                <SelectTrigger className="h-8 w-[180px] text-xs shadow-none border-muted/60">
                  <IconUser className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
                  <SelectValue placeholder="All members" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All members</SelectItem>
                  {members.map((m) => (
                    <SelectItem key={m.user.id} value={m.user.id} className="text-xs">
                      {m.user.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {table.getColumn("action") && (
              <DataTableFacetedFilter
                column={table.getColumn("action")}
                title="Action"
                options={actionOptions}
              />
            )}
            {table.getColumn("resourceType") && (
              <DataTableFacetedFilter
                column={table.getColumn("resourceType")}
                title="Resource"
                options={resourceOptions}
              />
            )}
            {columnFilters.length > 0 && (
              <Button
                variant="ghost"
                onClick={() => table.resetColumnFilters()}
                className="h-8 px-2 lg:px-3 text-xs"
              >
                Reset
                <IconX className="ml-2 h-3.5 w-3.5" />
              </Button>
            )}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="ml-auto hidden h-8 lg:flex shadow-none text-xs"
              >
                <IconSettings2 className="mr-2 h-3.5 w-3.5" />
                Display
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[150px] shadow-none border-muted/60">
              <DropdownMenuLabel className="text-xs">Toggle columns</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {table
                .getAllColumns()
                .filter(
                  (column) =>
                    typeof column.accessorFn !== "undefined" && column.getCanHide()
                )
                .map((column) => {
                  return (
                    <DropdownMenuCheckboxItem
                      key={column.id}
                      className="capitalize text-xs"
                      checked={column.getIsVisible()}
                      onCheckedChange={(value) => column.toggleVisibility(!!value)}
                    >
                      {column.id}
                    </DropdownMenuCheckboxItem>
                  )
                })}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="rounded-md border border-muted/60 bg-background overflow-hidden shadow-none">
          <Table>
            <TableHeader className="bg-muted/30">
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id} className="hover:bg-transparent border-muted/60">
                  {headerGroup.headers.map((header) => {
                    return (
                      <TableHead key={header.id} className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground h-10">
                        {header.isPlaceholder
                          ? null
                          : flexRender(
                              header.column.columnDef.header,
                              header.getContext()
                            )}
                      </TableHead>
                    )
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {table.getRowModel().rows?.length ? (
                table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    data-state={row.getIsSelected() && "selected"}
                    className="hover:bg-muted/20 border-muted/60"
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className="py-2.5">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={columns.length} className="h-24 text-center text-sm text-muted-foreground italic">
                    No matching logs recorded.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
        
        {/* Pagination */}
        <div className="flex items-center justify-between px-2 py-4">
            <div className="text-[10px] text-muted-foreground uppercase font-semibold tracking-wider">
                {table.getFilteredRowModel().rows.length} Total Chronological Events
            </div>
            <div className="flex items-center space-x-2">
                <Button
                    variant="outline"
                    size="sm"
                    className="h-8 shadow-none text-xs"
                    onClick={() => table.previousPage()}
                    disabled={!table.getCanPreviousPage()}
                >
                    Back
                </Button>
                <Button
                    variant="outline"
                    size="sm"
                    className="h-8 shadow-none text-xs"
                    onClick={() => table.nextPage()}
                    disabled={!table.getCanNextPage()}
                >
                    Next
                </Button>
            </div>
        </div>
      </div>
    </div>
  );
}
