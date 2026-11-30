import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { NotificationBell } from "@/components/layout/NotificationBell";
import { summariseNotifications } from "@/lib/notifications/types";

/**
 * Notification bell.
 *
 * The bell is the only client state on a dashboard that is not a form, so what is
 * worth pinning is the disclosure behaviour and the count: the badge must be
 * absent at zero, must count records rather than items, and the panel must list
 * what the account actually has to do — a bell that opens an empty panel is worse
 * than no bell.
 */

const orders = summariseNotifications([
  {
    id: "orders_pending",
    kind: "orders_pending",
    count: 3,
    href: "/admin/orders?status=pending_payment",
    tone: "warning",
  },
]);

describe("NotificationBell", () => {
  it("shows the record count and no badge when there is nothing to do", () => {
    const { unmount } = render(
      <NotificationBell
        locale="en"
        items={orders.items}
        total={orders.total}
      />,
    );
    expect(screen.getByRole("button").textContent).toBe("3");
    unmount();

    render(<NotificationBell locale="en" items={[]} total={0} />);
    expect(screen.getByRole("button").textContent).toBe("");
    expect(screen.getByRole("button", { name: "Notifications" })).toBeTruthy();
  });

  it("shows the number itself for a single notification", () => {
    // "One notification" has to read as 1 on the icon, not as a bare dot: the
    // badge is the only part of the control that says how much work is waiting.
    const one = summariseNotifications([
      {
        id: "inquiries_new",
        kind: "inquiries_new",
        count: 1,
        href: "/admin/crm",
        tone: "warning",
      },
    ]);
    render(
      <NotificationBell locale="en" items={one.items} total={one.total} />,
    );

    expect(screen.getByRole("button").textContent).toBe("1");
    expect(
      screen.getByRole("button", { name: "Notifications, 1 waiting" }),
    ).toBeTruthy();
  });

  it("turns amber only when there is something to read", () => {
    const { unmount } = render(
      <NotificationBell
        locale="en"
        items={orders.items}
        total={orders.total}
      />,
    );
    expect(screen.getByRole("button").className).toContain("amber");
    unmount();

    render(<NotificationBell locale="en" items={[]} total={0} />);
    expect(screen.getByRole("button").className).not.toContain("amber");
  });

  it("opens a panel listing the queue with its link", () => {
    render(
      <NotificationBell
        locale="en"
        items={orders.items}
        total={orders.total}
      />,
    );

    const trigger = screen.getByRole("button");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(trigger);

    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const link = screen.getByRole("link", {
      name: /Orders awaiting confirmation/,
    });
    expect(link.getAttribute("href")).toBe(
      "/admin/orders?status=pending_payment",
    );
    expect(link.textContent).toContain("3 placed and not yet confirmed");
  });

  it("says so plainly when there is nothing waiting", () => {
    render(<NotificationBell locale="en" items={[]} total={0} />);
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText("You are all caught up.")).toBeTruthy();
  });

  it("closes on Escape", () => {
    render(
      <NotificationBell
        locale="en"
        items={orders.items}
        total={orders.total}
      />,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText("Orders awaiting confirmation")).toBeTruthy();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Orders awaiting confirmation")).toBeNull();
  });

  it("renders the French copy for a French account", () => {
    render(
      <NotificationBell
        locale="fr"
        items={orders.items}
        total={orders.total}
      />,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(screen.getByText("Commandes à confirmer")).toBeTruthy();
  });
});
