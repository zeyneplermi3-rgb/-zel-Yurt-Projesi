"use client";

import { initializeApp, getApps, getApp, FirebaseApp } from "firebase/app";
import { getMessaging, getToken, onMessage, isSupported, MessagePayload } from "firebase/messaging";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

function getFirebaseApp(): FirebaseApp | null {
  if (typeof window === "undefined") return null;
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId || !firebaseConfig.messagingSenderId || !firebaseConfig.appId) {
    return null;
  }
  return getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
}

export function detectPushPlatform(): "ios" | "android" | "web" {
  if (typeof navigator === "undefined") return "web";
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "web";
}

export function isIosNonStandalone(): boolean {
  if (typeof window === "undefined") return false;
  if (detectPushPlatform() !== "ios") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  const isStandalone = window.matchMedia?.("(display-mode: standalone)").matches || nav.standalone === true;
  return !isStandalone;
}

export type PushRegisterResult =
  | { ok: true; token: string; platform: "ios" | "android" | "web" }
  | { ok: false; reason: "unsupported" | "ios_pwa_required" | "missing_config" | "denied" | "error"; message: string };

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, timeoutMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function waitForServiceWorkerActive(
  registration: ServiceWorkerRegistration,
  timeoutMs = 15000
): Promise<ServiceWorkerRegistration> {
  if (registration.active) {
    return registration;
  }

  const pendingWorker = registration.installing || registration.waiting;
  if (!pendingWorker) {
    const readyReg = await withTimeout(
      navigator.serviceWorker.ready,
      timeoutMs,
      "Service Worker aktifleştirilemedi (zaman aşımı)."
    );
    return readyReg;
  }

  return withTimeout(
    new Promise<ServiceWorkerRegistration>((resolve, reject) => {
      const checkState = () => {
        if (registration.active) {
          pendingWorker.removeEventListener("statechange", onStateChange);
          resolve(registration);
          return true;
        }
        if (pendingWorker.state === "activated") {
          pendingWorker.removeEventListener("statechange", onStateChange);
          resolve(registration);
          return true;
        }
        if (pendingWorker.state === "redundant") {
          pendingWorker.removeEventListener("statechange", onStateChange);
          reject(new Error("Service Worker kurulumu tamamlanamadı (redundant)."));
          return true;
        }
        return false;
      };

      const onStateChange = () => {
        checkState();
      };

      if (!checkState()) {
        pendingWorker.addEventListener("statechange", onStateChange);
      }
    }),
    timeoutMs,
    "Service Worker aktifleştirilemedi (zaman aşımı)."
  );
}

export async function requestNotificationPermissionAndGetToken(): Promise<PushRegisterResult> {
  if (typeof window === "undefined") {
    return { ok: false, reason: "unsupported", message: "Tarayıcı ortamı bulunamadı." };
  }

  if (isIosNonStandalone()) {
    return {
      ok: false,
      reason: "ios_pwa_required",
      message: "iPhone'da bildirim alabilmek için Paylaş menüsünden 'Ana Ekrana Ekle' ile uygulamayı açmalısınız.",
    };
  }

  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    return {
      ok: false,
      reason: "unsupported",
      message: "Bu tarayıcı veya cihaz web bildirimlerini desteklemiyor.",
    };
  }

  const app = getFirebaseApp();
  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
  if (!app || !vapidKey) {
    return {
      ok: false,
      reason: "missing_config",
      message: "Firebase bildirim yapılandırması eksik.",
    };
  }

  try {
    // Tıklama jestini (user gesture) kaybetmemek için izin isteğini async kontrollerden önce çağır
    const permission =
      Notification.permission === "granted"
        ? "granted"
        : await withTimeout(
            Promise.resolve(Notification.requestPermission()),
            20000,
            "Bildirim izni penceresi yanıt vermedi. Tarayıcı ve uygulama bildirim ayarlarını kontrol edip tekrar deneyin."
          );

    if (permission !== "granted") {
      return {
        ok: false,
        reason: "denied",
        message: "Bildirim izni verilmedi. Tarayıcı veya telefon ayarlarından izin verebilirsiniz.",
      };
    }

    const supported = await isSupported().catch(() => false);
    if (!supported) {
      return {
        ok: false,
        reason: "unsupported",
        message: "Bu tarayıcı ortamında anlık bildirim servisi desteklenmiyor.",
      };
    }

    const registration = await withTimeout(
      navigator.serviceWorker.register("/firebase-messaging-sw.js", { scope: "/" }),
      15000,
      "Bildirim servisi (Service Worker) kaydedilemedi."
    );
    const activeRegistration = await waitForServiceWorkerActive(registration, 15000);

    const messaging = getMessaging(app);
    const token = await withTimeout(
      getToken(messaging, {
        vapidKey,
        serviceWorkerRegistration: activeRegistration,
      }),
      15000,
      "Bildirim cihaz anahtarı (FCM) alınamadı. VPN, özel DNS veya reklam engelleyici varsa kapatıp tekrar deneyin."
    );

    if (!token) {
      return {
        ok: false,
        reason: "error",
        message: "Bildirim cihaz anahtarı (FCM token) oluşturulamadı.",
      };
    }

    return {
      ok: true,
      token,
      platform: detectPushPlatform(),
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Bilinmeyen hata";
    return {
      ok: false,
      reason: "error",
      message: `Bildirim etkinleştirilemedi: ${msg}`,
    };
  }
}

export async function subscribeForegroundMessages(
  callback: (payload: MessagePayload) => void
): Promise<() => void> {
  if (typeof window === "undefined") return () => {};
  const supported = await isSupported().catch(() => false);
  if (!supported) return () => {};
  const app = getFirebaseApp();
  if (!app) return () => {};

  const messaging = getMessaging(app);
  return onMessage(messaging, callback);
}
