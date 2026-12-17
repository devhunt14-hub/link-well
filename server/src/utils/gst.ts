export type GstMode = 'cgst_sgst' | 'igst' | 'none';

export interface LineItemInput {
  item_name: string;
  description?: string | null;
  product_id?: string | null;
  quantity: number;
  unit_price: number;
  discount_amount?: number;
  tax_rate?: number;
}

export interface CalculatedLineItem extends LineItemInput {
  discount_amount: number;
  tax_rate: number;
  taxable_value: number;
  tax_amount: number;
  line_total: number;
}

export interface CalculationResult {
  items: CalculatedLineItem[];
  subtotal: number;
  itemDiscountTotal: number;
  overallDiscount: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTax: number;
  additionalCharges: number;
  grandTotal: number;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function calculateGstTotals(
  rawItems: LineItemInput[],
  options: {
    gstMode: GstMode;
    overallDiscount?: number;
    additionalCharges?: number;
  }
): CalculationResult {
  const overallDiscount = Math.max(0, Number(options.overallDiscount || 0));
  const additionalCharges = Math.max(0, Number(options.additionalCharges || 0));

  let subtotal = 0;
  let itemDiscountTotal = 0;

  const baseItems = rawItems.map((item) => {
    const qty = Math.max(0, Number(item.quantity || 0));
    const price = Math.max(0, Number(item.unit_price || 0));
    const gross = round2(qty * price);
    const itemDisc = Math.min(gross, Math.max(0, Number(item.discount_amount || 0)));
    const netBeforeOverall = round2(gross - itemDisc);
    const taxRate = options.gstMode === 'none' ? 0 : Math.max(0, Number(item.tax_rate ?? 18));

    subtotal = round2(subtotal + gross);
    itemDiscountTotal = round2(itemDiscountTotal + itemDisc);

    return {
      ...item,
      quantity: qty,
      unit_price: price,
      discount_amount: itemDisc,
      tax_rate: taxRate,
      netBeforeOverall,
    };
  });

  const totalNetBeforeOverall = round2(
    baseItems.reduce((sum, i) => sum + i.netBeforeOverall, 0)
  );
  const appliedOverallDiscount = Math.min(totalNetBeforeOverall, overallDiscount);

  let taxableAmount = 0;
  let totalTax = 0;

  const items: CalculatedLineItem[] = baseItems.map((item) => {
    const share =
      totalNetBeforeOverall > 0
        ? (item.netBeforeOverall / totalNetBeforeOverall) * appliedOverallDiscount
        : 0;
    const itemTaxable = round2(Math.max(0, item.netBeforeOverall - share));
    const itemTax =
      options.gstMode === 'none' ? 0 : round2((itemTaxable * item.tax_rate) / 100);
    const lineTotal = round2(itemTaxable + itemTax);

    taxableAmount = round2(taxableAmount + itemTaxable);
    totalTax = round2(totalTax + itemTax);

    return {
      item_name: item.item_name,
      description: item.description,
      product_id: item.product_id,
      quantity: item.quantity,
      unit_price: item.unit_price,
      discount_amount: item.discount_amount,
      tax_rate: item.tax_rate,
      taxable_value: itemTaxable,
      tax_amount: itemTax,
      line_total: lineTotal,
    };
  });

  // Never apply CGST/SGST and IGST simultaneously
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;

  if (options.gstMode === 'cgst_sgst') {
    cgstAmount = round2(totalTax / 2);
    sgstAmount = round2(totalTax - cgstAmount);
  } else if (options.gstMode === 'igst') {
    igstAmount = round2(totalTax);
  }

  const grandTotal = round2(taxableAmount + cgstAmount + sgstAmount + igstAmount + additionalCharges);

  return {
    items,
    subtotal,
    itemDiscountTotal,
    overallDiscount: appliedOverallDiscount,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalTax: round2(cgstAmount + sgstAmount + igstAmount),
    additionalCharges,
    grandTotal,
  };
}
