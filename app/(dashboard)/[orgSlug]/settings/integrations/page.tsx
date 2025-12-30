"use client";

import {
  IconBrandGoogleDrive,
  IconBrandOnedrive,
  IconBrandDropbox,
  IconBrandSlack,
  IconBrandGithub,
  IconBrandNotion,
  IconBrandTrello,
  IconBrandFigma,
  IconBrandStripe,
  IconSettings,
  IconLink,
  IconCheck,
  IconSearch,
  IconCloud,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";

interface Integration {
  id: string;
  name: string;
  description: string;
  icon: React.ElementType;
  category: "storage" | "communication" | "productivity" | "finance" | "design";
  connected: boolean;
}

const integrations: Integration[] = [
  {
    id: "google-drive",
    name: "Google Drive",
    description: "Store and access your lab data securely from anywhere.",
    icon: IconBrandGoogleDrive,
    category: "storage",
    connected: true,
  },
  {
    id: "onedrive",
    name: "OneDrive",
    description: "Microsoft's cloud storage for collaborative research.",
    icon: IconBrandOnedrive,
    category: "storage",
    connected: false,
  },
  {
    id: "dropbox",
    name: "Dropbox",
    description: "Centralize your research files and sync across devices.",
    icon: IconBrandDropbox,
    category: "storage",
    connected: false,
  },
  {
    id: "slack",
    name: "Slack",
    description: "Collaborate with your team in real-time channels.",
    icon: IconBrandSlack,
    category: "communication",
    connected: true,
  },
  {
    id: "github",
    name: "GitHub",
    description: "Version control for your research code and scripts.",
    icon: IconBrandGithub,
    category: "productivity",
    connected: false,
  },
  {
    id: "notion",
    name: "Notion",
    description: "All-in-one workspace for your lab notes and tasks.",
    icon: IconBrandNotion,
    category: "productivity",
    connected: true,
  },
  {
    id: "trello",
    name: "Trello",
    description: "Manage projects and experiments with boards.",
    icon: IconBrandTrello,
    category: "productivity",
    connected: false,
  },
  {
    id: "figma",
    name: "Figma",
    description: "Design diagrams and figures for your publications.",
    icon: IconBrandFigma,
    category: "design",
    connected: false,
  },
   {
    id: "stripe",
    name: "Stripe",
    description: "Manage payments and billing for your lab services.",
    icon: IconBrandStripe,
    category: "finance",
    connected: false,
  },
];

export default function IntegrationsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Integrations</h3>
        <p className="text-sm text-muted-foreground">
          Connect your favorite tools to streamline your research workflow.
        </p>
      </div>
      <Separator />

      <div className="flex items-center space-x-2">
        <div className="relative flex-1">
          <IconSearch className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Search integrations..."
            className="pl-9 w-full md:w-[300px]"
          />
        </div>
      </div>

      <Tabs defaultValue="all" className="w-full">
        <TabsList className="flex flex-wrap h-auto gap-2 bg-transparent p-0 justify-start mb-6">
          <TabsTrigger 
            value="all" 
            className="data-[state=active]:bg-muted data-[state=active]:shadow-none rounded-md px-4 py-1.5 border"
          >
            All integrations
          </TabsTrigger>
          <TabsTrigger 
            value="storage" 
             className="data-[state=active]:bg-muted data-[state=active]:shadow-none rounded-md px-4 py-1.5 border"
          >
            Storage
          </TabsTrigger>
          <TabsTrigger 
            value="communication" 
             className="data-[state=active]:bg-muted data-[state=active]:shadow-none rounded-md px-4 py-1.5 border"
          >
            Communication
          </TabsTrigger>
          <TabsTrigger 
            value="productivity" 
             className="data-[state=active]:bg-muted data-[state=active]:shadow-none rounded-md px-4 py-1.5 border"
          >
            Productivity
          </TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {integrations.map((integration) => (
              <IntegrationCard key={integration.id} integration={integration} />
            ))}
          </div>
        </TabsContent>
        
        <TabsContent value="storage" className="space-y-4">
           <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {integrations
              .filter((i) => i.category === "storage")
              .map((integration) => (
                <IntegrationCard key={integration.id} integration={integration} />
              ))}
          </div>
        </TabsContent>

        <TabsContent value="communication" className="space-y-4">
           <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {integrations
              .filter((i) => i.category === "communication")
              .map((integration) => (
                <IntegrationCard key={integration.id} integration={integration} />
              ))}
          </div>
        </TabsContent>

         <TabsContent value="productivity" className="space-y-4">
           <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {integrations
              .filter((i) => i.category === "productivity")
              .map((integration) => (
                <IntegrationCard key={integration.id} integration={integration} />
              ))}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function IntegrationCard({ integration }: { integration: Integration }) {
  return (
    <Card className="flex flex-col h-full hover:shadow-sm transition-shadow">
      <CardHeader className="flex flex-row items-start space-y-0 pb-2 gap-4">
        <div className="p-2 rounded-md bg-muted/50 border">
          <integration.icon className="h-6 w-6 text-foreground" />
        </div>
        <div className="space-y-1">
          <CardTitle className="text-base font-semibold">{integration.name}</CardTitle>
          <CardDescription className="line-clamp-2">
            {integration.description}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="flex-1">
         {/* Spacer */}
      </CardContent>
      <CardFooter className="flex items-center justify-between border-t p-4 bg-muted/5">
        <Button variant="outline" size="icon" className="h-8 w-8 text-muted-foreground">
          <IconSettings className="h-4 w-4" />
          <span className="sr-only">Settings</span>
        </Button>
        {integration.connected ? (
          <div className="flex items-center gap-2 text-sm font-medium text-green-600 bg-green-50 dark:bg-green-900/20 dark:text-green-400 px-3 py-1 rounded-md border border-green-100 dark:border-green-800">
            <IconCheck className="h-3.5 w-3.5" />
            Connected
          </div>
        ) : (
          <Button variant="outline" size="sm" className="gap-2 h-8">
            <IconLink className="h-3.5 w-3.5" />
            Connect
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}