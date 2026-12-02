import { useState } from "react";
import { Download, FileArchive, FileText, Braces, MonitorPlay, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface StoryExportOptions {
  onExportInk: () => void | Promise<void>;
  onExportProject?: () => void | Promise<void>;
  onExportProjectZip?: () => void | Promise<void>;
  onExportJson: () => void | Promise<void>;
  onConfigureHtml: () => void;
  hasMultipleFiles?: boolean;
  isExporting?: boolean;
}

interface StoryExportMenuProps {
  actions: ReturnType<typeof getStoryExportActions>;
  iconOnly?: boolean;
}

interface StoryExportAction {
  id: "ink" | "project" | "zip" | "json" | "html";
  icon: LucideIcon;
  title: string;
  mobileTitle: string;
  description: string;
  disabled: boolean;
  onSelect: () => void | Promise<void>;
}

type ExportMenuItemProps = Pick<StoryExportAction, "icon" | "title" | "description" | "disabled" | "onSelect">;

function ExportMenuItem({ icon: Icon, title, description, disabled, onSelect }: ExportMenuItemProps) {
  return (
    <DropdownMenuItem
      onSelect={onSelect}
      disabled={disabled}
      className="group flex cursor-pointer items-start gap-3 rounded-md px-2 py-2 transition-colors focus:bg-accent focus:outline-none data-[disabled]:opacity-50"
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-text-secondary transition-colors group-focus:text-text-emphasis" />
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[0.875rem] font-medium leading-tight text-text-emphasis">{title}</span>
        <span className="text-[0.75rem] leading-snug text-text-secondary">{description}</span>
      </div>
    </DropdownMenuItem>
  );
}

function GroupLabel({ children }: { children: string }) {
  return (
    <DropdownMenuLabel className="px-2 pb-1 pt-2 text-[0.75rem] font-medium uppercase tracking-[0.05em] text-text-secondary">
      {children}
    </DropdownMenuLabel>
  );
}

export function getStoryExportActions({
  onExportInk,
  onExportProject,
  onExportProjectZip,
  onExportJson,
  onConfigureHtml,
  hasMultipleFiles = false,
  isExporting = false,
}: StoryExportOptions): { source: StoryExportAction[]; build: StoryExportAction[] } {
  const source: StoryExportAction[] = [
    {
      id: "ink",
      icon: FileText,
      title: "Ink source (.ink)",
      mobileTitle: "Current .ink file",
      description: "This file, for editing in any Ink tool.",
      disabled: isExporting,
      onSelect: onExportInk,
    },
  ];

  if (hasMultipleFiles && onExportProject) {
    source.push({
      id: "project",
      icon: FileArchive,
      title: "InkPad project (.inkpad)",
      mobileTitle: "Full .inkpad project",
      description: "Every file in this project. Reopens in InkPad.",
      disabled: isExporting,
      onSelect: onExportProject,
    });

    if (onExportProjectZip) {
      source.push({
        id: "zip",
        icon: FileArchive,
        title: "Project ZIP",
        mobileTitle: "Project ZIP",
        description: "The same files as a standard ZIP.",
        disabled: isExporting,
        onSelect: onExportProjectZip,
      });
    }
  }

  return {
    source,
    build: [
      {
        id: "json",
        icon: Braces,
        title: "Compiled JSON",
        mobileTitle: "JSON",
        description: "Runtime story for inkjs or a custom engine.",
        disabled: isExporting,
        onSelect: onExportJson,
      },
      {
        id: "html",
        icon: MonitorPlay,
        title: "Playable HTML…",
        mobileTitle: "Playable HTML",
        description: "Standalone web page with theme and typeface options.",
        disabled: isExporting,
        onSelect: onConfigureHtml,
      },
    ],
  };
}

function renderExportAction({ id, icon, title, description, disabled, onSelect }: StoryExportAction) {
  return (
    <ExportMenuItem
      key={id}
      icon={icon}
      title={title}
      description={description}
      disabled={disabled}
      onSelect={id === "html" ? () => void window.setTimeout(onSelect, 0) : () => void onSelect()}
    />
  );
}

export function StoryExportMenu({ actions, iconOnly = false }: StoryExportMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerClassName = cn(
    "text-[0.8125rem] text-text-primary hover:bg-accent hover:text-text-emphasis data-[state=open]:bg-accent data-[state=open]:text-text-emphasis",
    iconOnly ? "h-8 w-8 p-0" : "h-8 gap-1.5 px-2.5",
  );

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      {iconOnly ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                aria-label="Export"
                className={triggerClassName}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">Export</TooltipContent>
        </Tooltip>
      ) : (
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className={triggerClassName}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export
          </Button>
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent align="start" className="w-[288px] border-border-color bg-panel-bg p-1.5 shadow-md">
        <DropdownMenuGroup>
          <GroupLabel>Source</GroupLabel>
          {actions.source.map(renderExportAction)}
        </DropdownMenuGroup>

        <DropdownMenuSeparator className="my-1 bg-border-color/60" />

        <DropdownMenuGroup>
          <GroupLabel>Build</GroupLabel>
          {actions.build.map(renderExportAction)}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
