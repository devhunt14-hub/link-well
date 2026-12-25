import { ReactNode } from 'react';
import { formatDateDMY } from '../lib/dateFormat';

export interface QuotationDocItem {
  item_name?: string;
  description?: string | null;
  quantity?: number;
  unit_price?: number;
  discount_amount?: number;
  tax_rate?: number;
  line_total?: number;
}

export interface QuotationDocProps {
  documentTitle?: string;
  numberLabel?: string;
  issuedLabel?: string;
  validLabel?: string;
  hsnCode?: string | null;
  quotationNumber?: string | null;
  issuedDate?: string | null;
  validDate?: string | null;
  fromDetails?: string | null;
  billToName?: string | null;
  billToBusiness?: string | null;
  billToPhone?: string | null;
  billToEmail?: string | null;
  billToAddress?: string | null;
  billToGstin?: string | null;
  currency?: string;
  gstMode?: 'cgst_sgst' | 'igst' | 'none' | string;
  items: QuotationDocItem[];
  subtotal: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  discountAmount?: number;
  additionalCharges?: number;
  grandTotal: number;
  termsAndConditions?: string | null;
  footerAction?: ReactNode;
}

export function amountToRupeesWords(amount: number): string {
  const whole = Math.round(Math.max(0, Number(amount || 0)));
  if (whole === 0) return 'Rupees Zero Only';
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
    'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`.trim();
  };
  const threeDigits = (n: number): string => {
    const h = Math.floor(n / 100);
    const rem = n % 100;
    return `${h ? ones[h] + ' Hundred' : ''}${h && rem ? ' ' : ''}${rem ? twoDigits(rem) : ''}`.trim();
  };
  const parts: string[] = [];
  const crore = Math.floor(whole / 10000000);
  const lakh = Math.floor((whole % 10000000) / 100000);
  const thousand = Math.floor((whole % 100000) / 1000);
  const rest = whole % 1000;
  if (crore) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));
  return `Rupees ${parts.join(' ')} Only`;
}

export function QuotationDocumentView({
  documentTitle = 'QUOTATION',
  numberLabel = 'Quotation No.',
  issuedLabel = 'Issued Date',
  validLabel = 'Valid Date',
  hsnCode,
  quotationNumber,
  issuedDate,
  validDate,
  fromDetails,
  billToName,
  billToBusiness,
  billToPhone,
  billToEmail,
  billToAddress,
  billToGstin,
  currency = 'INR',
  gstMode = 'cgst_sgst',
  items,
  subtotal,
  cgstAmount = 0,
  sgstAmount = 0,
  igstAmount = 0,
  discountAmount = 0,
  additionalCharges = 0,
  grandTotal,
  termsAndConditions,
  footerAction,
}: QuotationDocProps) {
  const curSym = currency === 'INR' ? '₹' : `${currency} `;
  const fmt = (v: number) =>
    `${curSym}${Number(v || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const totalGst = Number(cgstAmount || 0) + Number(sgstAmount || 0) + Number(igstAmount || 0);
  const taxableBase = Math.max(0, Number(subtotal || 0) - Number(discountAmount || 0));
  const avgTaxPct = taxableBase > 0 ? Math.round((totalGst / taxableBase) * 100) : 0;
  const halfPct = avgTaxPct / 2;

  const billToLines = [
    billToName,
    billToBusiness,
    billToAddress,
    billToPhone,
    billToEmail,
    billToGstin ? `GSTIN: ${billToGstin}` : '',
  ].filter((x) => Boolean(x && String(x).trim()));

  const watermarkText =
    documentTitle.toUpperCase().includes('PRO FORMA')
      ? 'Computer generated pro forma invoice'
      : documentTitle.toUpperCase() === 'INVOICE'
      ? 'Computer generated invoice'
      : 'Computer generated quotation';

  return (
    <div className="relative bg-white border border-slate-200 rounded-2xl p-4 sm:p-8 shadow-sm overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden"
      >
        <span className="-rotate-25 text-xl sm:text-3xl font-extrabold text-blue-900/[0.06] whitespace-nowrap tracking-wide">
          {watermarkText}
        </span>
      </div>
      <div className="relative z-10 space-y-6">
        {/* Header Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-blue-700 tracking-wider uppercase">
            {documentTitle}
          </h2>

          <div className="space-y-1 w-full sm:w-auto">
            <div className="grid grid-cols-3 border border-slate-200 rounded-xl divide-x divide-slate-200 bg-white/90 text-left w-full sm:w-auto sm:min-w-[300px]">
              <div className="px-3 py-2 min-w-0">
                <p className="text-[10px] font-medium text-slate-500 truncate">{numberLabel}</p>
                <p className="text-xs font-bold text-slate-900 truncate mt-0.5">{quotationNumber?.trim() || '—'}</p>
              </div>
              <div className="px-3 py-2 min-w-0">
                <p className="text-[10px] font-medium text-slate-500 truncate">{issuedLabel}</p>
                <p className="text-xs font-bold text-slate-900 truncate mt-0.5">{issuedDate?.trim() ? formatDateDMY(issuedDate) : '—'}</p>
              </div>
              <div className="px-3 py-2 min-w-0">
                <p className="text-[10px] font-medium text-slate-500 truncate">{validLabel}</p>
                <p className="text-xs font-bold text-slate-900 truncate mt-0.5">{validDate?.trim() ? formatDateDMY(validDate) : '—'}</p>
              </div>
            </div>
            {hsnCode && String(hsnCode).trim() && (
              <p className="text-[11px] font-semibold text-slate-600 text-right">
                HSN Code: {String(hsnCode).trim()}
              </p>
            )}
          </div>
        </div>

        {/* FROM & BILL TO */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold text-blue-700 uppercase tracking-wider pb-1.5 border-b-2 border-blue-700">
              FROM
            </p>
            <div className="pt-2 text-xs text-slate-700 whitespace-pre-line break-words leading-relaxed min-h-[24px]">
              {fromDetails?.trim() || ''}
            </div>
          </div>

          <div className="min-w-0">
            <p className="text-[11px] font-extrabold text-blue-700 uppercase tracking-wider pb-1.5 border-b-2 border-blue-700">
              BILL TO
            </p>
            <div className="pt-2 text-xs text-slate-700 space-y-0.5 break-words leading-relaxed min-h-[24px]">
              {billToLines.map((line, i) => (
                <p key={i} className={i === 0 ? 'font-bold text-slate-900' : ''}>
                  {line}
                </p>
              ))}
            </div>
          </div>
        </div>

        {/* Line Items */}
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-slate-900">Line Items</h3>
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="w-full min-w-[520px] text-left border-collapse">
              <thead>
                <tr className="bg-slate-50/90 border-b-2 border-blue-700 text-[11px] font-bold text-blue-900">
                  <th className="py-2.5 px-2 w-8">#</th>
                  <th className="py-2.5 px-2">Services</th>
                  <th className="py-2.5 px-2">Deliverables</th>
                  <th className="py-2.5 px-2 text-right w-16">Qty</th>
                  <th className="py-2.5 px-2 text-right w-28">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-4 px-2 text-center text-slate-400">
                      No line items added
                    </td>
                  </tr>
                ) : (
                  items.map((it, idx) => {
                    const lineAmt =
                      it.line_total !== undefined
                        ? Number(it.line_total)
                        : Math.max(0, Number(it.quantity || 0) * Number(it.unit_price || 0) - Number(it.discount_amount || 0));
                    return (
                      <tr key={idx} className="align-top">
                        <td className="py-2.5 px-2 text-slate-500 whitespace-nowrap">{idx + 1}</td>
                        <td className="py-2.5 px-2 font-semibold text-slate-900 break-words">
                          {it.item_name?.trim() || '—'}
                        </td>
                        <td className="py-2.5 px-2 text-slate-600 break-words whitespace-pre-line">
                          {it.description?.trim() || '—'}
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-800 whitespace-nowrap tabular-nums">
                          {it.quantity ?? 0}
                        </td>
                        <td className="py-2.5 px-2 text-right font-semibold text-slate-900 whitespace-nowrap tabular-nums">
                          {fmt(lineAmt)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* SUMMARY */}
        <div className="flex justify-end">
          <div className="w-full sm:w-72 space-y-2 text-xs">
            <p className="text-[11px] font-extrabold text-blue-700 uppercase tracking-wider">SUMMARY</p>
            <div className="divide-y divide-slate-100">
              <div className="py-1.5 flex justify-between gap-3">
                <span className="text-slate-600">Subtotal</span>
                <span className="font-medium text-slate-900 tabular-nums">{fmt(subtotal)}</span>
              </div>
              {gstMode === 'igst' ? (
                <div className="py-1.5 flex justify-between gap-3">
                  <span className="text-slate-600">IGST ({avgTaxPct}%)</span>
                  <span className="font-medium text-slate-900 tabular-nums">{fmt(igstAmount)}</span>
                </div>
              ) : (
                <>
                  <div className="py-1.5 flex justify-between gap-3">
                    <span className="text-slate-600">CGST ({halfPct}%)</span>
                    <span className="font-medium text-slate-900 tabular-nums">{fmt(cgstAmount)}</span>
                  </div>
                  <div className="py-1.5 flex justify-between gap-3">
                    <span className="text-slate-600">SGST ({halfPct}%)</span>
                    <span className="font-medium text-slate-900 tabular-nums">{fmt(sgstAmount)}</span>
                  </div>
                </>
              )}
              <div className="py-1.5 flex justify-between gap-3">
                <span className="text-slate-600">Total GST ({avgTaxPct}%)</span>
                <span className="font-medium text-slate-900 tabular-nums">{fmt(totalGst)}</span>
              </div>
              <div className="py-1.5 flex justify-between gap-3">
                <span className="text-slate-600">Discount</span>
                <span className="font-medium text-slate-900 tabular-nums">- {fmt(discountAmount)}</span>
              </div>
              <div className="py-1.5 flex justify-between gap-3">
                <span className="text-slate-600">Extra Charges</span>
                <span className="font-medium text-slate-900 tabular-nums">{fmt(additionalCharges)}</span>
              </div>
            </div>

            <div className="rounded-lg bg-blue-700 text-white px-4 py-2.5 flex items-center justify-between gap-3 font-bold text-sm">
              <span>Total Price</span>
              <span className="tabular-nums">{fmt(grandTotal)}</span>
            </div>

            <p className="text-[11px] text-slate-500 text-right">{amountToRupeesWords(grandTotal)}</p>
          </div>
        </div>

        {/* TERMS & CONDITIONS */}
        <div className="space-y-2 pt-2">
          <p className="text-[11px] font-extrabold text-blue-700 uppercase tracking-wider pb-1.5 border-b-2 border-blue-700">
            TERMS & CONDITIONS
          </p>
          {termsAndConditions?.trim() ? (
            <p className="text-xs text-slate-700 whitespace-pre-line break-words leading-relaxed">
              {termsAndConditions.trim()}
            </p>
          ) : (
            <p className="text-xs italic text-slate-500">No terms added</p>
          )}
        </div>

        {/* Signatures */}
        <div className="grid grid-cols-2 gap-6 sm:gap-12 pt-8">
          <div className="text-center">
            <div className="border-t border-slate-700 pt-1.5">
              <span className="text-[11px] text-slate-600">Client acceptance</span>
            </div>
          </div>
          <div className="text-center">
            <div className="border-t border-slate-700 pt-1.5">
              <span className="text-[11px] text-slate-600">Authorised signatory</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-slate-200 text-center">
          <p className="text-[11px] font-semibold text-blue-700">Generated By LeadNote  •  {watermarkText}</p>
        </div>

        {footerAction}
      </div>
    </div>
  );
}
