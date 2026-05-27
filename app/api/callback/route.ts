import { NextResponse } from "next/server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const email = searchParams.get("email") || "";
  const provider = searchParams.get("provider") || "";
  const services = searchParams.get("services") || "";
  const label = searchParams.get("label") || "";
  const pendingToolkit = searchParams.get("pendingToolkit") || "";

  // If there's a pending toolkit to connect (e.g. googletasks after googlecalendar),
  // fire the next connect request server-side and redirect to its OAuth URL.
  if (pendingToolkit) {
    try {
      const connectUrl = new URL("/api/connect", request.url).toString();
      const connectResponse = await fetch(connectUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          provider,
          services: services.split(","),
          label,
          toolkitOverride: pendingToolkit,
          // No pendingToolkit here — this is the final leg
        }),
      });

      if (connectResponse.ok) {
        const data = await connectResponse.json();
        if (data.redirectUrl) {
          // Redirect to the second OAuth flow (e.g. Google Tasks)
          return NextResponse.redirect(data.redirectUrl);
        }
      }
      // If the second connect failed, fall through to final redirect with what we have
      console.warn(`[Callback] Failed to initiate pending toolkit "${pendingToolkit}" — proceeding without it.`);
    } catch (err) {
      console.error("[Callback] Error chaining second toolkit connection:", err);
    }
  }

  // Final redirect: send user back to the app with connection details
  const redirectUrl = new URL("/", request.url);
  redirectUrl.searchParams.set("view", "settings");
  redirectUrl.searchParams.set("connected", "true");
  redirectUrl.searchParams.set("email", email);
  redirectUrl.searchParams.set("provider", provider);
  redirectUrl.searchParams.set("services", services);
  redirectUrl.searchParams.set("label", label);

  return NextResponse.redirect(redirectUrl.toString());
}
