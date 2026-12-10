import "server-only";
import { formFromInput, type EntryForm } from "@/core/price-entry";
import { localDate } from "@/core/dates";
import type { UnitCode } from "@/core/units";
import type { Baseline } from "@/core/verdict";
import { db } from "./db";
import { priceProducts } from "./pricing";
import type { AppSettings } from "./settings";
import { getStoreLogos } from "./flyers";
import { storesByRecentUse } from "./stores";
import { findLogo } from "@/core/store-icons";

export interface LogProduct {
  id: number;
  name: string;
  baseline: Baseline | null;
  /** remembered pack size per store, keyed by lower-case store name */
  packs: Record<string, { quantity: number; unit: UnitCode }>;
}

export interface LogInitial {
  editId: number | null;
  productName: string;
  storeName: string;
  form: EntryForm;
  isSale: boolean;
  paidOn: string;
  note: string;
  listItemId: number | null;
}

export async function getLogContext(
  settings: AppSettings,
  params: { product?: number; list?: number; edit?: number },
) {
  const [pricing, storeRows, packs, logos] = await Promise.all([
    priceProducts(null, settings, { withFlyers: false }),
    storesByRecentUse(),
    db.packSize.findMany({ include: { store: true } }),
    getStoreLogos(),
  ]);
  const stores = storeRows.map((s) => ({ ...s, logo: findLogo(logos, s.name) }));
  const products: LogProduct[] = [...pricing.values()].map((p) => ({ id: p.productId, name: p.name, baseline: p.baseline, packs: {} }));
  const byId = new Map(products.map((p) => [p.id, p]));
  for (const pack of packs) {
    const p = byId.get(pack.productId);
    if (p) p.packs[pack.store.name.toLowerCase()] = { quantity: pack.quantity, unit: pack.unit as UnitCode };
  }

  let initial: LogInitial = {
    editId: null,
    productName: "",
    storeName: stores.find((s) => s.local)?.name ?? "",
    form: { mode: "total", price: "", amountUnit: "kg", perUnit: "kg" },
    isSale: false,
    paidOn: localDate(),
    note: "",
    listItemId: null,
  };
  if (params.edit) {
    const price = await db.pricePaid.findUnique({ where: { id: params.edit }, include: { product: true, store: true } });
    if (price) {
      initial = {
        editId: price.id,
        productName: price.product.name,
        storeName: price.store.name,
        form: { amountUnit: "kg", perUnit: "kg", ...formFromInput({ priceCents: price.priceCents, quantity: price.quantity, unit: price.unit as UnitCode }) },
        isSale: price.isSale,
        paidOn: price.paidOn,
        note: price.note ?? "",
        listItemId: null,
      };
    }
  } else {
    if (params.product) initial.productName = byId.get(params.product)?.name ?? "";
    if (params.list) {
      const item = await db.listItem.findUnique({ where: { id: params.list } });
      if (item) {
        initial.listItemId = item.id;
        if (!initial.productName) initial.productName = item.name;
      }
    }
    // Start from how this item was last paid for (Costco: same mode, same store).
    const last = initial.productName
      ? await db.pricePaid.findFirst({
          where: { product: { name: initial.productName } },
          include: { store: true },
          orderBy: [{ paidOn: "desc" }, { createdAt: "desc" }],
        })
      : null;
    if (last) {
      const f = formFromInput({ priceCents: last.priceCents, quantity: last.quantity, unit: last.unit as UnitCode });
      initial.form = { ...initial.form, mode: f.mode, perUnit: f.perUnit ?? initial.form.perUnit, amountUnit: f.amountUnit ?? initial.form.amountUnit };
      if (last.store.local) initial.storeName = last.store.name;
    }
  }
  return { products, stores, initial };
}
