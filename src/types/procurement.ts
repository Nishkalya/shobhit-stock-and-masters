export type IngestionSource = "EDI" | "CSV" | "OCR" | "Manual";

export type DynamicRouteType = "Route A" | "Route B" | "Route C";

export type VendorContract = {
  id: string;
  contractCode: string;
  supplierName: string;
  itemCode: string;
  itemName: string;
  unitRate: number;
  effectiveFrom: string;
  validUntil: string;
  status: "Active" | "Expired";
  createdAt: string;
};

export type BindingPurchaseListItem = {
  id: string;
  code: string;
  itemName: string;
  poForecastQty: number;
  bindingQty: number;
  unitRate: number;
  rateSource: "Contract Auto-Price" | "Ingested / Manual";
  contractCode?: string | undefined;
  lineOrigin: "PO Matched" | "PO Qty Overridden" | "Unrequested Appended";
};

export type BindingPurchaseList = {
  id: string;
  listNumber: string;
  poId: string;
  poNumber: string;
  supplierName: string;
  sourceFormat: IngestionSource;
  rawPayload: string;
  items: BindingPurchaseListItem[];
  status: "Binding" | "Received" | "Closed";
  createdAt: string;
};

export type DynamicRouteDetails = {
  // Route A: Unverified Storage (Own Godown/Warehouse)
  godownLocation?: string | undefined;
  qcStatus?: "Unverified Hold" | "Verified & Putaway" | undefined;
  // Route B: Direct Party-to-Party Drop Shipping
  destinationParty?: string | undefined;
  deliveryAddress?: string | undefined;
  lrNumber?: string | undefined;
  // Route C: Truck-to-Truck Cross-Docking
  inboundTruckNo?: string | undefined;
  outboundTruckNo?: string | undefined;
  crossDockBay?: string | undefined;
  notes?: string | undefined;
};

export type DynamicReceiptItem = {
  code: string;
  itemName: string;
  bindingQty: number;
  receivedQty: number;
  unitRate: number;
};

export type DynamicReceipt = {
  id: string;
  receiptNumber: string;
  purchaseListId: string;
  listNumber: string;
  supplierName: string;
  routeType: DynamicRouteType;
  routeDetails: DynamicRouteDetails;
  items: DynamicReceiptItem[];
  proofRef: string;
  date: string;
};

export type VendorInvoiceLine = {
  code: string;
  itemName: string;
  bindingRate: number;
  receiptQty: number;
  invoicedQty: number;
  invoicedRate: number;
  qtyVariance: number;
  rateVariance: number;
  lineStatus: "Matched" | "Qty Variance" | "Rate Variance" | "Qty & Rate Variance";
};

export type VendorInvoice = {
  id: string;
  invoiceNumber: string;
  purchaseListId: string;
  receiptId: string;
  supplierName: string;
  invoiceDate: string;
  items: VendorInvoiceLine[];
  totalExpected: number;
  totalInvoiced: number;
  varianceAmount: number;
  matchStatus: "Matched" | "Variance" | "Approved" | "Hold";
};
