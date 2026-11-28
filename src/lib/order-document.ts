import type { customerOrderDetail } from "./fulfillment";

type InvoiceOrder = ReturnType<typeof customerOrderDetail>;
type RGB = [number, number, number];
const forest: RGB = [0.07, 0.17, 0.12];
const green: RGB = [0.18, 0.35, 0.25];
const muted: RGB = [0.39, 0.43, 0.39];
const line: RGB = [0.87, 0.87, 0.83];
const ink: RGB = [0.12, 0.16, 0.13];
const paper: RGB = [0.98, 0.97, 0.95];
const clean = (value: unknown) => String(value ?? "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7e]/g, " ").replace(/[\r\n\t]+/g, " ").trim();
const pdfText = (value: string) => value.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
const color = (value: RGB) => value.map(part => part.toFixed(3)).join(" ");
const money = (value: number) => `LKR ${value.toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function invoicePage(order: InvoiceOrder, pageItems: InvoiceOrder["items"], pageIndex: number, pageCount: number, includeTotals: boolean) {
  const ops: string[] = [];
  const rect = (x: number, top: number, width: number, height: number, fill: RGB) => ops.push(`${color(fill)} rg ${x} ${842 - top - height} ${width} ${height} re f`);
  const text = (x: number, top: number, value: unknown, size = 10, fill = ink, bold = false) => ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${color(fill)} rg 1 0 0 1 ${x} ${842 - top} Tm (${pdfText(clean(value))}) Tj ET`);
  const rule = (x1: number, top: number, x2: number, stroke = line) => ops.push(`${color(stroke)} RG 0.7 w ${x1} ${842 - top} m ${x2} ${842 - top} l S`);
  const address = [order.address.addressLine1, order.address.addressLine2, order.address.city, order.address.district,
    order.address.province, order.address.postalCode, order.address.country].map(clean).filter(Boolean).join(", ");

  rect(0, 0, 595, 166, forest);
  text(42, 48, "FITORA.", 23, [1, 1, 1], true);
  text(42, 68, "CONTEMPORARY CLOTHING  /  SRI LANKA", 8, [0.84, 0.89, 0.83], true);
  text(42, 116, "INVOICE", 24, [1, 1, 1]);
  text(42, 138, pageIndex === 0 ? "Thank you for shopping with FITORA." : "Invoice continued", 9, [0.88, 0.91, 0.87]);
  text(390, 48, "INVOICE NUMBER", 8, [0.78, 0.85, 0.78], true);
  text(390, 66, order.orderNumber, 12, [1, 1, 1], true);
  text(390, 98, "ISSUED", 8, [0.78, 0.85, 0.78], true);
  text(390, 116, clean(order.createdAt).slice(0, 10), 10, [1, 1, 1]);
  text(390, 138, `PAGE ${pageIndex + 1} OF ${pageCount}`, 8, [0.88, 0.91, 0.87]);

  text(42, 202, "BILLED TO", 8, green, true);
  text(42, 225, order.customerName, 14, ink, true);
  text(42, 244, order.phone, 9, muted);
  text(42, 261, address, 9, muted);
  text(366, 202, "ORDER DETAILS", 8, green, true);
  text(366, 225, `Status: ${clean(order.orderStatus)}`, 9, ink);
  text(366, 244, `Payment: ${clean(order.paymentMethod)} / ${clean(order.paymentStatus)}`, 9, ink);
  text(366, 261, `Delivery: ${clean(order.shippingMethod)}`, 9, ink);
  if (order.shipment?.tracking) text(366, 278, `Tracking: ${clean(order.shipment.tracking)}`, 9, ink);

  rect(42, 292, 511, 32, forest);
  text(54, 313, "ITEM", 8, [1, 1, 1], true);
  text(371, 313, "QTY", 8, [1, 1, 1], true);
  text(420, 313, "UNIT PRICE", 8, [1, 1, 1], true);
  text(500, 313, "AMOUNT", 8, [1, 1, 1], true);
  let y = 349;
  for (const [index, item] of pageItems.entries()) {
    if (index % 2 === 1) rect(42, y - 18, 511, 24, paper);
    const description = `${clean(item.productName)}  /  ${clean(item.sku)}  /  ${clean(item.size)} - ${clean(item.color)}`;
    text(54, y, description.slice(0, 52), 8.5, ink, true);
    text(375, y, item.quantity, 9, ink);
    text(420, y, money(item.unitPrice), 8, ink);
    text(500, y, money(item.lineTotal), 8, ink);
    y += 24;
  }
  rule(42, y - 8, 553);

  if (includeTotals) {
    y += 20;
    const summary = [
      ["Subtotal", money(order.subtotal)],
      ["Discount", `-${money(order.discount)}`],
      ["Delivery", money(order.shipping)],
    ];
    for (const [label, value] of summary) {
      text(375, y, label, 9, muted);
      text(482, y, value, 9, ink, true);
      y += 21;
    }
    rect(360, y - 8, 193, 38, paper);
    text(372, y + 15, "TOTAL", 9, green, true);
    text(456, y + 15, money(order.total), 11, forest, true);
    text(42, 766, "Payment and order status reflect the latest information at the time this invoice was downloaded.", 8, muted);
    rule(42, 783, 553);
    text(42, 805, "FITORA  |  support@fitora.com  |  Thank you for your order.", 8, green, true);
  } else {
    text(42, 805, "FITORA  |  Invoice continued", 8, green, true);
  }
  return ops.join("\n");
}

function makePdf(pages: string[]) {
  const objects: string[] = [];
  const set = (id: number, value: string) => { objects[id] = value; };
  set(1, "<< /Type /Catalog /Pages 2 0 R >>");
  set(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  set(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  set(5, "<< /Producer (FITORA) >>");
  const pageIds = pages.map((_, index) => 6 + index * 2);
  set(2, `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);
  pages.forEach((content, index) => {
    const pageId = pageIds[index];
    const streamId = pageId + 1;
    set(streamId, `<< /Length ${Buffer.byteLength(content, "ascii")} >>\nstream\n${content}\nendstream`);
    set(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamId} 0 R >>`);
  });
  let output = "%PDF-1.4\n%FITORA\n";
  const offsets = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = Buffer.byteLength(output, "ascii");
    output += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(output, "ascii");
  output += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id++) output += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  output += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(output, "ascii");
}

export function orderDocument(order: InvoiceOrder, kind: "invoice" | "packing-slip") {
  const safeOrderNumber = clean(order.orderNumber).replace(/[^A-Za-z0-9-]/g, "");
  if (kind === "invoice") {
    const chunks: InvoiceOrder["items"][] = [];
    for (let index = 0; index < order.items.length; index += 12) chunks.push(order.items.slice(index, index + 12));
    if (!chunks.length) chunks.push([]);
    const pages = chunks.map((items, index) => invoicePage(order, items, index, chunks.length, index === chunks.length - 1));
    return new Response(makePdf(pages), { headers: {
      "Content-Type": "application/pdf", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
      "Content-Disposition": `attachment; filename="invoice-${safeOrderNumber}.pdf"`,
    } });
  }
  const content = ["FITORA - Packing slip", `Order ${safeOrderNumber}`, `Placed ${clean(order.createdAt)}`,
    `Recipient ${clean(order.customerName)}`, ...order.items.map(item => `${clean(item.productName)} | ${clean(item.sku)} | ${clean(item.size)} / ${clean(item.color)} | Quantity ${item.quantity}`)].join("\r\n");
  return new Response(content, { headers: {
    "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "private, no-store",
    "Content-Disposition": `attachment; filename="packing-slip-${safeOrderNumber}.txt"`,
  } });
}
