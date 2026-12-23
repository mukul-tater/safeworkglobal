import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Briefcase, CreditCard, HardHat, Loader2, Store } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useDebounce } from "@/hooks/use-debounce";
import { adminSearch, type AdminSearchResult } from "@/lib/adminConsole";

type Kind = AdminSearchResult["kind"];

const KIND_META: Record<Kind, { heading: string; icon: typeof HardHat }> = {
  worker: { heading: "Workers", icon: HardHat },
  partner: { heading: "Partners", icon: Store },
  job: { heading: "Jobs", icon: Briefcase },
  payment: { heading: "Payments", icon: CreditCard },
};

const KIND_ORDER: Kind[] = ["worker", "partner", "job", "payment"];

/**
 * Where each result opens. Partners open their own detail; workers have no
 * per-record URL yet, so they open the list pre-filtered by name.
 */
function resultHref(result: AdminSearchResult): string {
  switch (result.kind) {
    case "worker":
      return `/admin/workers?q=${encodeURIComponent(result.title)}`;
    case "partner":
      return `/admin/partners?partner=${encodeURIComponent(result.id)}`;
    case "job":
      return `/admin/edit-job/${result.id}`;
    case "payment":
      return "/admin/journey-ops?tab=payment";
  }
}

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/** Admin-wide search across workers, partners, jobs and payments. Opens with ⌘K / Ctrl+K. */
export default function AdminCommandSearch({ open, onOpenChange }: Props) {
  const navigate = useNavigate();
  const [input, setInput] = useState("");
  const query = useDebounce(input.trim(), 250);
  const enabled = open && query.length >= 2;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  useEffect(() => {
    if (!open) setInput("");
  }, [open]);

  const results = useQuery({
    queryKey: ["admin-search", query],
    queryFn: () => adminSearch(query, 6),
    enabled,
    staleTime: 30_000,
  });

  const rows = enabled ? (results.data ?? []) : [];
  const grouped = KIND_ORDER.map((kind) => ({
    kind,
    items: rows.filter((row) => row.kind === kind),
  })).filter((group) => group.items.length > 0);

  const go = (result: AdminSearchResult) => {
    onOpenChange(false);
    navigate(resultHref(result));
  };

  let status: string | null = null;
  if (input.trim().length < 2) status = "Type at least 2 characters to search workers, partners, jobs and payments.";
  else if (results.error) status = results.error instanceof Error ? results.error.message : "Search failed.";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-hidden p-0 shadow-lg">
        <DialogTitle className="sr-only">Search the admin console</DialogTitle>
        <Command shouldFilter={false}>
          <CommandInput
            value={input}
            onValueChange={setInput}
            placeholder="Name, email, phone, job title or ID…"
          />
          <CommandList>
            {status ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">{status}</p>
            ) : results.isFetching && rows.length === 0 ? (
              <p className="flex items-center justify-center gap-2 px-4 py-6 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Searching…
              </p>
            ) : (
              <CommandEmpty>No matches.</CommandEmpty>
            )}
            {!status &&
              grouped.map((group) => {
                const { heading, icon: Icon } = KIND_META[group.kind];
                return (
                  <CommandGroup key={group.kind} heading={heading}>
                    {group.items.map((result) => (
                      <CommandItem
                        key={`${result.kind}:${result.id}`}
                        value={`${result.kind}:${result.id}`}
                        onSelect={() => go(result)}
                      >
                        <Icon className="mr-2 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">{result.title}</span>
                          {result.subtitle && (
                            <span className="block truncate text-xs text-muted-foreground">{result.subtitle}</span>
                          )}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                );
              })}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
