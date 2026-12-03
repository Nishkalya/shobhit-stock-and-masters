import type { PurchaseOrderLike, ReceiptRecordLike } from "./receiving-balance";
import type { SaleOrder } from "./sale-orders";

export type PurchaseRequestLockState = {
  isEditable: boolean;
  badgeLabel: "Pending Approval" | "Approved / Locked";
  reason: string;
  hasDownstreamLinks: boolean;
  linkedGrnNumbers: string[];
  linkedSaleOrderNumbers: string[];
  canReopen: boolean;
};

export function getProcurementStatusLabel(status: string): string {
  if (status === "Purchase Request Created" || status === "Purchase Order Created") {
    return "Purchase Order Created";
  }
  return status;
}

export function canDownloadPurchaseOrderPdf(status: string): boolean {
  return (
    status === "Approved" || status === "Sent to Vendor" || status === "Completed / Fully Received"
  );
}

export function findDownstreamLinksForPR(
  poNumber: string,
  goodsReceipts: Array<
    ReceiptRecordLike & { grnNumber?: string | undefined; poNumbers?: string[] | undefined }
  >,
  saleOrders: SaleOrder[],
): {
  linkedGrnNumbers: string[];
  linkedSaleOrderNumbers: string[];
} {
  const normPi = poNumber.trim().toLowerCase();
  if (!normPi) {
    return { linkedGrnNumbers: [], linkedSaleOrderNumbers: [] };
  }

  const linkedGrnSet = new Set<string>();
  for (const grn of goodsReceipts) {
    const matchesPoNumbers = grn.poNumbers?.some((p) => p.trim().toLowerCase() === normPi) ?? false;
    const matchesItems = grn.items.some((it) => it.piNumber.trim().toLowerCase() === normPi);
    if (matchesPoNumbers || matchesItems) {
      linkedGrnSet.add(grn.grnNumber || grn.id);
    }
  }

  const linkedSoSet = new Set<string>();
  for (const so of saleOrders) {
    const matchesSourcePi =
      so.sourcePiNumbers?.some((p) => p.trim().toLowerCase() === normPi) ?? false;
    const matchesItemPi = so.items.some(
      (it) => (it.piNumber ?? "").trim().toLowerCase() === normPi,
    );
    if (matchesSourcePi || matchesItemPi) {
      linkedSoSet.add(so.soNumber || so.id);
    }
  }

  return {
    linkedGrnNumbers: Array.from(linkedGrnSet),
    linkedSaleOrderNumbers: Array.from(linkedSoSet),
  };
}

export function getPurchaseRequestLockState(
  order: Pick<PurchaseOrderLike, "poNumber" | "status">,
  goodsReceipts: Array<
    ReceiptRecordLike & { grnNumber?: string | undefined; poNumbers?: string[] | undefined }
  >,
  saleOrders: SaleOrder[],
): PurchaseRequestLockState {
  const { linkedGrnNumbers, linkedSaleOrderNumbers } = findDownstreamLinksForPR(
    order.poNumber,
    goodsReceipts,
    saleOrders,
  );
  const hasDownstreamLinks = linkedGrnNumbers.length > 0 || linkedSaleOrderNumbers.length > 0;
  const isPendingApproval = order.status === "Purchase Request Created";

  if (isPendingApproval && !hasDownstreamLinks) {
    return {
      isEditable: true,
      badgeLabel: "Pending Approval",
      reason: "Pending approval — line items and quantities can be edited.",
      hasDownstreamLinks: false,
      linkedGrnNumbers: [],
      linkedSaleOrderNumbers: [],
      canReopen: false,
    };
  }

  const reasons: string[] = [];
  if (!isPendingApproval) {
    reasons.push(`Status is ${getProcurementStatusLabel(order.status)}`);
  }
  if (linkedGrnNumbers.length > 0) {
    reasons.push(`Linked to GRN (${linkedGrnNumbers.join(", ")})`);
  }
  if (linkedSaleOrderNumbers.length > 0) {
    reasons.push(`Linked to SO (${linkedSaleOrderNumbers.join(", ")})`);
  }

  const canReopen =
    !isPendingApproval && order.status !== "Completed / Fully Received" && !hasDownstreamLinks;

  return {
    isEditable: false,
    badgeLabel: "Approved / Locked",
    reason: `${reasons.join(" · ")}. Locked for editing.`,
    hasDownstreamLinks,
    linkedGrnNumbers,
    linkedSaleOrderNumbers,
    canReopen,
  };
}

export function validatePurchaseRequestEditMutation(params: {
  order: Pick<PurchaseOrderLike, "poNumber" | "status">;
  goodsReceipts: Array<
    ReceiptRecordLike & { grnNumber?: string | undefined; poNumbers?: string[] | undefined }
  >;
  saleOrders: SaleOrder[];
}): { allowed: true } | { allowed: false; error: string } {
  const lockState = getPurchaseRequestLockState(
    params.order,
    params.goodsReceipts,
    params.saleOrders,
  );
  if (!lockState.isEditable) {
    return {
      allowed: false,
      error: `Cannot edit ${params.order.poNumber}: ${lockState.reason}`,
    };
  }
  return { allowed: true };
}

export function validatePurchaseRequestReopen(params: {
  order: Pick<PurchaseOrderLike, "poNumber" | "status">;
  goodsReceipts: Array<
    ReceiptRecordLike & { grnNumber?: string | undefined; poNumbers?: string[] | undefined }
  >;
  saleOrders: SaleOrder[];
  authorizedByRole: boolean;
}): { allowed: true } | { allowed: false; error: string } {
  if (!params.authorizedByRole) {
    return {
      allowed: false,
      error:
        "Only an authorized role (Procurement Manager / Admin) can reopen an approved Purchase Order.",
    };
  }

  const lockState = getPurchaseRequestLockState(
    params.order,
    params.goodsReceipts,
    params.saleOrders,
  );

  if (params.order.status === "Purchase Request Created") {
    return {
      allowed: false,
      error: `${params.order.poNumber} is already pending approval and editable.`,
    };
  }

  if (lockState.hasDownstreamLinks) {
    const links = [...lockState.linkedGrnNumbers, ...lockState.linkedSaleOrderNumbers].join(", ");
    return {
      allowed: false,
      error: `Cannot reopen ${params.order.poNumber} because it is linked to downstream transactions (${links}).`,
    };
  }

  if (params.order.status === "Completed / Fully Received") {
    return {
      allowed: false,
      error: `Cannot reopen ${params.order.poNumber} because it is marked Completed / Fully Received.`,
    };
  }

  return { allowed: true };
}
