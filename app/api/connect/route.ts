import { NextResponse } from "next/server";
import { Composio } from "@composio/core";

export async function POST(request: Request) {
  try {
    const { email, provider, services, label, toolkitOverride } = await request.json();

    if (!email || !provider) {
      return NextResponse.json({ error: "Missing email or provider" }, { status: 400 });
    }

    const apiKey = process.env.COMPOSIO_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "COMPOSIO_API_KEY is not configured in .env.local" }, { status: 500 });
    }

    const composio = new Composio({ apiKey });

    // Determine the toolkit slug based on provider and services
    let toolkitSlug = "";
    if (toolkitOverride) {
      toolkitSlug = toolkitOverride;
    } else if (provider === "google") {
      toolkitSlug = services.includes("calendar") ? "googlecalendar" : "googletasks";
    } else if (provider === "microsoft") {
      toolkitSlug = "outlook";
    } else {
      return NextResponse.json({ error: "Invalid provider" }, { status: 400 });
    }

    // If Google + both calendar and task selected + this is the first (calendar) leg,
    // encode a pendingToolkit so the callback can chain the second OAuth flow.
    const needsChain =
      !toolkitOverride &&
      provider === "google" &&
      services.includes("calendar") &&
      services.includes("task");

    const callbackParams = new URLSearchParams({
      email: email,
      provider,
      services: services.join(","),
      label: label || "",
    });
    if (needsChain) {
      callbackParams.set("pendingToolkit", "googletasks");
    }

    const callbackUrl = new URL(`/api/callback?${callbackParams.toString()}`, request.url).toString();

    // Look up or create auth config for this toolkit
    let authConfigIdToUse = "";
    const existingConfigs = await composio.authConfigs.list({ toolkit: toolkitSlug });
    if (existingConfigs.items && existingConfigs.items.length > 0) {
      authConfigIdToUse = existingConfigs.items[0].id;
    } else {
      console.log(`Creating default auth config for toolkit ${toolkitSlug}`);
      const newConfig = await composio.authConfigs.create(toolkitSlug, {
        type: "use_composio_managed_auth" as any,
        name: `${toolkitSlug}-cal.one`
      });
      authConfigIdToUse = newConfig.id;
    }

    console.log(`Initiating Composio connection for ${email} [${toolkitSlug}] using Auth Config ID ${authConfigIdToUse}`);
    const connectionRequest = await composio.connectedAccounts.link(email, authConfigIdToUse, {
      callbackUrl,
      allowMultiple: true
    });

    if (!connectionRequest.redirectUrl) {
      return NextResponse.json({ error: "Failed to generate redirect URL from Composio" }, { status: 500 });
    }

    return NextResponse.json({ redirectUrl: connectionRequest.redirectUrl });
  } catch (error: any) {
    console.error("Connect error:", error);
    return NextResponse.json({ error: error.message || "Failed to initiate connection" }, { status: 500 });
  }
}
