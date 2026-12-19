import { useCallback, useEffect, useState } from "react";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt: () => Promise<void>;
}

const PUSH_ENABLED_KEY = "splitmate_push_enabled";
const LAST_PUSH_SEEN_KEY = "splitmate_last_push_seen_at";

let swRegistration: ServiceWorkerRegistration | null = null;
let waitingWorker: ServiceWorker | null = null;
const updateListeners = new Set<() => void>();

export function registerServiceWorker(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

  window.addEventListener("load", async () => {
    try {
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      swRegistration = reg;

      if (reg.waiting) {
        waitingWorker = reg.waiting;
        updateListeners.forEach((cb) => cb());
      }

      reg.addEventListener("updatefound", () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "installed" && navigator.serviceWorker.controller) {
            waitingWorker = installing;
            updateListeners.forEach((cb) => cb());
          }
        });
      });

      let refreshing = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
    } catch (error) {
      console.warn("Service worker registration failed:", error);
    }
  });
}

export function applyServiceWorkerUpdate(): void {
  if (waitingWorker) {
    waitingWorker.postMessage({ type: "SKIP_WAITING" });
  } else if (swRegistration?.waiting) {
    swRegistration.waiting.postMessage({ type: "SKIP_WAITING" });
  }
}

export function clearOfflineApiCache(): void {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.controller?.postMessage({ type: "CLEAR_API_CACHE" });
}

export function isPushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "Notification" in window &&
    "serviceWorker" in navigator
  );
}

export function getNotificationPermission(): NotificationPermission | "unsupported" {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export function isPushAlertsEnabled(): boolean {
  try {
    const val = localStorage.getItem(PUSH_ENABLED_KEY);
    return val === null ? getNotificationPermission() === "granted" : val === "true";
  } catch {
    return false;
  }
}

export function setPushAlertsEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(PUSH_ENABLED_KEY, String(enabled));
  } catch {
    // ignore storage errors
  }
}

export function getLastPushSeenAt(): number {
  try {
    return Number(localStorage.getItem(LAST_PUSH_SEEN_KEY)) || 0;
  } catch {
    return 0;
  }
}

export function setLastPushSeenAt(timestamp: number): void {
  try {
    localStorage.setItem(LAST_PUSH_SEEN_KEY, String(timestamp));
  } catch {
    // ignore storage errors
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function requestPushPermission(): Promise<NotificationPermission | "unsupported"> {
  if (!isPushSupported()) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission === "granted") {
    setPushAlertsEnabled(true);
    const vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;
    if (vapidKey && "PushManager" in window) {
      try {
        const reg = await navigator.serviceWorker.ready;
        const existing = await reg.pushManager.getSubscription();
        if (!existing) {
          const applicationServerKey = urlBase64ToUint8Array(vapidKey);
          await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: applicationServerKey.buffer as ArrayBuffer,
          });
        }
      } catch (err) {
        console.warn("VAPID push subscription skipped:", err);
      }
    }
  } else {
    setPushAlertsEnabled(false);
  }
  return permission;
}

export async function showLocalPushNotification(options: {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}): Promise<boolean> {
  if (!isPushSupported() || Notification.permission !== "granted") return false;
  if (!isPushAlertsEnabled()) return false;

  try {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("SW timeout")), 1500)),
    ]);
    await reg.showNotification(options.title, {
      body: options.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: options.tag || "splitmate-notification",
      renotify: true,
      vibrate: [200, 100, 200],
      data: { url: options.url || "/group" },
    } as NotificationOptions);
    return true;
  } catch {
    try {
      new Notification(options.title, {
        body: options.body,
        icon: "/icons/icon-192.png",
        tag: options.tag,
      });
      return true;
    } catch {
      return false;
    }
  }
}

export function usePWA() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  });
  const [updateAvailable, setUpdateAvailable] = useState<boolean>(() =>
    Boolean(waitingWorker),
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    const mediaQuery = window.matchMedia("(display-mode: standalone)");
    const handleDisplayChange = (e: MediaQueryListEvent) => setIsStandalone(e.matches);
    mediaQuery.addEventListener("change", handleDisplayChange);

    const onUpdate = () => setUpdateAvailable(true);
    updateListeners.add(onUpdate);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
      mediaQuery.removeEventListener("change", handleDisplayChange);
      updateListeners.delete(onUpdate);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    setDeferredPrompt(null);
    return choice.outcome === "accepted";
  }, [deferredPrompt]);

  const isIOS =
    typeof navigator !== "undefined" &&
    /iPad|iPhone|iPod/.test(navigator.userAgent) &&
    !(window as Window & { MSStream?: unknown }).MSStream;

  return {
    isOnline,
    isStandalone,
    canInstall: Boolean(deferredPrompt) && !isStandalone,
    isIOS: isIOS && !isStandalone,
    promptInstall,
    updateAvailable,
    applyUpdate: applyServiceWorkerUpdate,
  };
}
