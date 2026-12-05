"use client";

import { useState, useEffect } from "react";
import { Role } from "../types";
import { isIosNonStandalone } from "../lib/firebaseClient";
import {
  registerDevicePushToken,
  deactivateCurrentPushToken,
  getNotificationPreferences,
  saveNotificationPreferences,
  isPushOptedOut,
  syncPushTokenIfPermitted,
  NotificationCategory,
  NotificationPreferences,
  DEFAULT_NOTIFICATION_PREFERENCES,
} from "../lib/notifications";

interface NotificationPermissionCardProps {
  yurtId?: string;
  userRole: Role;
  userIdentifier: string;
  userName?: string;
  onStatusToast?: (message: string) => void;
}

interface CategoryItem {
  key: NotificationCategory;
  title: string;
  description: string;
}

function getCategoryItems(userRole: Role): CategoryItem[] {
  if (userRole === "yonetici" || userRole === "superadmin") {
    return [
      {
        key: "laundry_booking",
        title: "Çamaşırhane Sırası Bildirimi",
        description: "Öğrenci çamaşırhane sırası aldığında bildirim alın.",
      },
      {
        key: "maintenance",
        title: "Arıza Bildirimleri",
        description: "Öğrenci yeni arıza kaydı bildirdiğinde bildirim alın.",
      },
    ];
  }

  return [
    {
      key: "menu",
      title: "Yemekhane Menü",
      description: "Günlük yemek menüsü yayınlandığında veya güncellendiğinde bildirim alın.",
    },
    {
      key: "announcements",
      title: "Yurt Duyuruları",
      description: "Yönetim yeni duyuru yayınladığında bildirim alın.",
    },
    {
      key: "laundry_reminder",
      title: "Çamaşırhane Sırası Hatırlatma",
      description: "Yedek sıranız onaylandığında veya yıkama sıranız başladığında bildirim alın.",
    },
    {
      key: "laundry_finished",
      title: "Çamaşırhane Bitiş Hatırlatma",
      description: "Makine yıkamayı bitirdiğinde çamaşırınızı almanız için bildirim alın.",
    },
    {
      key: "maintenance",
      title: "Arıza Güncellemeleri",
      description: "Açtığınız arıza talebinin durumu değiştiğinde bildirim alın.",
    },
  ];
}

export default function NotificationPermissionCard({
  yurtId,
  userRole,
  userIdentifier,
  userName,
  onStatusToast,
}: NotificationPermissionCardProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [permissionState, setPermissionState] = useState<
    "checking" | "granted" | "default" | "denied" | "ios_pwa" | "unsupported"
  >("checking");
  const [hasSavedToken, setHasSavedToken] = useState(false);
  const [optedOut, setOptedOut] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [prefs, setPrefs] = useState<NotificationPreferences>(DEFAULT_NOTIFICATION_PREFERENCES);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;

    const syncState = () => {
      if (cancelled) return;
      setPrefs(getNotificationPreferences());
      const isOut = isPushOptedOut();
      setOptedOut(isOut);

      if (isIosNonStandalone()) {
        setPermissionState("ios_pwa");
        return;
      }

      if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        setPermissionState("unsupported");
        return;
      }

      const saved = Boolean(localStorage.getItem("yurtify_fcm_token"));
      setHasSavedToken(saved);
      setPermissionState(Notification.permission);

      if (Notification.permission === "granted" && !isOut && !saved && userIdentifier) {
        syncPushTokenIfPermitted({
          yurtId,
          userRole,
          userIdentifier,
          userName,
        });
      }
    };

    queueMicrotask(syncState);
    window.addEventListener("yurtify-push-token-updated", syncState);

    return () => {
      cancelled = true;
      window.removeEventListener("yurtify-push-token-updated", syncState);
    };
  }, [yurtId, userRole, userIdentifier, userName]);

  const isNotificationsActive = permissionState === "granted" && !optedOut;

  const handleEnable = async () => {
    setIsLoading(true);
    setFeedback(null);

    try {
      const res = await registerDevicePushToken({
        yurtId,
        userRole,
        userIdentifier,
        userName,
      });

      setFeedback({ ok: res.ok, text: res.message });

      if (res.ok) {
        setPermissionState("granted");
        setHasSavedToken(true);
        setOptedOut(false);
      } else if (typeof window !== "undefined" && "Notification" in window) {
        setPermissionState(Notification.permission);
      }

      if (onStatusToast) {
        onStatusToast(res.message);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Beklenmeyen bir hata oluştu.";
      setFeedback({ ok: false, text: msg });
      if (onStatusToast) {
        onStatusToast(msg);
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleDisable = async () => {
    setIsLoading(true);
    await deactivateCurrentPushToken({ explicitOptOut: true });
    setHasSavedToken(false);
    setOptedOut(true);
    setIsLoading(false);
    const msg = "Bu cihaz için bildirimler kapatıldı.";
    setFeedback({ ok: true, text: msg });
    if (onStatusToast) {
      onStatusToast(msg);
    }
  };

  const handleToggleCategory = async (category: NotificationCategory) => {
    const nextPrefs: NotificationPreferences = {
      ...prefs,
      [category]: !prefs[category],
    };
    setPrefs(nextPrefs);
    await saveNotificationPreferences(nextPrefs);
  };

  const categoryItems = getCategoryItems(userRole);
  const enabledCount = categoryItems.filter((item) => prefs[item.key]).length;

  return (
    <div className="bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-2xl sm:rounded-3xl overflow-hidden shadow-xs transition-all">
      {/* Açılır / Kapanır Kart Başlığı */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="w-full p-4 sm:p-6 flex items-center justify-between gap-3 text-left transition-colors hover:bg-[#F8FAFC]/60 dark:hover:bg-[#0F172A]/40 cursor-pointer"
      >
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <div
            className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${
              isOpen
                ? "bg-[#0284C7] text-white"
                : "bg-[#F1F5F9] dark:bg-[#0F172A] text-[#0284C7]"
            }`}
          >
            <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
              />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-black text-[#0F172A] dark:text-[#F1F5F9] truncate">
                Anlık Bildirimler
              </h3>
              {isNotificationsActive && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
                  Aktif
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div
            className={`w-8 h-8 rounded-xl flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] transition-transform duration-300 ${
              isOpen ? "rotate-180 bg-[#F1F5F9] dark:bg-[#1E293B]" : ""
            }`}
          >
            <svg className="w-4 h-4 text-[#0F172A] dark:text-[#F1F5F9]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
            </svg>
          </div>
        </div>
      </button>

      {/* Açılır İçerik */}
      {isOpen && (
        <div className="border-t border-[#E2E8F0] dark:border-[#334155] p-5 sm:p-8 animate-accordion-down space-y-4 bg-white dark:bg-[#1E293B]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
              Hangi bildirimleri almak istediğinizi aşağıdan seçebilirsiniz ({enabledCount}/{categoryItems.length} açık).
            </p>

            <div className="flex items-center gap-2 shrink-0">
              {permissionState === "ios_pwa" ? (
                <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2">
                  Paylaş &gt; Ana Ekrana Ekle gerekli
                </span>
              ) : permissionState === "unsupported" ? (
                <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 py-2">
                  Desteklenmiyor
                </span>
              ) : isNotificationsActive ? (
                <>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={handleEnable}
                    className="px-3.5 py-2 min-h-[44px] rounded-xl text-xs font-bold bg-[#F8FAFC] dark:bg-[#0F172A] hover:bg-[#F1F5F9] dark:hover:bg-slate-800 text-[#0F172A] dark:text-[#F1F5F9] border border-[#E2E8F0] dark:border-[#334155] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {hasSavedToken ? "Yenile" : "Senkronize Et"}
                  </button>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={handleDisable}
                    className="px-3.5 py-2 min-h-[44px] rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/30 dark:hover:bg-rose-900/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    Kapat
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isLoading || permissionState === "checking"}
                  onClick={handleEnable}
                  className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] rounded-xl text-xs font-bold bg-[#0284C7] hover:bg-[#0369A1] text-white border border-[#0369A1] transition-colors cursor-pointer disabled:opacity-60 shadow-xs"
                >
                  {isLoading ? "Etkinleştiriliyor..." : "Bildirimleri Aç"}
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            {categoryItems.map((item) => {
              const isEnabled = prefs[item.key];
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] min-h-[52px]"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                      {item.title}
                    </div>
                    <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] leading-snug mt-0.5">
                      {item.description}
                    </div>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isEnabled}
                    aria-label={`${item.title} bildirimini ${isEnabled ? "kapat" : "aç"}`}
                    onClick={() => handleToggleCategory(item.key)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      isEnabled ? "bg-[#0284C7]" : "bg-stone-300 dark:bg-slate-700"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                        isEnabled ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          {permissionState === "denied" && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl p-2.5">
              Bildirim izni tarayıcıda engellenmiş görünüyor. Site ayarlarından bildirim iznini açıp tekrar deneyin.
            </p>
          )}

          {permissionState === "ios_pwa" && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-2.5">
              iPhone&apos;da anlık bildirim alabilmek için Safari&apos;de Paylaş butonuna basıp <strong>Ana Ekrana Ekle</strong> deyin ve uygulamayı ana ekrandan açarak buradan bildirimleri etkinleştirin.
            </p>
          )}

          {feedback && (
            <p
              className={`text-[11px] font-semibold rounded-xl p-2.5 border ${
                feedback.ok
                  ? "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                  : "bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
              }`}
            >
              {feedback.text}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
