import { PageHeader } from "@/components/ui";
import { getLogContext } from "@/server/log";
import { getSettings } from "@/server/settings";
import LogForm from "./LogForm";

type SP = Promise<Record<string, string | string[] | undefined>>;

function num(v: string | string[] | undefined): number | undefined {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

export default async function LogPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const settings = await getSettings();
  const ctx = await getLogContext(settings, { product: num(sp.product), list: num(sp.list), edit: num(sp.edit) });
  const editing = ctx.initial.editId !== null;
  return (
    <>
      <PageHeader eyebrow={editing ? "Fix a price" : "What we paid"} title={editing ? "Edit price" : "Log a price"} />
      <LogForm
        key={`${ctx.initial.editId}-${ctx.initial.productName}-${ctx.initial.listItemId}`}
        products={ctx.products}
        stores={ctx.stores.map((s) => ({ name: s.name, local: s.local, logo: s.logo }))}
        initial={ctx.initial}
        unitPref={settings.unitPref}
        verdictSettings={settings.verdict}
      />
    </>
  );
}
