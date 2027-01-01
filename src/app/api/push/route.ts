import { NextResponse } from "next/server";
import { errorResponse, readJson } from "@/server/http";
import { isSubscribed, pushConfig, removeSubscription, saveSubscription } from "@/server/push";

export const dynamic = "force-dynamic";

/** Is push set up here (and is this phone, ?endpoint=, signed up)? */
export async function GET(req: Request) {
  try {
    const config = pushConfig();
    const endpoint = new URL(req.url).searchParams.get("endpoint");
    return NextResponse.json(
      { enabled: config !== null, publicKey: config?.publicKey ?? null, subscribed: endpoint ? await isSubscribed(endpoint) : false },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}

/** Turn Thursday deals on for this phone: { subscription: PushSubscription JSON } */
export async function POST(req: Request) {
  try {
    if (!pushConfig()) return NextResponse.json({ error: "Notifications aren't set up on this server" }, { status: 503 });
    const body = await readJson(req);
    await saveSubscription(body.subscription);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

/** Turn them off: { endpoint } */
export async function DELETE(req: Request) {
  try {
    const body = await readJson(req);
    await removeSubscription(body.endpoint);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
