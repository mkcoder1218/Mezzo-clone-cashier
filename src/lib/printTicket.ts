type SlipSelection = {
  Outcome?: {
    name?: string;
    Market?: {
      name?: string;
      Fixture?: {
        startsAt?: string;
        League?: { name?: string };
        homeTeam?: { name?: string };
        awayTeam?: { name?: string };
      };
    };
  };
  oddsAtPlacement?: string | number;
  snapshot?: any;
};

type SlipForPrint = {
  id: string;
  shortCode?: string | null;
  printCopy?: boolean;
  status?: string | null;
  result?: string | null;
  totalOdds?: string | number | null;
  stake?: string | number | null;
  potentialPayout?: string | number | null;
  payout?: string | number | null;
  paidAt?: string | null;
  cashbackAmount?: string | number | null;
  bonus?: string | number | null;
  tax?: string | number | null;
  placedAt?: string | null;
  createdAt?: string | null;
  cashierName?: string | null;
  username?: string | null;
  BetSelections?: SlipSelection[];
};

import JsBarcode from "jsbarcode";

function escapeHtml(v: string) {
  return v.replace(/[&<>"']/g, (c) => {
    switch (c) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case "\"": return "&quot;";
      case "'": return "&#039;";
      default: return c;
    }
  });
}

function formatDateTime(v?: string | null) {
  if (!v) return "";
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function isMobilePrintHost() {
  const ua = navigator.userAgent || "";
  const coarsePointer = window.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (coarsePointer && window.innerWidth <= 900);
}

function isAndroidBrowser() {
  const ua = navigator.userAgent || "";
  return /Android/i.test(ua);
}

function isAndroidWebView() {
  const ua = navigator.userAgent || "";
  return /Android/i.test(ua) && (/\bwv\b/i.test(ua) || /Version\/4\.0/i.test(ua));
}

function getPublicApiBaseUrl() {
  const env = (import.meta as any)?.env || {};
  const configured = String(env.VITE_PUBLIC_API_URL || env.VITE_API_URL || "").trim();
  const localFallback = `${window.location.origin.replace(/\/+$/, "")}/api`;
  const productionFallback = "https://api.king5.bet/api";
  const fallback = window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
    ? localFallback
    : productionFallback;
  return (configured || fallback).replace(/\/+$/, "");
}

function getBluetoothPrintReceiptUrl(slipId: string) {
  return `${getPublicApiBaseUrl()}/print/receipt/${encodeURIComponent(slipId)}`;
}

function getThermerReceiptPageUrl(slipId: string) {
  return `${getBluetoothPrintReceiptUrl(slipId)}/page`;
}

function getKing5PrinterReturnUrl() {
  return "https://cashbox.king5.bet";
}

function getKing5PrinterSchemeUrl(slipId: string) {
  const params = new URLSearchParams({
    ticketId: slipId,
    returnUrl: getKing5PrinterReturnUrl(),
  });
  return `king5printer://print?${params.toString()}`;
}

function getKing5PrinterIntentUrl(slipId: string) {
  const returnUrl = getKing5PrinterReturnUrl();
  const fallbackUrl = encodeURIComponent(returnUrl);
  const params = new URLSearchParams({
    ticketId: slipId,
    returnUrl,
  });
  return `intent://print?${params.toString()}#Intent;scheme=king5printer;package=bet.king5.printer;S.browser_fallback_url=${fallbackUrl};end`;
}

function getBluetoothPrintSchemeUrl(slipId: string) {
  return `my.bluetoothprint.scheme://${getBluetoothPrintReceiptUrl(slipId)}`;
}

function fitReceiptLine(left: string, right: string, width = 32) {
  const l = String(left || "");
  const r = String(right || "");
  const gap = Math.max(1, width - l.length - r.length);
  return `${l}${" ".repeat(gap)}${r}`.slice(0, width);
}

function ticketStatus(slip: SlipForPrint) {
  if (slip.paidAt) return "Paid";
  const result = String(slip.result || "").toLowerCase();
  if (result === "won") return "Won";
  if (result === "lost") return "Lost";
  if (result === "void") return "Void";
  const status = String(slip.status || "").toLowerCase();
  if (status === "cashed_out") return "Paid";
  if (status === "cancelled") return "Cancelled";
  return "Pending";
}

function betType(count: number) {
  return count <= 1 ? "Single" : "Multiple";
}

function cleanBluetoothText(v: string) {
  return String(v || " ").replace(/[<>;]/g, " ").trim() || " ";
}

function toBluetoothPrintText(lines: string[], barcodeValue: string) {
  const parts = lines.map((line, index) => {
    const bold = index < 2 ? 1 : 0;
    const align = index < 2 ? 1 : 0;
    const format = index === 0 ? 3 : index === 1 ? 1 : 0;
    return `<${bold}${align}${format}>${cleanBluetoothText(line)}\n`;
  });
  parts.push(`<BARCODE>1#160#60#${cleanBluetoothText(barcodeValue)}`);
  return parts.join("");
}

export function printKingsBetSlip(slip: SlipForPrint) {
  const mobilePrintHost = isMobilePrintHost();
  const androidBrowser = isAndroidBrowser();
  const androidWebView = isAndroidWebView();
  const selections = slip.BetSelections || [];
  const getSelectionOdds = (s: SlipSelection) => {
    const raw = Number(s.oddsAtPlacement || s?.snapshot?.outcome?.displayOdds || s?.snapshot?.outcome?.odds || 1);
    return Number.isFinite(raw) && raw > 0 ? Number(raw.toFixed(2)) : 1;
  };
  const calculatedTotalOdds = selections.reduce((p, s) => p * getSelectionOdds(s), 1);
  const totalOdds = Number(slip.totalOdds || calculatedTotalOdds);
  const stake = Number(slip.stake || 0) || 0;
  const possibleWinning = slip.potentialPayout != null ? Number(slip.potentialPayout) : stake * totalOdds;
  const bonus = Number(slip.bonus ?? slip.cashbackAmount ?? 0) || 0;
  const tax = Number(slip.tax ?? 0) || 0;
  const finalWinning = slip.payout != null ? Number(slip.payout) : Math.max(0, possibleWinning + bonus - tax);
  const ticketCode = String(slip.shortCode || slip.id.slice(0, 12)).toUpperCase();
  const copyLabel = slip.printCopy ? " // COPY" : "";
  const slipRef = String(slip.id || "").slice(0, 12).toUpperCase();
  const issuedAt = slip.placedAt || slip.createdAt || new Date().toISOString();
  const printedAt = new Date().toISOString();
  const statusLabel = ticketStatus(slip);
  const operatorName = String(slip.cashierName || slip.username || "Cashier");
  const logoUrl = `${window.location.origin}/brand/king5bet-logo-black.png`;
  const ticketUrl = `https://king5.bet/#/ticket/${encodeURIComponent(slip.id)}`;
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=110x110&margin=0&data=${encodeURIComponent(ticketUrl)}`;
  const bluetoothPrintUrl = slip.id ? getBluetoothPrintReceiptUrl(slip.id) : "";
  const bluetoothPrintSchemeUrl = slip.id ? getBluetoothPrintSchemeUrl(slip.id) : "";
  const king5PrinterSchemeUrl = slip.id ? getKing5PrinterSchemeUrl(slip.id) : "";
  const king5PrinterIntentUrl = slip.id ? getKing5PrinterIntentUrl(slip.id) : "";
  const thermerReceiptPageUrl = slip.id ? getThermerReceiptPageUrl(slip.id) : "";

  let barcodeSvg = "";
  try {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    JsBarcode(svg, ticketCode, {
      format: "CODE128",
      displayValue: false,
      margin: 0,
      height: 38,
      width: 1.6,
    });
    barcodeSvg = new XMLSerializer().serializeToString(svg);
  } catch {
    barcodeSvg = "";
  }

  const receiptLines: string[] = [
    "KING5BET",
    `${statusLabel.toUpperCase()} ${ticketCode}${slip.printCopy ? " COPY" : ""}`,
    fitReceiptLine("DATE", formatDateTime(issuedAt)),
    fitReceiptLine("PRINT", formatDateTime(printedAt)),
    fitReceiptLine("TICKET", ticketCode),
    fitReceiptLine("BET", betType(selections.length)),
    fitReceiptLine("USER", operatorName),
    "--------------------------------",
  ];

  const rowsHtml = selections.map((s, index) => {
    const fixture = s?.Outcome?.Market?.Fixture || s?.snapshot?.fixture || {};
    const leagueName = fixture?.League?.name || fixture?.leagueName || "";
    const home = fixture?.homeTeam?.name || fixture?.homeTeamName || "";
    const away = fixture?.awayTeam?.name || fixture?.awayTeamName || "";
    const startsAt = fixture?.startsAt || "";

    const marketName = s?.Outcome?.Market?.name || s?.snapshot?.market?.name || "";
    const outcomeName = s?.Outcome?.name || s?.snapshot?.outcome?.name || "";
    const odds = getSelectionOdds(s).toFixed(2);

    receiptLines.push(
      `${index + 1}. ${String(leagueName || "Sport")}`.slice(0, 32),
      formatDateTime(startsAt).slice(0, 32),
      `${home} v ${away}`.slice(0, 32),
      String(marketName || "Market").slice(0, 32),
      fitReceiptLine(outcomeName || "Selection", odds),
      "--------------------------------",
    );

    return `
      <div class="sel">
        <div class="line top"><span class="num">${index + 1}</span><span>${escapeHtml(String(leagueName || "Sport"))}</span></div>
        <div class="line muted">${escapeHtml(formatDateTime(startsAt))}</div>
        <div class="line teams">${escapeHtml(`${home} v ${away}`)}</div>
        <div class="line code">${escapeHtml(marketName || "Market")}</div>
        <div class="line pick"><span>${escapeHtml(outcomeName)}</span><span class="odds">${escapeHtml(odds)}</span></div>
      </div>
    `;
  }).join("\n");

  receiptLines.push(
    fitReceiptLine("Events", String(selections.length)),
    fitReceiptLine("Odds Total", totalOdds.toFixed(2)),
    fitReceiptLine("Bet Amount", `${stake.toFixed(2)} ETB`),
    fitReceiptLine("Bonus", `${bonus.toFixed(2)} ETB`),
    fitReceiptLine("Possible Win", `${possibleWinning.toFixed(2)} ETB`),
    fitReceiptLine("Tax", `${tax.toFixed(2)} ETB`),
    fitReceiptLine("Final Win", `${finalWinning.toFixed(2)} ETB`),
    "Verify before payout",
    "\n\n\n",
  );
  const bluetoothPrintText = toBluetoothPrintText(receiptLines, ticketCode);

  const html = `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>KingsBet Ticket</title>
    <style>
      ${mobilePrintHost ? `
      @page { size: 80mm 297mm; margin: 2mm; }
      html, body { width: 80mm; min-height: 100%; margin: 0; padding: 0; background: #fff; }
      body { font-family: Arial, Helvetica, sans-serif; color: #111; display: block; }
      .ticket { width: 76mm; max-width: calc(100vw - 16px); margin: 0 auto; padding: 1mm; box-sizing: border-box; }
      ` : `
      @page { margin: 4mm; }
      body { margin: 0; font-family: Arial, Helvetica, sans-serif; color: #111; display: flex; justify-content: center; background: #fff; }
      .ticket { width: 72mm; padding: 2mm 1mm; }
      `}
      .scan-head { display: grid; grid-template-columns: 24mm 1fr 17mm; align-items: center; gap: 1mm; border: 1px solid #222; padding: 1mm; margin-bottom: 1mm; }
      .scan-head .logo { width: 23mm; max-height: 8mm; object-fit: contain; justify-self: start; }
      .scan-head .scan-text { text-align: center; font-size: 7.5px; font-weight: 900; line-height: 1.05; text-transform: uppercase; }
      .scan-head img.qr { width: 16.5mm; height: 16.5mm; object-fit: contain; justify-self: end; }
      .status { text-align:center; font-size: 10px; font-weight: 900; border-bottom: 1px solid #222; padding-bottom: 0.7mm; margin-bottom: 0.7mm; }
      .barcode { display: flex; justify-content: center; margin: 1mm 0 0.5mm; page-break-inside: avoid; break-inside: avoid; }
      .barcode svg { width: 69mm; height: 12mm; }
      .meta { font-size: 9px; font-weight: 800; line-height: 1.18; border-bottom: 1px solid #222; padding-bottom: 0.7mm; }
      .meta .row, .totals .row { display: flex; justify-content: space-between; gap: 2mm; }
      .meta .label { min-width: 17mm; font-weight: 900; }
      .meta .row span:last-child, .totals .row span:last-child { text-align: right; overflow-wrap: anywhere; }
      .notice { display:flex; align-items:center; justify-content:center; gap:2mm; border-bottom: 1px solid #222; padding: 0.8mm 0; font-size: 8px; font-weight: 900; }
      .age { border: 1px solid #222; border-radius: 50%; width: 8mm; height: 8mm; display:flex; align-items:center; justify-content:center; font-size: 10px; }
      .sel { padding: 0.8mm 0; border-bottom: 1px solid #222; page-break-inside: avoid; break-inside: avoid; }
      .line { font-size: 9px; font-weight: 700; line-height: 1.12; overflow-wrap: anywhere; word-break: normal; }
      .top { display: grid; grid-template-columns: 5mm 1fr; font-weight: 900; }
      .num { font-weight: 900; }
      .muted { font-size: 8.5px; }
      .teams { font-weight: 900; }
      .code { margin-top: 0.2mm; }
      .pick { display: flex; justify-content: space-between; align-items: flex-end; gap: 2mm; margin-top: 0.2mm; font-weight: 900; }
      .odds { min-width: 12mm; text-align: right; font-weight: 900; }
      .totals { margin-top: 1mm; border: 1px solid #222; padding: 0.8mm 1mm; font-size: 10px; font-weight: 900; line-height: 1.22; page-break-inside: avoid; break-inside: avoid; }
      .totals .row.final { border-top: 1px solid #222; margin-top: 0.5mm; padding-top: 0.5mm; font-size: 11px; }
      .foot { margin-top: 0.8mm; font-size: 8px; color: #111; font-weight: 900; text-align: center; line-height: 1.15; page-break-inside: avoid; break-inside: avoid; }
      @media print {
        ${mobilePrintHost ? `
        html, body { width: 80mm; margin: 0; padding: 0; background: #fff; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
        body { display: block; }
        .ticket { display: block !important; width: 76mm; max-width: 76mm; margin: 0 auto; padding: 1mm; }
        ` : `
        body { display: block; background: #fff; }
        .ticket { display: block !important; margin: 0 auto; }
        `}
        body > *:not(.ticket) { display: none !important; }
        button { display: none !important; }
      }
    </style>
  </head>
  <body>
    <div class="ticket">
      <div class="scan-head">
        <img class="logo" src="${escapeHtml(logoUrl)}" alt="KING5bet" />
        <div class="scan-text">SCAN &amp; CHECK TICKET<br />${escapeHtml(statusLabel)}</div>
        <img class="qr" src="${escapeHtml(qrUrl)}" alt="Ticket QR" />
      </div>
      <div class="status">SPORT // ${escapeHtml(ticketCode)}${copyLabel} - ${escapeHtml(statusLabel)}</div>
      <div class="meta">
        <div class="row"><span class="label">DATE</span><span>${escapeHtml(formatDateTime(issuedAt))}</span></div>
        <div class="row"><span class="label">PRINT</span><span>${escapeHtml(formatDateTime(printedAt))}</span></div>
        <div class="row"><span class="label">TICKET</span><span>${escapeHtml(ticketCode)}</span></div>
        <div class="row"><span class="label">BET</span><span>${escapeHtml(betType(selections.length))}</span></div>
        <div class="row"><span class="label">USERNAME</span><span>${escapeHtml(operatorName)}</span></div>
      </div>
      <div class="notice"><span class="age">21+</span><span>Responsible betting. Verify ticket before payout.</span></div>
      ${rowsHtml}
      <div class="totals">
        <div class="row"><span>Events</span><span>${escapeHtml(String(selections.length))}</span></div>
        <div class="row"><span>Odds Total</span><span>${escapeHtml(totalOdds.toFixed(2))}</span></div>
        <div class="row"><span>Bet Amount</span><span>${escapeHtml(stake.toFixed(2))} ETB</span></div>
        <div class="row"><span>Bonus</span><span>${escapeHtml(bonus.toFixed(2))} ETB</span></div>
        <div class="row"><span>Possible Win</span><span>${escapeHtml(possibleWinning.toFixed(2))} ETB</span></div>
        <div class="row"><span>Tax</span><span>${escapeHtml(tax.toFixed(2))} ETB</span></div>
        <div class="row final"><span>Final Win</span><span>${escapeHtml(finalWinning.toFixed(2))} ETB</span></div>
      </div>
      ${barcodeSvg ? `<div class="barcode">${barcodeSvg}</div>` : ""}
      <div class="foot">Verification: ${escapeHtml(ticketCode)}<br />Scan/check ticket before payout. 21+ only.</div>
    </div>
    <script>
      const receiptLines = ${JSON.stringify(receiptLines)};
      const bluetoothPrintText = ${JSON.stringify(bluetoothPrintText)};
      const bluetoothPrintUrl = ${JSON.stringify(bluetoothPrintUrl)};
      const androidBrowser = ${JSON.stringify(androidBrowser)};
      async function printMiniTicket() {
        if (!("usb" in navigator)) {
          return false;
        }

        const usb = navigator.usb;
        let device = null;
        const knownDevices = await usb.getDevices();
        device = knownDevices[0] || null;
        if (!device) {
          try {
            device = await usb.requestDevice({ filters: [] });
          } catch {
            return false;
          }
        }
        if (!device) {
          return false;
        }

        await device.open();
        if (device.configuration === null) await device.selectConfiguration(1);
        const iface = device.configuration.interfaces.find((item) =>
          item.alternates.some((alt) => alt.endpoints.some((ep) => ep.direction === "out"))
        );
        if (!iface) throw new Error("No printer output channel found.");
        const alternate = iface.alternates[0];
        if (!iface.claimed) await device.claimInterface(iface.interfaceNumber);
        if (alternate.alternateSetting) await device.selectAlternateInterface(iface.interfaceNumber, alternate.alternateSetting);
        const endpoint = alternate.endpoints.find((ep) => ep.direction === "out");
        if (!endpoint) throw new Error("No printer output endpoint found.");

        const text = "\\x1b@\\x1ba\\x01" + receiptLines.slice(0, 2).join("\\n") + "\\n\\x1ba\\x00" + receiptLines.slice(2).join("\\n") + "\\n\\x1dV\\x00";
        const bytes = new TextEncoder().encode(text);
        for (let offset = 0; offset < bytes.length; offset += 512) {
          await device.transferOut(endpoint.endpointNumber, bytes.slice(offset, offset + 512));
        }
        return true;
      }

      function printPreviewFallback() {
        window.print();
      }

      function attachPrintButton() {
        const button = document.getElementById("printTicketButton");
        if (!button) return;
        if (androidBrowser && bluetoothPrintUrl) return;
        button.addEventListener("click", () => {
          window.print();
        });
      }

      function waitForImages() {
        return Promise.all(
          Array.from(document.images).map((img) => {
            if (img.complete) return Promise.resolve();
            return new Promise((resolve) => {
              img.onload = resolve;
              img.onerror = resolve;
            });
          })
        );
      }

      window.onload = () => {
        window.focus();
        const isMobilePrintHost = ${JSON.stringify(mobilePrintHost)};
        if (isMobilePrintHost) {
          attachPrintButton();
        } else {
          waitForImages().finally(() => {
            setTimeout(() => {
              window.print();
              window.onafterprint = () => window.close();
            }, 250);
          });
        }
      };
    </script>
  </body>
</html>`;

  if (mobilePrintHost && androidBrowser && king5PrinterIntentUrl) {
    window.location.assign(androidWebView ? king5PrinterSchemeUrl : king5PrinterIntentUrl);
    return;
  }

  if (mobilePrintHost && androidBrowser && bluetoothPrintSchemeUrl) {
    const existing = document.getElementById("thermal-ticket-preview");
    existing?.remove();

    const previewDoc = new DOMParser().parseFromString(html, "text/html");
    const overlay = document.createElement("div");
    overlay.id = "thermal-ticket-preview";
    overlay.style.position = "fixed";
    overlay.style.inset = "0";
    overlay.style.zIndex = "99999";
    overlay.style.overflow = "auto";
    overlay.style.background = "#fff";
    overlay.style.color = "#111";
    overlay.style.display = "flex";
    overlay.style.flexDirection = "column";
    overlay.style.alignItems = "center";

    const style = previewDoc.querySelector("style");
    if (style) overlay.appendChild(style.cloneNode(true));
    Array.from(previewDoc.body.children).forEach((child) => {
      if (child.tagName.toLowerCase() !== "script") overlay.appendChild(child.cloneNode(true));
    });

    const actions = document.createElement("div");
    actions.style.position = "sticky";
    actions.style.bottom = "0";
    actions.style.width = "100%";
    actions.style.display = "flex";
    actions.style.justifyContent = "center";
    actions.style.gap = "8px";
    actions.style.padding = "12px";
    actions.style.background = "#fff";
    actions.style.borderTop = "1px solid #ddd";

    const printLink = document.createElement("a");
    printLink.href = "#";
    printLink.textContent = "Print with KING5 Printer";
    printLink.style.display = "inline-flex";
    printLink.style.alignItems = "center";
    printLink.style.justifyContent = "center";
    printLink.style.minWidth = "180px";
    printLink.style.padding = "13px 18px";
    printLink.style.background = "#111";
    printLink.style.color = "#fff";
    printLink.style.fontFamily = "Arial, Helvetica, sans-serif";
    printLink.style.fontSize = "15px";
    printLink.style.fontWeight = "900";
    printLink.style.textDecoration = "none";
    printLink.style.borderRadius = "4px";
    printLink.addEventListener("click", (event) => {
      event.preventDefault();
      try {
        window.location.href = king5PrinterSchemeUrl || bluetoothPrintSchemeUrl;
      } catch {
        window.location.href = bluetoothPrintSchemeUrl;
      }
    });
    actions.appendChild(printLink);

    if (thermerReceiptPageUrl) {
      const fallbackLink = document.createElement("a");
      fallbackLink.href = thermerReceiptPageUrl;
      fallbackLink.textContent = "Thermer fallback";
      fallbackLink.style.display = "inline-flex";
      fallbackLink.style.alignItems = "center";
      fallbackLink.style.justifyContent = "center";
      fallbackLink.style.padding = "13px 18px";
      fallbackLink.style.background = "#f2f2f2";
      fallbackLink.style.color = "#111";
      fallbackLink.style.fontFamily = "Arial, Helvetica, sans-serif";
      fallbackLink.style.fontSize = "15px";
      fallbackLink.style.fontWeight = "900";
      fallbackLink.style.textDecoration = "none";
      fallbackLink.style.borderRadius = "4px";
      actions.appendChild(fallbackLink);
    }
    overlay.appendChild(actions);
    document.body.appendChild(overlay);
    return;
  }

  // Some browsers return `null` when using `noopener` in feature string.
  // Open plainly and then null out `opener` for safety.
  const w = window.open("", "_blank", "width=380,height=700");
  if (!w) {
    alert("Pop-up blocked. Please allow pop-ups to print the ticket.");
    return;
  }
  try { (w as any).opener = null; } catch {}
  w.document.open();
  w.document.write(html);
  w.document.close();
}
