import { jsPDF } from "jspdf";
import type { PrivateInvoice } from "./private-cash-inventory";

function formatMoneyPlain(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `Rs. ${safe.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatInvoiceDate(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return new Date(`${iso}T12:00:00`).toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }
  return iso;
}

async function loadImageDataUrl(url: string): Promise<string | null> {
  if (typeof window === "undefined" || !url) return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function downloadPrivateInvoicePdf(invoice: PrivateInvoice): Promise<void> {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  // Branded Header (NO GST)
  const logoDataUrl = await loadImageDataUrl(invoice.businessLogoUrl);
  let titleOffsetX = margin;
  if (logoDataUrl) {
    try {
      doc.addImage(logoDataUrl, "JPEG", margin, y - 3, 16, 16);
      titleOffsetX = margin + 20;
    } catch {
      titleOffsetX = margin;
    }
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(17, 24, 39);
  doc.text(invoice.businessName, titleOffsetX, y + 3);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Private Sales Memo (Non-GST)", titleOffsetX, y + 9);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(17, 24, 39);
  doc.text("INVOICE", pageWidth - margin, y + 2, { align: "right" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Invoice No: ${invoice.invoiceNumber}`, pageWidth - margin, y + 8, { align: "right" });
  doc.text(`Date: ${formatInvoiceDate(invoice.date)}`, pageWidth - margin, y + 13, {
    align: "right",
  });

  y += 20;
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);
  y += 7;

  // Customer & Payment Metadata Cards
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text("BILL TO CUSTOMER", margin, y);
  doc.text("PAYMENT SUMMARY", pageWidth / 2 + 6, y);
  y += 5;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(invoice.customerName, margin, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const phoneLine = invoice.customerPhone ? `Phone: ${invoice.customerPhone}` : "Phone: -";
  doc.text(phoneLine, margin, y + 5);

  const addressLines = doc.splitTextToSize(
    invoice.customerAddress ? `Address: ${invoice.customerAddress}` : "Address: -",
    contentWidth / 2 - 8,
  );
  doc.text(addressLines, margin, y + 10);

  const rightX = pageWidth / 2 + 6;
  doc.text(`Payment Mode: ${invoice.paymentMode}`, rightX, y);
  doc.text(`Status: ${invoice.status}`, rightX, y + 5);
  doc.text(`Received: ${formatMoneyPlain(invoice.receivedAmount)}`, rightX, y + 10);
  doc.setFont("helvetica", "bold");
  doc.text(`Balance Due: ${formatMoneyPlain(invoice.balanceDue)}`, rightX, y + 15);

  y += Math.max(22, addressLines.length * 5 + 14);

  // Table Header
  const colIdxW = 12;
  const colNameW = 86;
  const colQtyW = 24;
  const colRateW = 28;
  const colAmtW = contentWidth - (colIdxW + colNameW + colQtyW + colRateW);

  const drawTableHeader = () => {
    doc.setFillColor(241, 245, 249);
    doc.rect(margin, y, contentWidth, 8, "F");
    doc.setDrawColor(203, 213, 225);
    doc.rect(margin, y, contentWidth, 8, "S");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(30, 41, 59);
    doc.text("#", margin + 3, y + 5.3);
    doc.text("Item Name", margin + colIdxW + 2, y + 5.3);
    doc.text("Qty", margin + colIdxW + colNameW + colQtyW - 2, y + 5.3, { align: "right" });
    doc.text("Rate", margin + colIdxW + colNameW + colQtyW + colRateW - 2, y + 5.3, {
      align: "right",
    });
    doc.text("Amount", pageWidth - margin - 2, y + 5.3, { align: "right" });
    y += 8;
  };

  drawTableHeader();

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);

  invoice.items.forEach((line, index) => {
    const labelLines = doc.splitTextToSize(
      `${line.itemName} (${line.itemCode})`,
      colNameW - 4,
    ) as string[];
    const rowH = Math.max(8, labelLines.length * 4.5 + 3.5);

    if (y + rowH > pageHeight - 36) {
      doc.addPage();
      y = 18;
      drawTableHeader();
    }

    doc.setDrawColor(226, 232, 240);
    doc.rect(margin, y, contentWidth, rowH, "S");
    doc.setTextColor(15, 23, 42);
    doc.text(String(index + 1), margin + 3, y + 5.3);
    doc.text(labelLines, margin + colIdxW + 2, y + 5.3);
    doc.text(`${line.quantity} ${line.unit}`, margin + colIdxW + colNameW + colQtyW - 2, y + 5.3, {
      align: "right",
    });
    doc.text(
      formatMoneyPlain(line.rate),
      margin + colIdxW + colNameW + colQtyW + colRateW - 2,
      y + 5.3,
      { align: "right" },
    );
    doc.setFont("helvetica", "bold");
    doc.text(formatMoneyPlain(line.amount), pageWidth - margin - 2, y + 5.3, {
      align: "right",
    });
    doc.setFont("helvetica", "normal");
    y += rowH;
  });

  y += 6;
  const summaryBoxW = 78;
  const summaryBoxX = pageWidth - margin - summaryBoxW;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(summaryBoxX, y, summaryBoxW, 25, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(15, 23, 42);
  doc.text("Grand Total:", summaryBoxX + 4, y + 7);
  doc.text(formatMoneyPlain(invoice.grandTotal), pageWidth - margin - 4, y + 7, {
    align: "right",
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(71, 85, 105);
  doc.text("Paid / Received:", summaryBoxX + 4, y + 13.5);
  doc.text(formatMoneyPlain(invoice.receivedAmount), pageWidth - margin - 4, y + 13.5, {
    align: "right",
  });

  doc.setFont("helvetica", "bold");
  doc.setTextColor(
    invoice.balanceDue > 0 ? 185 : 21,
    invoice.balanceDue > 0 ? 28 : 128,
    invoice.balanceDue > 0 ? 28 : 61,
  );
  doc.text("Balance Due:", summaryBoxX + 4, y + 20);
  doc.text(formatMoneyPlain(invoice.balanceDue), pageWidth - margin - 4, y + 20, {
    align: "right",
  });

  if (invoice.notes) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const noteLines = doc.splitTextToSize(`Note: ${invoice.notes}`, contentWidth - summaryBoxW - 6);
    doc.text(noteLines, margin, y + 6);
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text("Thank you for your business! (Invoice generated without GST)", margin, pageHeight - 12);

  doc.save(`${invoice.invoiceNumber}.pdf`);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function printPrivateInvoice(invoice: PrivateInvoice): void {
  if (typeof document === "undefined") return;

  const existing = document.getElementById("private-invoice-print-frame");
  if (existing) existing.remove();

  const iframe = document.createElement("iframe");
  iframe.id = "private-invoice-print-frame";
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";

  const rowsHtml = invoice.items
    .map(
      (line, idx) => `
      <tr>
        <td style="padding:8px;border:1px solid #cbd5e1;">${idx + 1}</td>
        <td style="padding:8px;border:1px solid #cbd5e1;">
          <strong>${escapeHtml(line.itemName)}</strong>
          <div style="font-size:11px;color:#64748b;">Code: ${escapeHtml(line.itemCode)}</div>
        </td>
        <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;">${line.quantity} ${escapeHtml(line.unit)}</td>
        <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;">${formatMoneyPlain(line.rate)}</td>
        <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;font-weight:600;">${formatMoneyPlain(line.amount)}</td>
      </tr>`,
    )
    .join("");

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(invoice.invoiceNumber)}</title>
  <style>
    body { font-family: Arial, sans-serif; color: #0f172a; margin: 24px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #cbd5e1; padding-bottom: 14px; margin-bottom: 18px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand img { width: 56px; height: 56px; object-fit: cover; border-radius: 6px; border: 1px solid #e2e8f0; }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 18px; font-size: 13px; }
    .card { border: 1px solid #e2e8f0; border-radius: 6px; padding: 12px; background: #f8fafc; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 16px; }
    th { background: #f1f5f9; padding: 8px; border: 1px solid #cbd5e1; text-align: left; font-size: 12px; text-transform: uppercase; }
    .totals { margin-left: auto; width: 280px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; background: #f8fafc; font-size: 13px; }
    .totals-row { display: flex; justify-content: space-between; margin-bottom: 6px; }
    .totals-row.grand { font-size: 15px; font-weight: 700; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      ${invoice.businessLogoUrl ? `<img src="${escapeHtml(invoice.businessLogoUrl)}" alt="Logo" />` : ""}
      <div>
        <div style="font-size:20px;font-weight:700;">${escapeHtml(invoice.businessName)}</div>
        <div style="font-size:12px;color:#64748b;">Private Sales Invoice (Without GST)</div>
      </div>
    </div>
    <div style="text-align:right;">
      <div style="font-size:18px;font-weight:700;">INVOICE</div>
      <div style="font-size:13px;">No: <strong>${escapeHtml(invoice.invoiceNumber)}</strong></div>
      <div style="font-size:13px;">Date: ${escapeHtml(formatInvoiceDate(invoice.date))}</div>
    </div>
  </div>
  <div class="meta">
    <div class="card">
      <div style="font-size:11px;font-weight:700;color:#64748b;margin-bottom:4px;">CUSTOMER DETAILS</div>
      <div style="font-weight:700;font-size:14px;">${escapeHtml(invoice.customerName)}</div>
      <div>Phone: ${escapeHtml(invoice.customerPhone || "-")}</div>
      <div>Address: ${escapeHtml(invoice.customerAddress || "-")}</div>
    </div>
    <div class="card">
      <div style="font-size:11px;font-weight:700;color:#64748b;margin-bottom:4px;">PAYMENT DETAILS</div>
      <div>Mode: <strong>${escapeHtml(invoice.paymentMode)}</strong></div>
      <div>Status: <strong>${escapeHtml(invoice.status)}</strong></div>
      <div>Received: ${formatMoneyPlain(invoice.receivedAmount)}</div>
      <div>Balance Due: <strong>${formatMoneyPlain(invoice.balanceDue)}</strong></div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width:40px;">#</th>
        <th>Item Name</th>
        <th style="text-align:right;width:110px;">Quantity</th>
        <th style="text-align:right;width:110px;">Rate</th>
        <th style="text-align:right;width:120px;">Amount</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="totals">
    <div class="totals-row grand"><span>Grand Total</span><span>${formatMoneyPlain(invoice.grandTotal)}</span></div>
    <div class="totals-row"><span>Received</span><span>${formatMoneyPlain(invoice.receivedAmount)}</span></div>
    <div class="totals-row" style="margin-bottom:0;font-weight:700;"><span>Balance Due</span><span>${formatMoneyPlain(invoice.balanceDue)}</span></div>
  </div>
</body>
</html>`;

  document.body.appendChild(iframe);
  const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
  if (frameDoc) {
    frameDoc.open();
    frameDoc.write(html);
    frameDoc.close();
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        window.print();
      }
    }, 200);
  }
}
