import type { ProcurementStatus } from "@/components/ProcurementWorkflow";

export type StatusTransitionResult = {
  allowed: boolean;
  error?: string;
};

export type ReceiptEligibilityResult = {
  allowed: boolean;
  error?: string;
};

export type SendBillEligibilityResult = {
  allowed: boolean;
  error?: string;
};

/**
 * Validates transactional state transitions for Purchase Requests (PI).
 * Enforces the strict workflow progression:
 * Purchase Request Created -> Approved -> Sent to Vendor -> Completed / Fully Received.
 * Prevents skipping steps (e.g. sending unapproved orders or receiving unapproved/unsent orders).
 */
export function validatePIStatusTransition(
  currentStatus: ProcurementStatus,
  nextStatus: ProcurementStatus,
): StatusTransitionResult {
  if (currentStatus === nextStatus) {
    return { allowed: true };
  }

  // From Purchase Request Created
  if (currentStatus === "Purchase Request Created") {
    if (nextStatus === "Approved") {
      return { allowed: true };
    }
    if (nextStatus === "Sent to Vendor") {
      return {
        allowed: false,
        error:
          "Workflow bypass blocked: Purchase Request must be Approved before sending to vendor.",
      };
    }
    if (nextStatus === "Completed / Fully Received") {
      return {
        allowed: false,
        error:
          "Workflow bypass blocked: Purchase Request must be approved and sent to vendor before receiving.",
      };
    }
  }

  // From Approved
  if (currentStatus === "Approved") {
    if (nextStatus === "Sent to Vendor") {
      return { allowed: true };
    }
    if (nextStatus === "Purchase Request Created") {
      // Reopen allowed (caller validates downstream lock)
      return { allowed: true };
    }
    if (nextStatus === "Completed / Fully Received") {
      return {
        allowed: false,
        error:
          "Workflow bypass blocked: Goods cannot be received against an order that has not been sent to the vendor.",
      };
    }
  }

  // From Sent to Vendor
  if (currentStatus === "Sent to Vendor") {
    if (nextStatus === "Completed / Fully Received") {
      return { allowed: true };
    }
    if (nextStatus === "Purchase Request Created") {
      // Reopen allowed (caller validates downstream lock)
      return { allowed: true };
    }
    if (nextStatus === "Approved") {
      return {
        allowed: false,
        error: "Cannot move an order already sent to vendor back to Approved without reopening.",
      };
    }
  }

  // From Completed / Fully Received
  if (currentStatus === "Completed / Fully Received") {
    if (nextStatus === "Sent to Vendor") {
      // Reopened by shortage adjustment / pending balance
      return { allowed: true };
    }
    return {
      allowed: false,
      error: `Cannot change status of a completed Purchase Request to ${nextStatus}.`,
    };
  }

  return {
    allowed: false,
    error: `Invalid status transition from ${currentStatus} to ${nextStatus}.`,
  };
}

/**
 * Validates whether the specified Purchase Request(s) can be received in a Goods Receipt (GRN).
 * Strictly requires that any linked PI has been sent to the vendor ("Sent to Vendor").
 */
export function validateGRNReceiptEligibility(
  poNumbers: string[],
  purchaseOrders: { poNumber: string; status: ProcurementStatus }[],
): ReceiptEligibilityResult {
  if (!poNumbers || poNumbers.length === 0) {
    // Unlinked direct extra materials entry is permitted
    return { allowed: true };
  }

  for (const rawPo of poNumbers) {
    const poNum = rawPo.trim();
    if (!poNum) continue;

    const matchedPO = purchaseOrders.find(
      (po) => po.poNumber.trim().toLowerCase() === poNum.toLowerCase(),
    );

    if (!matchedPO) {
      return {
        allowed: false,
        error: `Purchase Request ${poNum} was not found in the system.`,
      };
    }

    if (matchedPO.status === "Purchase Request Created") {
      return {
        allowed: false,
        error: `Purchase Request ${poNum} is still pending approval and cannot be received into goods receipt.`,
      };
    }

    if (matchedPO.status === "Approved") {
      return {
        allowed: false,
        error: `Purchase Request ${poNum} has not been sent to the vendor yet. Send to vendor first before receiving.`,
      };
    }

    if (matchedPO.status === "Completed / Fully Received") {
      return {
        allowed: false,
        error: `Purchase Request ${poNum} is already Completed / Fully Received.`,
      };
    }

    if (matchedPO.status !== "Sent to Vendor") {
      return {
        allowed: false,
        error: `Purchase Request ${poNum} is not in 'Sent to Vendor' status (current status: ${matchedPO.status}).`,
      };
    }
  }

  return { allowed: true };
}

/**
 * Validates whether a Goods Receipt (GRN) can be pushed to Vendor Bills & Payments.
 * Strictly gates billing on GRN approval and lock, positive received quantity, and prevents duplicate sends.
 */
export function validateSendBillEligibility(receipt: {
  grnNumber: string;
  approvalStatus?: string | undefined;
  vendorBill?: unknown;
  items: { receivedQty: number }[];
}): SendBillEligibilityResult {
  if (receipt.approvalStatus !== "Approved") {
    return {
      allowed: false,
      error: `Goods Receipt ${receipt.grnNumber} must be Approved and Locked before sending to Vendor Bills & Payments.`,
    };
  }

  const totalReceived = receipt.items.reduce(
    (sum, it) => sum + (Number.isFinite(it.receivedQty) ? Math.max(0, it.receivedQty) : 0),
    0,
  );

  if (totalReceived <= 0) {
    return {
      allowed: false,
      error: `Goods Receipt ${receipt.grnNumber} has 0 received units and cannot generate a vendor bill.`,
    };
  }

  if (receipt.vendorBill) {
    return {
      allowed: false,
      error: `Goods Receipt ${receipt.grnNumber} has already been sent to Vendor Bills & Payments.`,
    };
  }

  return { allowed: true };
}

/**
 * Verifies whether a vendor exists and is active in Master records.
 */
export function findActiveMasterVendor(
  supplierName: string,
  masters: { name: string; category: string; partyType?: string | undefined; status?: string }[],
) {
  const clean = supplierName.trim().toLowerCase();
  if (!clean) return null;
  return (
    masters.find(
      (m) =>
        m.category === "Party" &&
        m.name.trim().toLowerCase() === clean &&
        (m.partyType === "Vendor" || m.partyType === "Both") &&
        (m.status === undefined || m.status === "Active"),
    ) ?? null
  );
}

/**
 * Verifies whether an item exists and is active in Master records.
 */
export function findActiveMasterItem(
  codeOrName: string,
  masters: { code?: string; name: string; category: string; status?: string }[],
) {
  const clean = codeOrName.trim().toLowerCase();
  if (!clean) return null;
  return (
    masters.find(
      (m) =>
        m.category === "Items" &&
        ((m.code && m.code.trim().toLowerCase() === clean) ||
          m.name.trim().toLowerCase() === clean) &&
        (m.status === undefined || m.status === "Active"),
    ) ?? null
  );
}
