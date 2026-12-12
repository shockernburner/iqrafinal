import { memo, useEffect, useState } from "react";
import { keepPreviousData, useQueryClient } from "@tanstack/react-query";
import {
  useGetAdminIndexingProgress,
  useListAdminDocuments,
  useRetryFailedAdminDocuments,
  type AdminIndexingProgress,
} from "@workspace/api-client-react";
import { ChevronLeft, ChevronRight, Loader2, MoreHorizontal, Search } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 300;
const PROGRESS_REFRESH_MS = 10_000;

export type DocumentAction = "activate" | "deactivate" | "delete";

/** Queued / indexing / done / failed counts, refreshed while there is work left. */
export function IndexingProgress() {
  const { data } = useGetAdminIndexingProgress({
    query: {
      refetchInterval: (query: any) => {
        const p = query?.state?.data as AdminIndexingProgress | undefined;
        return p && p.queued + p.processing > 0 ? PROGRESS_REFRESH_MS : false;
      },
      refetchIntervalInBackground: false,
    },
  } as any);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const retryFailed = useRetryFailedAdminDocuments({
    mutation: {
      onSuccess: ({ retried }) => {
        toast({
          title: retried > 0 ? `Indexing ${retried.toLocaleString()} failed document${retried === 1 ? "" : "s"} again` : "Nothing to retry",
          description: retried > 0 ? undefined : "Failed documents that were already indexed once must be uploaded again.",
        });
        queryClient.invalidateQueries({ queryKey: ["/api/admin/documents/indexing-progress"] });
        queryClient.invalidateQueries({ queryKey: ["/api/admin/documents"] });
      },
      onError: (err: any) =>
        toast({ title: "Could not retry", description: err?.data?.error ?? err?.message, variant: "destructive" }),
    },
  });
  if (!data) return null;
  const total = data.queued + data.processing + data.succeeded + data.failed;
  if (total === 0) return null;
  const finished = data.succeeded + data.failed;
  const working = data.queued + data.processing > 0;
  const n = (v: number) => v.toLocaleString();

  return (
    <div className="mb-6 rounded-lg border p-4 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium flex items-center gap-2">
          {working ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
          Indexing{" "}
          <Badge variant={working ? "secondary" : "default"}>{working ? "in progress" : "up to date"}</Badge>
        </span>
        <span className="text-sm text-muted-foreground tabular-nums">
          {n(finished)} of {n(total)} ({Math.floor((finished / total) * 100)}%)
        </span>
      </div>
      <Progress value={(finished / total) * 100} aria-label="Indexing progress" />
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground tabular-nums">
          {n(data.succeeded)} indexed, {n(data.processing)} indexing now, {n(data.queued)} waiting, {n(data.failed)} failed
        </p>
        {data.failed > 0 && (
          <Button size="sm" variant="outline" onClick={() => retryFailed.mutate()} disabled={retryFailed.isPending}>
            {retryFailed.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
            Retry all failed
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * The knowledge base holds tens of thousands of documents, so the server sends
 * one page at a time and searches by title itself. Memoised so the dashboard's
 * periodic stats refresh and dialog state changes don't re-render the table.
 */
export const AdminDocumentsTable = memo(function AdminDocumentsTable({
  onAction,
}: {
  onAction: (id: string, action: DocumentAction) => void;
}) {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearch(query.trim());
      setPage(0);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const params = { page, pageSize: PAGE_SIZE, ...(search ? { q: search } : {}) };
  const { data, isLoading, isFetching, isError } = useListAdminDocuments(params, {
    query: { placeholderData: keepPreviousData },
  } as any);

  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  useEffect(() => {
    if (data && page > pageCount - 1) setPage(pageCount - 1);
  }, [data, page, pageCount]);

  const rows = data?.documents ?? [];
  const start = page * PAGE_SIZE;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search documents by title…"
            className="pl-9"
            aria-label="Search documents by title"
          />
        </div>
        <p className="text-sm text-muted-foreground tabular-nums flex items-center gap-2">
          {isFetching ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
          {isLoading
            ? "Loading…"
            : total === 0
              ? "No matches"
              : `${(start + 1).toLocaleString()}–${Math.min(start + PAGE_SIZE, total).toLocaleString()} of ${total.toLocaleString()}`}
        </p>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Title</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Created</TableHead>
            <TableHead className="w-16"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((doc) => (
            <TableRow key={doc.id}>
              <TableCell className="font-medium">{doc.title}</TableCell>
              <TableCell>
                <Badge variant={doc.status === "active" ? "default" : "secondary"}>{doc.status}</Badge>
              </TableCell>
              <TableCell className="text-muted-foreground">{new Date(doc.createdAt).toLocaleDateString()}</TableCell>
              <TableCell>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Actions for ${doc.title}`}>
                      <MoreHorizontal className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {doc.status !== "active" && (
                      <DropdownMenuItem onClick={() => onAction(doc.id, "activate")}>Activate</DropdownMenuItem>
                    )}
                    {doc.status === "active" && (
                      <DropdownMenuItem onClick={() => onAction(doc.id, "deactivate")}>Deactivate</DropdownMenuItem>
                    )}
                    <DropdownMenuItem
                      className="text-destructive focus:bg-destructive focus:text-destructive-foreground"
                      onClick={() => onAction(doc.id, "delete")}
                    >
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && (
            <TableRow>
              <TableCell colSpan={4} className="text-center py-4 text-muted-foreground">
                {isLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin inline" />
                ) : isError ? (
                  "Couldn't load documents. Try refreshing the page."
                ) : search ? (
                  "No documents match your search."
                ) : (
                  "No documents found."
                )}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      {pageCount > 1 && (
        <div className="flex items-center justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => setPage((p) => p - 1)} disabled={page === 0}>
            <ChevronLeft className="w-4 h-4 mr-1" /> Previous
          </Button>
          <span className="text-sm text-muted-foreground tabular-nums">
            Page {(page + 1).toLocaleString()} of {pageCount.toLocaleString()}
          </span>
          <Button variant="outline" size="sm" onClick={() => setPage((p) => p + 1)} disabled={page >= pageCount - 1}>
            Next <ChevronRight className="w-4 h-4 ml-1" />
          </Button>
        </div>
      )}
    </div>
  );
});
