"use client";

import { useMemo, useState } from "react";

import { Button, Card } from "@/components/ui";

import { formatValue } from "./format";
import type { TableData, TableRow } from "./types";

const PAGE_SIZES = [10, 25, 50];

/**
 * The tab's full table: search, sort, show/hide columns, paging, and a row click.
 * It paginates the rows it is given; with the live API the same props are filled page by
 * page (`total` > rows.length) and the controls call `onPage` instead.
 */
export default function DataTable({
    table,
    onRowClick,
}: {
    table: TableData;
    onRowClick?: (row: TableRow) => void;
}) {
    const [query, setQuery] = useState("");
    const [sortKey, setSortKey] = useState<string | undefined>(table.sortKey);
    const [sortDir, setSortDir] = useState<"asc" | "desc">(table.sortDir ?? "asc");
    const [pageSize, setPageSize] = useState(10);
    const [page, setPage] = useState(0);
    const [hidden, setHidden] = useState<Set<string>>(new Set());
    const [showColumns, setShowColumns] = useState(false);

    const columns = table.columns.filter((c) => !hidden.has(c.key));

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        const rows = q
            ? table.rows.filter((row) =>
                  table.searchKeys.some((key) =>
                      String(row[key] ?? "")
                          .toLowerCase()
                          .includes(q),
                  ),
              )
            : table.rows.slice();
        if (sortKey) {
            rows.sort((a, b) => {
                const x = a[sortKey];
                const y = b[sortKey];
                const result =
                    typeof x === "number" && typeof y === "number"
                        ? x - y
                        : String(x ?? "").localeCompare(String(y ?? ""), undefined, {
                              numeric: true,
                          });
                return sortDir === "asc" ? result : -result;
            });
        }
        return rows;
    }, [table.rows, table.searchKeys, query, sortKey, sortDir]);

    const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
    const current = Math.min(page, pages - 1);
    const visible = filtered.slice(current * pageSize, (current + 1) * pageSize);

    const sortBy = (key: string) => {
        if (sortKey === key) setSortDir(sortDir === "asc" ? "desc" : "asc");
        else {
            setSortKey(key);
            setSortDir("asc");
        }
        setPage(0);
    };

    return (
        <Card className="dashboard-card !p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-foreground text-sm font-semibold">
                    {table.title}{" "}
                    <span className="text-muted-foreground font-normal">
                        ({filtered.length.toLocaleString("en-IN")})
                    </span>
                </h3>
                <div className="flex items-center gap-2">
                    <input
                        value={query}
                        onChange={(e) => {
                            setQuery(e.target.value);
                            setPage(0);
                        }}
                        placeholder="Search..."
                        aria-label="Search the table"
                        className="border-input bg-background h-8 w-40 rounded-md border px-2 text-sm"
                    />
                    <div className="relative">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setShowColumns((open) => !open)}
                        >
                            Columns
                        </Button>
                        {showColumns && (
                            <div className="border-border bg-popover absolute right-0 z-20 mt-1 w-48 rounded-md border p-2 shadow-md">
                                {table.columns.map((c) => (
                                    <label
                                        key={c.key}
                                        className="flex cursor-pointer items-center gap-2 px-1 py-1 text-sm"
                                    >
                                        <input
                                            type="checkbox"
                                            checked={!hidden.has(c.key)}
                                            onChange={() => {
                                                const next = new Set(hidden);
                                                if (next.has(c.key)) next.delete(c.key);
                                                else next.add(c.key);
                                                setHidden(next);
                                            }}
                                        />
                                        {c.header}
                                    </label>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <div className="overflow-x-auto">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="border-border text-muted-foreground border-b text-left text-xs">
                            {columns.map((c) => (
                                <th
                                    key={c.key}
                                    className={`py-2 pr-3 font-medium whitespace-nowrap ${c.align === "right" ? "text-right" : ""}`}
                                >
                                    <button
                                        type="button"
                                        onClick={() => sortBy(c.key)}
                                        className="inline-flex cursor-pointer items-center gap-1 hover:underline"
                                    >
                                        {c.header}
                                        {sortKey === c.key && (sortDir === "asc" ? "▲" : "▼")}
                                    </button>
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {visible.length === 0 && (
                            <tr>
                                <td
                                    colSpan={Math.max(1, columns.length)}
                                    className="text-muted-foreground py-8 text-center"
                                >
                                    No rows for this selection.
                                </td>
                            </tr>
                        )}
                        {visible.map((row, i) => (
                            <tr
                                key={String(row.id ?? i)}
                                onClick={onRowClick ? () => onRowClick(row) : undefined}
                                className={`border-border border-b last:border-0 ${onRowClick ? "hover:bg-muted/40 cursor-pointer" : ""}`}
                            >
                                {columns.map((c) => (
                                    <td
                                        key={c.key}
                                        className={`py-2 pr-3 whitespace-nowrap ${c.align === "right" ? "text-right tabular-nums" : ""}`}
                                    >
                                        {formatValue(row[c.key] ?? "", c.format)}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>

            <div className="text-muted-foreground mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="flex items-center gap-2">
                    Rows per page
                    <select
                        value={pageSize}
                        onChange={(e) => {
                            setPageSize(Number(e.target.value));
                            setPage(0);
                        }}
                        className="border-input bg-background h-7 rounded-md border px-1"
                    >
                        {PAGE_SIZES.map((size) => (
                            <option key={size} value={size}>
                                {size}
                            </option>
                        ))}
                    </select>
                </label>
                <div className="flex items-center gap-2">
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={current === 0}
                        onClick={() => setPage(current - 1)}
                    >
                        Previous
                    </Button>
                    <span>
                        Page {current + 1} of {pages}
                    </span>
                    <Button
                        variant="outline"
                        size="sm"
                        disabled={current >= pages - 1}
                        onClick={() => setPage(current + 1)}
                    >
                        Next
                    </Button>
                </div>
            </div>
        </Card>
    );
}
