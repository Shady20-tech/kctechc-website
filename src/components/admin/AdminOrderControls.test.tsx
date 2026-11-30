import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { AdminOrderControls } from "@/components/admin/AdminOrderControls";

/**
 * Admin order controls.
 *
 * The defect these assertions exist for: an order awaiting payment whose stored
 * method was absent or retired (`card`, or a row placed before the payment
 * provider was removed) rendered a status select containing only "Cancelled" and
 * no way to acknowledge money that had arrived. The order could not be advanced at
 * all. The form is now offered for *every* order awaiting payment, and the
 * operator states the method that actually arrived.
 *
 * The Server Actions are stubbed: this suite is about which controls render, and a
 * `"use server"` module pulls in the service-role client.
 */
vi.mock("@/lib/orders/admin-actions", () => ({
  changeOrderStatus: async () => ({ status: "idle" }),
  recordManualPayment: async () => ({ status: "idle" }),
}));

function renderControls({
  currentStatus = "pending_payment",
  paymentMethod = "bank_transfer",
}: {
  currentStatus?: "pending_payment" | "paid";
  paymentMethod?: "bank_transfer" | "cash_on_confirmation" | "card" | null;
} = {}) {
  return render(
    <AdminOrderControls
      locale="en"
      orderId="order-1"
      currentStatus={currentStatus}
      paymentMethod={paymentMethod}
      allowedStatuses={currentStatus === "pending_payment" ? ["cancelled"] : []}
    />,
  );
}

describe("AdminOrderControls", () => {
  it("offers the payment form even when the stored method is missing", () => {
    renderControls({ paymentMethod: null });

    expect(screen.getByText("Record a received payment")).toBeTruthy();
    const method = screen.getByLabelText(
      "Method received",
    ) as HTMLSelectElement;
    // No preselection, so the operator has to say what arrived rather than
    // recording a default nobody chose.
    expect(method.value).toBe("");
    expect(
      within(method).getByRole("option", {
        name: "Select the method received",
      }),
    ).toBeTruthy();
  });

  it("offers the payment form for a retired card method", () => {
    renderControls({ paymentMethod: "card" });
    expect(screen.getByText("Record a received payment")).toBeTruthy();
    expect(
      (screen.getByLabelText("Method received") as HTMLSelectElement).value,
    ).toBe("");
  });

  it("preselects the method the customer chose", () => {
    renderControls({ paymentMethod: "cash_on_confirmation" });
    expect(
      (screen.getByLabelText("Method received") as HTMLSelectElement).value,
    ).toBe("cash_on_confirmation");
  });

  it("explains that cancelling is the only other move", () => {
    renderControls();
    expect(
      screen.getByText(/This order is awaiting payment\./, { selector: "p" }),
    ).toBeTruthy();
  });

  it("hides the payment form once the order is no longer awaiting payment", () => {
    renderControls({ currentStatus: "paid" });
    expect(screen.queryByText("Record a received payment")).toBeNull();
  });
});
