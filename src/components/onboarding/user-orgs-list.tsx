import Link from "next/link";
import { ArrowRight, Building2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Organization } from "@/src/types";
import Image from "next/image";

export function UserOrgsList({ organizations }: { organizations: Organization[] }) {
  if (!organizations || organizations.length === 0) return null;

  return (
    <div className="rounded-xl border bg-card text-card-foreground shadow-sm p-6">
      <h2 className="font-semibold text-lg mb-4">Your Organizations</h2>
      <div className="grid gap-3">
        {organizations.map((org) => (
          <div key={org.id} className="flex items-center justify-between p-4 border rounded-lg hover:bg-muted/50 transition-colors">
            <div className="flex items-center gap-3">
                <div className="bg-primary/10 p-2 rounded-md">
                    {org.logo ? (
                        <Image src={org.logo} alt={org.name} width={20} height={20} className="size-5 object-contain" />
                    ) : (
                        <Building2 className="size-5 text-primary" />
                    )}
                </div>
                <div className="flex flex-col">
                    <span className="font-medium">{org.name}</span>
                    <span className="text-xs text-muted-foreground">/{org.slug}</span>
                </div>
            </div>
            <Button asChild variant="outline" size="sm">
                <Link href={`/${org.slug}`}>
                    Enter <ArrowRight className="ml-2 h-4 w-4" />
                </Link>
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
