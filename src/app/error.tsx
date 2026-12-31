"use client";

import { BTN, BTN_SECONDARY, Empty, PageHeader } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <>
      <PageHeader eyebrow="Something went wrong" title="This page didn't load" />
      <Empty>It could be a weak signal or the app restarting. Your list and prices are safe.</Empty>
      <button type="button" onClick={reset} className={`${BTN} mt-4 w-full`}>
        Try again
      </button>
      {/* A full page load on purpose: after an error the app's own navigation may be broken too. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className={`${BTN_SECONDARY} mt-2 w-full`}>
        Back to the shopping list
      </a>
    </>
  );
}
