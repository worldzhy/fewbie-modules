import { describe, expect, it, vi } from "vitest";
import { Bell } from "lucide-react";

import { makeLabels } from "@testing/labels";
import { render, screen, userEvent, waitFor } from "@testing/render";
import { NotificationCenter } from "../features/notification-list/notification-list";
import type {
  NotificationCenterLabels,
  NotificationCenterPage,
  NotificationCenterPort,
} from "../features/notification-list/types";
import type {
  NotificationPresentationConfig,
  NotificationPresentationLabels,
  NotificationRecord,
} from "../components/notification-presentation/types";

function record(overrides: Partial<NotificationRecord> = {}): NotificationRecord {
  return {
    id: "n1",
    notificationKey: "task.failed",
    title: "Deploy failed",
    severity: "high",
    read: false,
    createdAt: "2026-12-20T09:00:00Z",
    ...overrides,
  };
}

function page(records: NotificationRecord[]): NotificationCenterPage {
  return { records, total: records.length, unreadCount: records.filter((entry) => !entry.read).length };
}

function setup(
  fetchPage: NotificationCenterPort["fetchPage"],
  presentation: Partial<NotificationPresentationConfig> = {},
  onError?: (error: unknown) => void,
) {
  const port: NotificationCenterPort = {
    fetchPage,
    markRead: vi.fn().mockResolvedValue(undefined),
    markAllRead: vi.fn().mockResolvedValue(0),
  };
  const { container } = render(
    <NotificationCenter
      labels={makeLabels<NotificationCenterLabels>({
        tabUnreadWithCount: (count) => `Unread (${count})`,
        totalNotifications: (count) => `${count} notifications`,
      })}
      presentation={{
        labels: makeLabels<NotificationPresentationLabels>({
          occurrencesCount: (count) => `${count} occurrences`,
        }),
        resolveMeta: (key) => ({ label: `meta:${key}`, category: "ops" }),
        categoryVisuals: { ops: { icon: Bell, className: "text-primary" } },
        fallbackVisual: { icon: Bell, className: "text-muted-foreground" },
        ...presentation,
      }}
      port={port}
      scopeOptions={[]}
      categoryFilters={[]}
      pollIntervalMs={0}
      onError={onError}
    />,
  );
  return { port, container, user: userEvent.setup() };
}

describe("notification-center page conformance", () => {
  it("renders a retryable error state instead of the empty state when the page request rejects", async () => {
    const fetchPage = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"))
      .mockResolvedValue(page([record()]));
    const onError = vi.fn();
    const { user } = setup(fetchPage, {}, onError);

    expect(await screen.findByText("label:loadFailed")).toBeInTheDocument();
    expect(screen.queryByText("label:emptyFiltered")).not.toBeInTheDocument();
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));

    await user.click(screen.getByRole("button", { name: "label:retry" }));
    expect(await screen.findAllByText("Deploy failed")).not.toHaveLength(0);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("formats row timestamps with the host locale and time zone", async () => {
    const { container } = setup(vi.fn().mockResolvedValue(page([record({ createdAt: "2026-01-05T00:00:00Z" })])), {
      locale: "en-US",
      timeZone: "Asia/Shanghai",
    });

    await screen.findAllByText("Deploy failed");
    const time = container.querySelector("time");
    expect(time?.getAttribute("title")).toContain("8:00:00");
  });

  it("collapses repeated records of the same key, title and source into one row", async () => {
    setup(
      vi
        .fn()
        .mockResolvedValue(
          page([
            record({ id: "n1", createdAt: "2026-12-20T09:00:00Z" }),
            record({ id: "n2", createdAt: "2026-12-20T08:00:00Z" }),
          ]),
        ),
    );

    expect(await screen.findByText("×2")).toBeInTheDocument();
    expect(await screen.findByText("2 occurrences")).toBeInTheDocument();
  });

  it("renders the recovered badge only for records the host reports as recovered", async () => {
    setup(
      vi
        .fn()
        .mockResolvedValue(
          page([record({ id: "n1", read: true }), record({ id: "n2", notificationKey: "task.slow" })]),
        ),
      { isRecovered: (notification) => notification.read },
    );

    expect(await screen.findAllByText("label:badgeRecovered")).not.toHaveLength(0);
    expect(screen.getAllByText("label:severityHigh")).not.toHaveLength(0);
  });

  it("renders the host secondary action and navigates to the host path", async () => {
    const onNavigate = vi.fn();
    const { user } = setup(vi.fn().mockResolvedValue(page([record()])), {
      resolveSecondaryAction: () => ({ label: "Alert console", path: "/alerts" }),
      onNavigate,
    });

    await user.click(await screen.findByRole("button", { name: "Alert console" }));
    expect(onNavigate).toHaveBeenCalledWith("/alerts");
  });

  it("renders a dash instead of throwing when a timestamp cannot be parsed", async () => {
    const { container } = setup(vi.fn().mockResolvedValue(page([record({ createdAt: "not-a-date" })])));

    await screen.findAllByText("Deploy failed");
    const time = container.querySelector("time");
    expect(time?.textContent).toBe("—");
    expect(time?.getAttribute("datetime")).toBeNull();
  });

  it("renders no secondary action when the host declares none", async () => {
    setup(vi.fn().mockResolvedValue(page([record()])));

    await screen.findAllByText("Deploy failed");
    expect(screen.queryByRole("button", { name: "Alert console" })).not.toBeInTheDocument();
  });
});
