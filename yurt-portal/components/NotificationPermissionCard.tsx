"use client";

import { useState, useEffect } from "react";
import { Role } from "../types";
import { isIosNonStandalone } from "../lib/firebaseClient";
import { registerDevicePushToken, deactivateCurrentPushToken } from "../lib/notifications";

interface NotificationPermissionCardProps {
  yurtId?: string;
  userRole: Role;
  userIdentifier: string;
  userName?: string;
  onStatusToast?: (message: string) => void;
}

export default function NotificationPermissionCard({
  yurtId,
  userRole,
  userIdentifier,
  userName,
  onStatusToast,
}: NotificationPermissionCardProps) {
  const [permissionState, setPermissionState] = useState<
    "checking" | "granted" | "default" | "denied" | "ios_pwa" | "unsupported"
  >("checking");
  const [hasSavedToken, setHasSavedToken] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (isIosNonStandalone()) {
      setPermissionState("ios_pwa");
      return;
    }

    if (!("Notification" in window) || !("serviceWorker" in navigator)) {
      setPermissionState("unsupported");
      return;
    }

    const saved = Boolean(localStorage.getItem("yurtify_fcm_token"));
    setHasSavedToken(saved);
    setPermissionState(Notification.permission);
  }, []);

  const handleEnable = async () => {
    setIsLoading(true);
    setFeedback(null);

    const res = await registerDevicePushToken({
      yurtId,
      userRole,
      userIdentifier,
      userName,
    });

    setIsLoading(false);
    setFeedback({ ok: res.ok, text: res.message });

    if (res.ok) {
      setPermissionState("granted");
      setHasSavedToken(true);
    } else if (typeof window !== "undefined" && "Notification" in window) {
      setPermissionState(Notification.permission);
    }

    if (onStatusToast) {
      onStatusToast(res.message);
    }
  };

  const handleDisable = async () => {
    setIsLoading(true);
    await deactivateCurrentPushToken();
    setHasSavedToken(false);
    setIsLoading(false);
    const msg = "Bu cihaz için bildirimler kapatıldı.";
    setFeedback({ ok: true, text: msg });
    if (onStatusToast) {
      onStatusToast(msg);
    }
  };

  return (
    <div className="bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-2xl sm:rounded-3xl p-4 sm:p-5 shadow-xs space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 bg-[#F1F5F9] dark:bg-[#0F172A] text-[#0284C7]">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
              />
            </svg>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-black text-[#0F172A] dark:text-[#F1F5F9]">
                Anlık Bildirimler
              </h3>
              {permissionState === "granted" && hasSavedToken && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
                  Aktif
                </span>
              )}
            </div>
            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
              Duyurular, arıza güncellemeleri ve çamaşırhane sırası bildirimleri alın.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {permissionState === "ios_pwa" ? (
            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl px-3 py-2">
              Paylaş &gt; Ana Ekrana Ekle gerekli
            </span>
          ) : permissionState === "unsupported" ? (
            <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 py-2">
              Desteklenmiyor
            </span>
          ) : permissionState === "granted" && hasSavedToken ? (
            <>
              <button
                type="button"
                disabled={isLoading}
                onClick={handleEnable}
                className="px-3.5 py-2 min-h-[44px] rounded-xl text-xs font-bold bg-[#F8FAFC] dark:bg-[#0F172A] hover:bg-[#F1F5F9] dark:hover:bg-slate-800 text-[#0F172A] dark:text-[#F1F5F9] border border-[#E2E8F0] dark:border-[#334155] transition-colors cursor-pointer disabled:opacity-60"
              >
                Yenile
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
  );
}
