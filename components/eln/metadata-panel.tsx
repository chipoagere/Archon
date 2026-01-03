"use client"

import * as React from "react"
import { IconCalendar, IconClock, IconCloudUpload, IconFile, IconFileCode, IconPhoto, IconFileText, IconHash, IconHistory, IconLock, IconPlus, IconTag, IconTrash, IconLayoutSidebarRightCollapse } from "@tabler/icons-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Separator } from "@/components/ui/separator"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

import { Notebook } from "@/src/types"

export function MetadataPanel({ 
  onClose,
  isFinalized = false,
  onFinalizeChange,
  activeEntry
}: { 
  onClose?: () => void,
  isFinalized?: boolean,
  onFinalizeChange?: (finalized: boolean) => void,
  activeEntry?: Notebook | null
}) {
  const [tags, setTags] = React.useState<string[]>(activeEntry?.tags || [])
  const [newTag, setNewTag] = React.useState("")

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault()
    if (newTag && !tags.includes(newTag)) {
      setTags([...tags, newTag])
      setNewTag("")
    }
  }

  const removeTag = (tag: string) => {
    setTags(tags.filter((t) => t !== tag))
  }

  return (
    <div className="flex flex-col h-full bg-background">
      <div className="p-4 border-b flex items-center justify-between shrink-0">
        <h3 className="font-semibold flex items-center gap-2">
          Metadata
        </h3>
        {onClose && (
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={onClose}>
            <IconLayoutSidebarRightCollapse className="w-4 h-4" />
          </Button>
        )}
      </div>
      
      <Tabs defaultValue="properties" className="flex-1 flex flex-col overflow-hidden">
        <div className="px-4 border-b shrink-0">
          <TabsList className="w-full justify-start h-9 p-0 bg-transparent border-b-0">
             <TabsTrigger 
               value="properties" 
               className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 pb-2 pt-1 font-medium text-muted-foreground shadow-none transition-none data-[state=active]:text-foreground hover:text-foreground"
             >
               Properties
             </TabsTrigger>
             <TabsTrigger 
               value="attachments" 
               className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 pb-2 pt-1 font-medium text-muted-foreground shadow-none transition-none data-[state=active]:text-foreground hover:text-foreground"
             >
               Attachments
             </TabsTrigger>
             <TabsTrigger 
               value="versions" 
               className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 pb-2 pt-1 font-medium text-muted-foreground shadow-none transition-none data-[state=active]:text-foreground hover:text-foreground"
             >
               Versions
             </TabsTrigger>
          </TabsList>
        </div>

        <div className="flex-1 overflow-hidden">
           <TabsContent value="properties" className="h-full m-0 data-[state=inactive]:hidden">
              <ScrollArea className="h-full">
                 <div className="p-6 space-y-8">
                    {/* Status Section */}
                    <section className="space-y-3">
                      <div>
                        <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
                          Entry Status
                        </h4>
                        <p className="text-xs text-muted-foreground mt-1">
                          Manage the lifecycle state of this notebook entry.
                        </p>
                      </div>
                      
                      <div className="flex items-center justify-between p-3 border rounded-md bg-muted/20">
                        <div className="flex items-center gap-2">
                          {isFinalized ? (
                            <IconLock className="w-4 h-4 text-orange-500" />
                          ) : (
                            <IconClock className="w-4 h-4 text-blue-500" />
                          )}
                          <span className="text-sm font-medium">
                            {isFinalized ? "Finalized (Read-only)" : "Draft (Editable)"}
                          </span>
                        </div>
                        <Button 
                          variant={isFinalized ? "secondary" : "default"} 
                          size="sm"
                          onClick={() => onFinalizeChange?.(!isFinalized)}
                        >
                          {isFinalized ? "Unlock" : "Finalize"}
                        </Button>
                      </div>
                      {isFinalized && (
                        <p className="text-xs text-muted-foreground border-l-2 border-orange-500 pl-2">
                          This entry is locked. Unlocking will create a new version audit trail.
                        </p>
                      )}
                    </section>

                    <Separator />

                    {/* Tags Section */}
                    <section className="space-y-3">
                      <div>
                         <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
                          <IconTag className="w-4 h-4" />
                          Tags & Projects
                        </h4>
                        <p className="text-xs text-muted-foreground mt-1">
                          Associate this entry with projects or keywords.
                        </p>
                      </div>

                      <form onSubmit={handleAddTag} className="flex gap-2">
                        <Input 
                          placeholder="Add a tag..." 
                          value={newTag}
                          onChange={(e) => setNewTag(e.target.value)}
                          className="h-8 text-sm"
                          disabled={isFinalized}
                        />
                        <Button type="submit" size="sm" variant="secondary" className="h-8" disabled={isFinalized}>
                          <IconPlus className="w-4 h-4" />
                        </Button>
                      </form>
                      <div className="flex flex-wrap gap-2 pt-1">
                        {tags.map((tag) => (
                          <Badge key={tag} variant="secondary" className="text-xs gap-1 pr-1 font-normal">
                            {tag}
                            {!isFinalized && (
                              <button 
                                onClick={() => removeTag(tag)}
                                className="ml-1 hover:text-destructive focus:outline-hidden rounded-full p-0.5 hover:bg-muted"
                              >
                                <IconPlus className="w-3 h-3 rotate-45" />
                              </button>
                            )}
                          </Badge>
                        ))}
                      </div>
                    </section>
                 </div>
              </ScrollArea>
           </TabsContent>

           <TabsContent value="attachments" className="h-full m-0 data-[state=inactive]:hidden">
              <ScrollArea className="h-full">
                 <div className="p-6">
                    {/* Attachments Section */}
                    <section className="space-y-3">
                       <div className="flex items-center justify-between">
                          <div>
                             <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
                              <IconFile className="w-4 h-4" />
                              Files
                            </h4>
                            <p className="text-xs text-muted-foreground mt-1">
                              Upload relevant data files, images, or PDFs.
                            </p>
                          </div>
                          <Button variant="outline" size="icon" className="h-7 w-7" disabled={isFinalized} title="Upload File">
                            <IconCloudUpload className="w-4 h-4" />
                          </Button>
                      </div>
                      
                      <div className="space-y-2 pt-1">
                        {/* Mock Files */}
                        <div className="flex items-center gap-3 p-2 border rounded-md hover:bg-muted/50 transition-colors group">
                          <div className="h-8 w-8 shrink-0 rounded-sm bg-muted flex items-center justify-center text-muted-foreground">
                            <IconFileText className="w-4 h-4" />
                          </div>
                          <div className="flex-1 overflow-hidden min-w-0">
                            <p className="text-sm font-medium truncate">protocol_v1.pdf</p>
                            <p className="text-xs text-muted-foreground">2.4 MB • Today</p>
                          </div>
                          {!isFinalized && (
                            <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 opacity-0 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive">
                              <IconTrash className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>

                        <div className="flex items-center gap-3 p-2 border rounded-md hover:bg-muted/50 transition-colors group">
                          <div className="h-8 w-8 shrink-0 rounded-sm bg-muted flex items-center justify-center text-muted-foreground">
                            <IconPhoto className="w-4 h-4" />
                          </div>
                          <div className="flex-1 overflow-hidden min-w-0">
                            <p className="text-sm font-medium truncate">result_graph.png</p>
                            <p className="text-xs text-muted-foreground">1.1 MB • Yesterday</p>
                          </div>
                          {!isFinalized && (
                            <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 opacity-0 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive">
                              <IconTrash className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>

                        <div className="flex items-center gap-3 p-2 border rounded-md hover:bg-muted/50 transition-colors group">
                          <div className="h-8 w-8 shrink-0 rounded-sm bg-muted flex items-center justify-center text-muted-foreground">
                            <IconFileCode className="w-4 h-4" />
                          </div>
                          <div className="flex-1 overflow-hidden min-w-0">
                            <p className="text-sm font-medium truncate">analysis_script.py</p>
                            <p className="text-xs text-muted-foreground">4 KB • Dec 28</p>
                          </div>
                          {!isFinalized && (
                            <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0 opacity-0 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive">
                              <IconTrash className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </section>
                 </div>
              </ScrollArea>
           </TabsContent>

           <TabsContent value="versions" className="h-full m-0 data-[state=inactive]:hidden">
              <ScrollArea className="h-full">
                 <div className="p-6">
                    {/* Version History Section */}
                    <section className="space-y-3">
                       <div>
                         <h4 className="text-sm font-semibold text-foreground flex items-center gap-2">
                          <IconHistory className="w-4 h-4" />
                          History
                        </h4>
                        <p className="text-xs text-muted-foreground mt-1">
                          Track changes and view previous iterations.
                        </p>
                       </div>

                      <div className="space-y-6 ml-1 pl-4 border-l-2 border-muted relative pt-2">
                        <div className="relative">
                          <div className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary ring-4 ring-background" />
                          <p className="text-sm font-medium">Version 2.0 (Current)</p>
                          <div className="text-xs text-muted-foreground mt-0.5">
                            <span className="font-medium text-foreground">You</span> edited just now
                          </div>
                        </div>
                        <div className="relative opacity-70">
                          <div className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-muted-foreground ring-4 ring-background" />
                           <p className="text-sm font-medium">Version 1.1</p>
                           <div className="text-xs text-muted-foreground mt-0.5">
                            Finalized yesterday by <span className="font-medium text-foreground">You</span>
                          </div>
                        </div>
                        <div className="relative opacity-50">
                          <div className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-muted-foreground ring-4 ring-background" />
                           <p className="text-sm font-medium">Version 1.0</p>
                           <div className="text-xs text-muted-foreground mt-0.5">
                            Created Dec 27 by <span className="font-medium text-foreground">You</span>
                          </div>
                        </div>
                      </div>
                    </section>
                 </div>
              </ScrollArea>
           </TabsContent>
        </div>
      </Tabs>
    </div>
  )
}
