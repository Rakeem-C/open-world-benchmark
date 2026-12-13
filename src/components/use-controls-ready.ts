"use client";
import { useSyncExternalStore } from "react";

// Keep server-rendered values and real links readable while the browser loads
// the handlers. These inputs must not accept an edit React will never see.
const subscribe = () => () => {};
const onClient = () => true;
const onServer = () => false;
export function useControlsReady() {
  return useSyncExternalStore(subscribe, onClient, onServer);
}
