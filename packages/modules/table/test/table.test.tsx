import assert from "node:assert/strict";
import { afterEach, describe, test } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { Table, type TableColumn, type TableSort } from "../components/table";

interface Row {
  id: string;
  name: string;
  detail?: string;
}

const rows: Row[] = [
  { id: "1", name: "Alpha", detail: "Alpha details" },
  { id: "2", name: "Beta" },
];

const labels = {
  loading: "Loading rows",
  emptyTitle: "No rows",
  errorTitle: "Could not load rows",
  retry: "Retry",
};

const columns: TableColumn<Row>[] = [
  { id: "name", header: "Name", cell: (row) => row.name, sortable: true, initialSortDirection: "desc" },
  { id: "id", header: "Identifier", cell: (row) => row.id },
];

const paginationLabels = {
  previous: "Previous",
  next: "Next",
  pageOf: (page: number, totalPages: number) => `Page ${page} of ${totalPages}`,
  recordCount: (total: number) => `${total} records`,
};

afterEach(cleanup);

describe("Table", () => {
  test("renders a fully-loaded array through column definitions", () => {
    render(<Table columns={columns} rows={rows} getRowKey={(row) => row.id} state="ready" labels={labels} />);

    assert.ok(screen.getByRole("columnheader", { name: "Name" }));
    assert.ok(screen.getByText("Alpha"));
    assert.ok(screen.getByText("Beta"));
    assert.equal(screen.queryByRole("button", { name: /Next/ }), null);
  });

  test("uses the shared state shell and retries errors", () => {
    const { rerender } = render(
      <Table columns={columns} rows={[]} getRowKey={(row) => row.id} state="loading" labels={labels} />,
    );
    assert.ok(screen.getByText("Loading rows"));

    let retries = 0;
    rerender(
      <Table
        columns={columns}
        rows={[]}
        getRowKey={(row) => row.id}
        state="error"
        labels={labels}
        errorMessage="Network unavailable"
        onRetry={() => retries++}
      />,
    );
    assert.ok(screen.getByText("Network unavailable"));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    assert.equal(retries, 1);

    rerender(<Table columns={columns} rows={[]} getRowKey={(row) => row.id} state="ready" labels={labels} />);
    assert.ok(screen.getByText("No rows"));
  });

  test("reports controlled sort changes without reordering rows", () => {
    let change: TableSort | undefined;
    const { rerender } = render(
      <Table
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        state="ready"
        labels={labels}
        sorting={{ sort: { columnId: "name", direction: "asc" }, onSortChange: (sort) => (change = sort) }}
      />,
    );

    const header = screen.getByRole("columnheader", { name: "Name" });
    assert.equal(header.getAttribute("aria-sort"), "ascending");
    fireEvent.click(screen.getByRole("button", { name: "Name" }));
    assert.deepEqual(change, { columnId: "name", direction: "desc" });
    assert.equal(screen.getAllByRole("cell")[0].textContent, "Alpha");

    rerender(
      <Table
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        state="ready"
        labels={labels}
        sorting={{ sort: { columnId: "id", direction: "asc" }, onSortChange: (sort) => (change = sort) }}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Name" }));
    assert.deepEqual(change, { columnId: "name", direction: "desc" });
  });

  test("reports zero-based controlled page changes", () => {
    let page = -1;
    render(
      <Table
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        state="ready"
        labels={labels}
        pagination={{
          page: 1,
          pageSize: 2,
          total: 6,
          onPageChange: (nextPage) => (page = nextPage),
          labels: paginationLabels,
        }}
      />,
    );

    assert.ok(screen.getByText("6 records"));
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    assert.equal(page, 2);
    fireEvent.click(screen.getByRole("button", { name: /Previous/ }));
    assert.equal(page, 0);
  });

  test("supports row interaction and controlled detail rows", () => {
    let selected = "";
    render(
      <Table
        columns={columns}
        rows={rows}
        getRowKey={(row) => row.id}
        state="ready"
        labels={labels}
        getRowProps={(row) => ({
          className: row.detail ? "cursor-pointer" : undefined,
          "aria-expanded": row.detail ? true : undefined,
          onClick: () => (selected = row.id),
        })}
        renderDetails={(row) => row.detail}
        detailsCellClassName="detail-cell"
      />,
    );

    fireEvent.click(screen.getByText("Alpha"));
    assert.equal(selected, "1");
    const detail = screen.getByText("Alpha details");
    assert.equal(detail.getAttribute("colspan"), "2");
    assert.ok(detail.className.includes("detail-cell"));
    assert.equal(screen.getAllByRole("row").length, 4);
  });
});
