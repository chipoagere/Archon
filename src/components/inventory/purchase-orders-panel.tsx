"use client";

import * as React from "react";
import { format } from "date-fns";
import {
  IconTruckDelivery,
  IconLoader2,
  IconRobot,
  IconUser,
  IconAlertTriangle,
} from "@tabler/icons-react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/src/lib/utils";
import {
  listPurchaseOrdersAction,
  updatePurchaseOrderStatusAction,
} from "@/src/lib/actions/stock-scanning";

interface OrderRow {
  id: string;
  reference: string;
  itemName: string;
  supplierName: string | null;
  supplierEmail: string | null;
  quantity: number;
  unit: string;
  status: string;
  automatic: boolean;
  triggeredAtQuantity: number | null;
  sentTo: string | null;
  sentAt: string | null;
  sendError: string | null;
  createdAt: string;
}

const STATUS_STYLES: Record<string, string> = {
  DRAFT: "bg-amber-500/10 text-amber-700 dark:text-amber-500",
  SENT: "bg-blue-500/10 text-blue-700 dark:text-blue-400",
  ACKNOWLEDGED: "bg-violet-500/10 text-violet-700 dark:text-violet-400",
  RECEIVED: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-500",
  CANCELLED: "bg-muted text-muted-foreground",
};

/**
 * Purchase orders raised against suppliers.
 *
 * Orders raised by a threshold are marked as such. An order nobody placed still
 * has to be answerable for, and "the system did it" is only an acceptable
 * answer if the system says so plainly and shows what triggered it.
 */
export function PurchaseOrdersPanel({
  open,
  onOpenChange,
  orgSlug,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
}) {
  const [orders, setOrders] = React.useState<OrderRow[]>([]);
  const [loading, setLoading] = React.useState(true);

  const load = React.useCallback(async () => {
    const result = await listPurchaseOrdersAction(orgSlug);
    if ("data" in result && result.data) setOrders(result.data);
    setLoading(false);
  }, [orgSlug]);

  React.useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const setStatus = async (order: OrderRow, status: string) => {
    const result = await updatePurchaseOrderStatusAction(
      orgSlug,
      order.id,
      status as "SENT" | "ACKNOWLEDGED" | "RECEIVED" | "CANCELLED",
    );
    if ("error" in result) {
      toast.error(result.error ?? "Could not update the order");
      return;
    }
    toast.success(`${order.reference} marked ${status.toLowerCase()}`);
    void load();
  };

  const failed = orders.filter((o) => o.sendError);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl w-[calc(100vw-3rem)] max-h-[85vh] flex flex-col p-0">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <IconTruckDelivery className="h-5 w-5" />
            Purchase orders
          </DialogTitle>
          <DialogDescription>
            Orders raised against suppliers, including those raised automatically when
            stock reached its reorder point.
          </DialogDescription>
        </DialogHeader>

        {failed.length > 0 && (
          <div className="mx-6 mb-3 flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3 shrink-0">
            <IconAlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
            <p className="text-xs text-destructive">
              {failed.length} order{failed.length === 1 ? "" : "s"} could not be emailed
              and {failed.length === 1 ? "is" : "are"} still a draft. Check the supplier
              address and your SMTP settings.
            </p>
          </div>
        )}

        <ScrollArea className="flex-1 min-h-0">
          <div className="px-6 pb-6">
            {loading ? (
              <div className="flex justify-center py-12">
                <IconLoader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : orders.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-12">
                No purchase orders yet. One is raised automatically when an item with
                automatic reordering enabled reaches its reorder point.
              </p>
            ) : (
              <div className="rounded-lg border divide-y">
                {orders.map((o) => (
                  <div key={o.id} className="p-3 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <code className="text-xs font-mono font-medium">{o.reference}</code>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-medium",
                              STATUS_STYLES[o.status] ?? "bg-muted",
                            )}
                          >
                            {o.status}
                          </span>
                          <Badge variant="outline" className="text-[10px] gap-1">
                            {o.automatic ? (
                              <>
                                <IconRobot className="h-2.5 w-2.5" />
                                Automatic
                              </>
                            ) : (
                              <>
                                <IconUser className="h-2.5 w-2.5" />
                                Manual
                              </>
                            )}
                          </Badge>
                        </div>
                        <div className="text-sm mt-1">
                          {o.quantity} {o.unit} — {o.itemName}
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                          {o.supplierName ?? "No supplier linked"}
                          {o.sentAt
                            ? ` · sent to ${o.sentTo} on ${format(new Date(o.sentAt), "d MMM HH:mm")}`
                            : ` · raised ${format(new Date(o.createdAt), "d MMM HH:mm")}`}
                          {o.automatic && o.triggeredAtQuantity !== null
                            ? ` · triggered at ${o.triggeredAtQuantity} in stock`
                            : ""}
                        </div>
                        {o.sendError && (
                          <div className="text-[11px] text-destructive mt-1">
                            Email failed: {o.sendError}
                          </div>
                        )}
                      </div>

                      {o.status !== "RECEIVED" && o.status !== "CANCELLED" && (
                        <Select onValueChange={(v) => void setStatus(o, v)}>
                          <SelectTrigger className="h-8 w-36 text-xs shrink-0">
                            <SelectValue placeholder="Update" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="SENT">Mark sent</SelectItem>
                            <SelectItem value="ACKNOWLEDGED">Mark acknowledged</SelectItem>
                            <SelectItem value="RECEIVED">Mark received</SelectItem>
                            <SelectItem value="CANCELLED">Cancel</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
