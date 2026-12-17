"use client";

import Script from "next/script";

/**
 * GoHighLevel chat widget (Sites → Chat Widget → Get Code). Rendered only when
 * NEXT_PUBLIC_GHL_CHAT_WIDGET_ID is set. If GHL's embed snippet differs from the
 * attributes below, copy its values here.
 */
export function ChatWidget() {
  const widgetId = process.env.NEXT_PUBLIC_GHL_CHAT_WIDGET_ID;
  if (!widgetId) return null;
  return (
    <Script
      src="https://widgets.leadconnectorhq.com/loader.js"
      data-resources-url="https://widgets.leadconnectorhq.com/chat-widget/loader.js"
      data-widget-id={widgetId}
      strategy="lazyOnload"
    />
  );
}
