import Link from "next/link";
import { TripCard } from "@/components/TripCards";
import { BTN, Empty, PageHeader } from "@/components/ui";
import { isIsoDate } from "@/core/dates";
import { cleanCheck, cleanSize, getLogContext } from "@/server/log";
import { getSettings } from "@/server/settings";
import { getTrips } from "@/server/trips";
import LogForm from "./LogForm";

type SP = Promise<Record<string, string | string[] | undefined>>;

function num(v: string | string[] | undefined): number | undefined {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

export default async function LogPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const one = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const settings = await getSettings();
  const ctx = await getLogContext(settings, {
    product: num(sp.product),
    name: one("name"),
    list: num(sp.list),
    edit: num(sp.edit),
    receipt: one("receipt") === "1",
    store: one("store"),
    date: one("date"),
    check: cleanCheck({ price: one("price"), mode: one("mode"), per: one("per"), amount: one("amount"), unit: one("unit"), count: one("count") }),
    size: cleanSize(one("size"), one("sizeUnit")),
  });

  if (ctx.done) {
    const date = one("date");
    const [trip] = date && isIsoDate(date) ? await getTrips({ date }) : [];
    return (
      <>
        <PageHeader eyebrow="What we bought" title="All logged" />
        {trip ? <TripCard trip={trip} title="This trip" /> : <Empty>Nothing left to log. Everything you ticked off has a price.</Empty>}
        <Link href="/" replace className={`${BTN} mt-4 w-full`}>
          Back to the shopping list
        </Link>
      </>
    );
  }

  if (ctx.initial.missing) {
    return (
      <>
        <PageHeader eyebrow="Fix a price" title="That price is gone" />
        <Empty>It was deleted, maybe on the other phone.</Empty>
        <Link href="/items" className={`${BTN} mt-4 w-full`}>
          Back to items
        </Link>
      </>
    );
  }

  const editing = ctx.initial.editId !== null;
  // Opened from somewhere (an item, the list, a receipt): "‹ Back" there. Not on the plain tab.
  const productId = num(sp.product);
  const back = editing ? "/items" : productId ? `/items/${productId}` : ctx.receipt || ctx.initial.listItemId ? "/" : sp.name || sp.price ? "/items" : undefined;
  const title = editing ? "Edit price" : ctx.receipt ? "Log what we bought" : "Log a price";
  const eyebrow = editing
    ? "Fix a price"
    : ctx.receipt
      ? `${ctx.receipt.left} item${ctx.receipt.left === 1 ? "" : "s"} left to log`
      : "What we paid";
  return (
    <>
      <PageHeader back={back} eyebrow={eyebrow} title={title} />
      <LogForm
        key={`${ctx.initial.editId}-${ctx.initial.productName}-${ctx.initial.listItemId}`}
        products={ctx.products}
        stores={ctx.stores.map((s) => ({ name: s.name, local: s.local, logo: s.logo }))}
        initial={ctx.initial}
        receipt={ctx.receipt}
        unitPref={settings.unitPref}
        verdictSettings={settings.verdict}
      />
    </>
  );
}
