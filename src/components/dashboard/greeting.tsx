"use client";

import { useSyncExternalStore } from "react";

function partOfDay(hour: number) {
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const subscribe = () => () => {};

/** Uses the viewer's local clock, so it renders on the client only. */
export function Greeting({ name }: { name: string }) {
  const greeting = useSyncExternalStore(
    subscribe,
    () => partOfDay(new Date().getHours()),
    () => "Welcome back",
  );
  return (
    <>
      {greeting}, {name}
    </>
  );
}
