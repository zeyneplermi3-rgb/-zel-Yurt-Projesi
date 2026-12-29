"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { getTabAuthHeaders, portalMutate, setTabAuthToken } from "../lib/portalClient";
import { createClient as createSupabaseBrowserClient } from "../lib/supabaseClient";

import type {
  Role,
  CurrentUser,
  Yurt,
  Student,
  Room,
  MaintenanceTicket,
  Announcement,
  LaundrySlot,
  LaundryMachine,
  MealAttendanceRecord,
  MealRatingRecord,
  KitchenStockItem,
  StockCategory,
  StockUnit,
} from "../types";
import { defaultDailyMenu } from "../lib/initialData";
import { DEFAULT_KITCHEN_STOCK_ITEMS } from "../lib/defaultKitchenStock";
import {
  getTodayDateKey,
  getMsUntilMidnight,
  getResetDailyMenu,
  formatTurkishDate,
  DailyMenuType,
} from "../lib/menuUtils";
import {
  getDynamicSlotStatus,
  syncSlotsWithCurrentTime,
  parseSlotMinutes,
  normalizeDateStr,
  cleanMachineName,
  resolveMachineName,
} from "../lib/laundryUtils";
import AddYurtModal from "../components/modals/AddYurtModal";
import EditYurtModal from "../components/modals/EditYurtModal";
import { AddRoomModal, EditRoomModal } from "../components/modals/RoomModals";
import {
  AddStudentModal,
  EditStudentModal,
  StudentDetailModal,
  SetCapacityModal,
  NewStudentData,
} from "../components/modals/StudentModals";
import {
  AddMaintenanceModal,
  AddAnnouncementModal,
} from "../components/modals/MaintenanceAnnouncementModals";
import {
  AddLaundryModal,
  ManageMachinesModal,
} from "../components/modals/LaundryModals";
import StudentPortalView, { StudentTab } from "../components/student/StudentPortalView";
import MenuTimePickerModal from "../components/modals/MenuTimePickerModal";
import { trackGAEvent, trackGAPageView, recordUserActivity } from "../lib/analytics";
import GoogleAnalyticsLivePanel from "../components/GoogleAnalyticsLivePanel";
import SuperAdminAnalyticsView from "../components/superadmin/SuperAdminAnalyticsView";
import KitchenAiPlanner from "../components/manager/KitchenAiPlanner";
import PastMenusPanel from "../components/manager/PastMenusPanel";
import NotificationPermissionCard from "../components/NotificationPermissionCard";
import { subscribeForegroundMessages } from "../lib/firebaseClient";
import {
  deactivateCurrentPushToken,
  getNotificationPreferences,
  NotificationCategory,
  sendPushNotification,
} from "../lib/notifications";

type ManagerTabKey = "anasayfa" | "odalar" | "yemekhane" | "camasirhane" | "arizalar" | "duyurular" | "ayarlar";

interface DbYurtRow {
  id: string;
  ad: string;
  sehir: string;
  ilce: string;
  adres?: string | null;
  kapasite?: number | null;
  mevcut_ogrenci?: number | null;
  yetkili_ad?: string | null;
  yetkili_eposta?: string | null;
  durum?: "aktif" | "askida" | "deneme" | null;
  yurt_turu?: string | null;
  created_at?: string | null;
  admin_kullanici_adi?: string | null;
  admin_sifre?: string | null;
  gecici_sifre_mi?: boolean | null;
  gecici_sifre_son_kullanma?: string | null;
  camasirhane_gunluk_limit?: number | null;
  camasirhane_yurt_gunluk_limit?: number | null;
  yemek_katilim_aktif?: boolean | null;
  yemek_degerlendirme_aktif?: boolean | null;
}

interface DbStudentRow {
  id: string;
  ad_soyad: string;
  eposta?: string | null;
  kullanici_adi?: string | null;
  sifre?: string | null;
  gecici_sifre_mi?: boolean | null;
  gecici_sifre_son_kullanma?: string | null;
  oda_no?: string | null;
  yatak_no?: string | null;
  kayit_tarihi?: string | null;
  yurt_id?: string;
}

interface DbRoomRow {
  id: string;
  oda_no: string;
  blok?: string | null;
  kat?: number | null;
  kapasite?: number | null;
  dolu_yatak?: number | null;
  oda_tipi?: string | null;
  durum?: "Aktif" | "Bakımda" | null;
  yurt_id?: string;
}

interface DbMaintenanceRow {
  id: string;
  oda_no: string;
  baslik: string;
  kategori: MaintenanceTicket["kategori"];
  oncelik: MaintenanceTicket["oncelik"];
  durum?: string | null;
  memnuniyet?: "evet" | "hayir" | null;
  bildiren?: string | null;
  tarih?: string | null;
  created_at?: string | null;
  yurt_id?: string;
}

interface DbAnnouncementRow {
  id: string;
  baslik: string;
  icerik: string;
  tarih?: string | null;
  created_at?: string | null;
  yurt_id?: string;
}

interface DbLaundryMachineRow {
  id: string;
  name?: string | null;
  tip: string;
  tur?: "yikama" | "kurutma" | null;
  kapasite_kg?: number | null;
  yurt_id?: string;
}

interface DbLaundrySlotRow {
  id: string;
  ogrenci_ad: string;
  oda_no: string;
  makine_no: string;
  tarih: string;
  saat_araligi: string;
  program: LaundrySlot["program"];
  durum: LaundrySlot["durum"];
  not_bilgisi?: string | null;
  yurt_id?: string;
}

interface DbMealAttendanceRow {
  id: string;
  student_key: string;
  student_name: string;
  date: string;
  meal_type?: string | null;
  status: string;
  updated_at: string;
}

interface DbKitchenStockRow {
  id: string;
  yurt_id?: string | null;
  malzeme_adi: string;
  kategori: string;
  miktar: number | string;
  birim: string;
  kritik_esik: number | string;
  birim_fiyat: number | string;
  son_guncelleme?: string | null;
}

function getNowTimestamp(): number {
  return Date.now();
}

function createSessionToken(): string {
  return typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `sess_${Date.now()}`;
}

function createEntityId(prefix: string, withRandomSuffix = false): string {
  const base = `${prefix}-${Date.now()}`;
  return withRandomSuffix ? `${base}-${Math.random().toString(36).substring(2, 7)}` : base;
}

function broadcastPortalSync(yurtId?: string) {
  if (typeof window === "undefined") return;
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel("yurtify_portal_sync");
      ch.postMessage({ yurtId: yurtId || "", ts: Date.now() });
      ch.close();
    }
  } catch {
    // Tarayıcı BroadcastChannel desteklemiyorsa sessizce geç
  }
}

function persistSession(userObj: CurrentUser, persistToLocal?: boolean) {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(userObj);
  sessionStorage.setItem("yurtify_session", serialized);
  const shouldPersist =
    persistToLocal !== undefined
      ? persistToLocal
      : Boolean(userObj?.rememberMe || localStorage.getItem("yurtify_session"));
  if (shouldPersist) {
    localStorage.setItem("yurtify_session", serialized);
  } else {
    localStorage.removeItem("yurtify_session");
  }
}

export default function Home() {
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);

  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [isSplashMounted, setIsSplashMounted] = useState<boolean>(true);
  const [splashFading, setSplashFading] = useState<boolean>(false);

  useEffect(() => {
    if (!isAuthChecking && isSplashMounted) {
      const timer = setTimeout(() => {
        setSplashFading(true);
      }, 50);

      const unmountTimer = setTimeout(() => {
        setIsSplashMounted(false);
      }, 350);

      return () => {
        clearTimeout(timer);
        clearTimeout(unmountTimer);
      };
    }
  }, [isAuthChecking, isSplashMounted]);

  // Sayfa yuklenirken oturum kontrolunun takilmamasi icin guvenlik zamanlayicisi (1.5 sn)
  useEffect(() => {
    const fallbackTimer = setTimeout(() => {
      setIsAuthChecking(false);
    }, 1500);
    return () => clearTimeout(fallbackTimer);
  }, []);

  const [activeRole, setActiveRole] = useState<Role>("ogrenci");
  const [isSuperAdminLogin, setIsSuperAdminLogin] = useState<boolean>(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [isLoading, setIsLoading] = useState(false);

  // Beni Hatırla: Kayıtlı kullanıcı adı, rol ve tercihi geri yükle
  useEffect(() => {
    if (typeof window === "undefined") return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const searchParams = new URLSearchParams(window.location.search);
      const roleParam = searchParams.get("role");
      const hasExplicitUrlRole =
        roleParam === "superadmin" ||
        searchParams.get("superadmin") === "true" ||
        roleParam === "yonetici" ||
        roleParam === "ogrenci";

      const savedRememberRaw = localStorage.getItem("yurtify_remember_me");
      const savedRemember = savedRememberRaw !== "false";
      setRememberMe(savedRemember);

      if (savedRemember) {
        const savedRole = localStorage.getItem("yurtify_remembered_role") as Role;
        const targetRole: Role =
          roleParam === "superadmin" || searchParams.get("superadmin") === "true"
            ? "superadmin"
            : roleParam === "yonetici"
              ? "yonetici"
              : roleParam === "ogrenci"
                ? "ogrenci"
                : savedRole === "ogrenci" || savedRole === "yonetici" || savedRole === "superadmin"
                  ? savedRole
                  : "ogrenci";

        if (!hasExplicitUrlRole && savedRole && (savedRole === "ogrenci" || savedRole === "yonetici" || savedRole === "superadmin")) {
          setActiveRole(savedRole);
          if (savedRole === "superadmin") {
            setIsSuperAdminLogin(true);
          }
        }

        const roleUser = localStorage.getItem(`yurtify_remembered_username_${targetRole}`);
        const fallbackUser =
          !hasExplicitUrlRole || targetRole === savedRole
            ? localStorage.getItem("yurtify_remembered_username")
            : null;
        const restoredUser = roleUser || fallbackUser;
        if (restoredUser) {
          setUsername(restoredUser);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Süper Admin URL parametresi kontrolü (?role=superadmin veya ?superadmin=true)
  useEffect(() => {
    const checkRoleParam = () => {
      if (typeof window !== "undefined") {
        const searchParams = new URLSearchParams(window.location.search);
        const roleParam = searchParams.get("role");
        const isSuper = roleParam === "superadmin" || searchParams.get("superadmin") === "true";
        if (isSuper) {
          setIsSuperAdminLogin(true);
          setActiveRole("superadmin");
        } else if (roleParam === "yonetici") {
          setIsSuperAdminLogin(false);
          setActiveRole("yonetici");
        } else if (roleParam === "ogrenci") {
          setIsSuperAdminLogin(false);
          setActiveRole("ogrenci");
        }
      }
    };
    queueMicrotask(checkRoleParam);
    window.addEventListener("popstate", checkRoleParam);
    return () => window.removeEventListener("popstate", checkRoleParam);
  }, []);

  // Eski/silinmiş yerel arıza önbelleğini temizleme
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        ["yurtify_maintenance", "yurtify_af81f031-1988-401e-84af-42ac75b4d409_maintenance"].forEach((key) => {
          const raw = localStorage.getItem(key);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              const cleaned = parsed.filter(
                (t: Partial<MaintenanceTicket>) => t.id !== "mnt-1793774973088" && !t.baslik?.includes("lavabo")
              );
              localStorage.setItem(key, JSON.stringify(cleaned));
            }
          }
        });
      } catch { }
    }
  }, []);

  // Tema State'leri (Kullanıcı Seçimi: light | dark | system, Efektif Görünüm: light | dark)
  const [themeMode, setThemeMode] = useState<"light" | "dark" | "system">("system");
  const [theme, setTheme] = useState<"light" | "dark">("light");

  const getSystemTheme = (): "light" | "dark" => {
    if (typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
    return "light";
  };

  const applyDomTheme = useCallback((effectiveTheme: "light" | "dark") => {
    setTheme(effectiveTheme);
    if (typeof document !== "undefined") {
      if (effectiveTheme === "dark") {
        document.documentElement.classList.add("dark");
      } else {
        document.documentElement.classList.remove("dark");
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const savedMode = (localStorage.getItem("yurtify_theme_mode") || localStorage.getItem("yurtify_theme")) as "light" | "dark" | "system" | null;
        const initialMode: "light" | "dark" | "system" =
          savedMode === "dark" || savedMode === "light" || savedMode === "system" ? savedMode : "system";
        setThemeMode(initialMode);

        const resolved = initialMode === "system" ? getSystemTheme() : initialMode;
        applyDomTheme(resolved);
      } catch {
        applyDomTheme("light");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [applyDomTheme]);

  // Sistem teması değişikliklerini anlık dinleme (OS karanlık/aydınlık mod değişirse)
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = (e: MediaQueryListEvent) => {
      if (themeMode === "system") {
        applyDomTheme(e.matches ? "dark" : "light");
      }
    };
    try {
      mediaQuery.addEventListener("change", handleChange);
      return () => mediaQuery.removeEventListener("change", handleChange);
    } catch {
      mediaQuery.addListener(handleChange);
      return () => mediaQuery.removeListener(handleChange);
    }
  }, [themeMode, applyDomTheme]);

  const selectTheme = (selectedMode: "light" | "dark" | "system") => {
    setThemeMode(selectedMode);
    try {
      localStorage.setItem("yurtify_theme_mode", selectedMode);
      localStorage.setItem("yurtify_theme", selectedMode);
    } catch {
      // localStorage güvenliği
    }

    const resolved = selectedMode === "system" ? getSystemTheme() : selectedMode;
    trackGAEvent("theme_toggle", { selected_mode: selectedMode, resolved_theme: resolved });

    const applyThemeChange = () => {
      applyDomTheme(resolved);
    };

    if (typeof document !== "undefined") {
      document.documentElement.classList.add("theme-switching");

      if (typeof document.startViewTransition === "function") {
        try {
          const transition = document.startViewTransition(() => {
            applyThemeChange();
          });
          transition.finished.finally(() => {
            document.documentElement.classList.remove("theme-switching");
          });
        } catch {
          applyThemeChange();
          document.documentElement.classList.remove("theme-switching");
        }
      } else {
        applyThemeChange();
        setTimeout(() => {
          if (typeof document !== "undefined") {
            document.documentElement.classList.remove("theme-switching");
          }
        }, 50);
      }
    } else {
      applyThemeChange();
    }
  };

  const toggleTheme = () => {
    const nextMode = theme === "dark" ? "light" : "dark";
    selectTheme(nextMode);
  };

  // Realtime Durumu
  const [realtimeActive, setRealtimeActive] = useState<boolean>(false);

  // Yurtlar: Yalnızca veritabanındaki gerçek verileri tutar (başlangıçta boştur)
  const [yurtlar, setYurtlar] = useState<Yurt[]>([]);

  // ==========================================
  // SÜPER ADMİN PANELİ STATE
  // ==========================================
  const [superadminSubTab, setSuperadminSubTab] = useState<"yurtlar" | "analitik">("yurtlar");

  // ==========================================
  // YÖNETİCİ PANELİ STATE & VERİLERİ
  // ==========================================
  const [managerTab, setManagerTab] = useState<ManagerTabKey>("anasayfa");
  const [studentTab, setStudentTab] = useState<StudentTab>("anasayfa");

  // Ayarlar Sekmesi Genişletilebilir Bölüm Butonları State'i
  const [openSettingsSections, setOpenSettingsSections] = useState<Record<string, boolean>>({
    bilgiler: false,
    guvenlik: false,
    kurallar: false,
    ogrenciler: false,
    yemekhane: false,
    camasirhane: false,
    tema: false,
  });

  const toggleSettingsSection = (
    sectionKey: "ogrenciler" | "bilgiler" | "guvenlik" | "kurallar" | "yemekhane" | "camasirhane" | "yurt" | "tema"
  ) => {
    setOpenSettingsSections((prev) => ({
      ...prev,
      [sectionKey]: !prev[sectionKey],
    }));
  };

  // Google Analytics 4 Sayfa / Sekme Değişimi Canlı İzleme
  useEffect(() => {
    if (currentUser?.role === "yonetici") {
      trackGAPageView(`/yonetici/${managerTab}`, `Yönetici Paneli - ${managerTab}`);
    }
  }, [managerTab, currentUser?.role]);

  useEffect(() => {
    if (currentUser?.role === "ogrenci") {
      trackGAPageView(`/ogrenci/${studentTab}`, `Öğrenci Portalı - ${studentTab}`);
    }
  }, [studentTab, currentUser?.role]);

  const [students, setStudents] = useState<Student[]>([]);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [maintenanceTickets, setMaintenanceTickets] = useState<MaintenanceTicket[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);

  // Filtreler & Modallar
  const [studentSearch, setStudentSearch] = useState("");
  const [isAddStudentModalOpen, setIsAddStudentModalOpen] = useState(false);
  const [isCapacityModalOpen, setIsCapacityModalOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [selectedStudentForDetail, setSelectedStudentForDetail] = useState<Student | null>(null);

  // Oda Ekleme & Düzenleme State'leri
  const [isAddRoomModalOpen, setIsAddRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [newRoom, setNewRoom] = useState({
    odaNo: "",
    blok: "A Blok",
    kat: 1,
    kapasite: 3,
    odaTipi: "Standart Balkonlu",
  });

  // Çamaşırhane Sırası & Takvim State'leri
  const [laundrySlots, setLaundrySlots] = useState<LaundrySlot[]>([]);
  const [laundryMachines, setLaundryMachines] = useState<LaundryMachine[]>([]);
  const [laundryNow, setLaundryNow] = useState<Date | undefined>(undefined);

  useEffect(() => {
    const timer = setInterval(() => {
      setLaundryNow(new Date());
    }, 15000);
    return () => clearInterval(timer);
  }, []);

  // Tüm çamaşırhane randevularının canlı saate göre anlık dinamik durumları
  const liveLaundrySlots = useMemo(() => {
    return laundrySlots.map((slot) => {
      const dynamicStatus = slot.durum === "İptal" ? "İptal" : getDynamicSlotStatus(slot, laundryNow);
      return {
        ...slot,
        makineNo: resolveMachineName(slot.makineNo, laundryMachines),
        durum: dynamicStatus,
      };
    });
  }, [laundrySlots, laundryNow, laundryMachines]);
  const [selectedLaundryDate, setSelectedLaundryDate] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  });
  const [laundryViewYear, setLaundryViewYear] = useState<number>(() => new Date().getFullYear());
  const [laundryViewMonth, setLaundryViewMonth] = useState<number>(() => new Date().getMonth());
  const [laundryCalendarView, setLaundryCalendarView] = useState<"month" | "day">("month");
  const [laundryMachineFilter, setLaundryMachineFilter] = useState<string>("all");
  const [laundryListStatusFilter, setLaundryListStatusFilter] = useState<"all" | "Yıkanıyor" | "Sırada" | "Tamamlandı" | "İptal">("all");
  const [isAddLaundryModalOpen, setIsAddLaundryModalOpen] = useState(false);
  const [newLaundry, setNewLaundry] = useState<{
    ogrenciAd: string;
    odaNo: string;
    makineNo: string;
    tarih: string;
    saatAraligi: string;
    program?: "Renkli & Karışık" | "Beyazlar & Pamuklu" | "Hızlı Yıkama (30 dk)" | "Kurutma & Havalandırma";
    durum: "Yıkanıyor" | "Sırada" | "Tamamlandı";
    not: string;
  }>({
    ogrenciAd: "",
    odaNo: "",
    makineNo: "Makine 1 (A-1)",
    tarih: "",
    saatAraligi: "09:00 - 10:30",
    program: "Renkli & Karışık",
    durum: "Sırada",
    not: "",
  });

  const [isManageMachinesModalOpen, setIsManageMachinesModalOpen] = useState(false);
  const [dailyLaundryLimit, setDailyLaundryLimit] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("yurtify_laundry_daily_limit");
      if (saved !== null) {
        return Number(saved);
      }
    }
    return 2;
  });

  const handleSetDailyLaundryLimit = (limit: number) => {
    const newLimit = Math.max(0, limit);
    setDailyLaundryLimit(newLimit);
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_laundry_daily_limit", String(newLimit));
      try {
        const saved = localStorage.getItem("yurtify_settings");
        const existing = saved ? JSON.parse(saved) : {};
        localStorage.setItem(
          "yurtify_settings",
          JSON.stringify({
            ...existing,
            ...yurtSettings,
            camasirhaneGunlukLimit: newLimit,
          })
        );
      } catch { }
    }
    setYurtSettings((prev) => ({
      ...prev,
      camasirhaneGunlukLimit: newLimit,
    }));
    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    void portalMutate("yurt_update_limits", {
      yurtId: targetYurtId,
      camasirhane_gunluk_limit: newLimit,
    }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Limit güncellenemedi.");
    });
  };

  const [dailyDormLaundryLimit, setDailyDormLaundryLimit] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("yurtify_laundry_dorm_daily_limit");
      if (saved !== null) {
        return Number(saved);
      }
    }
    return 25;
  });

  const handleSetDailyDormLaundryLimit = (limit: number) => {
    const newLimit = Math.max(0, limit);
    setDailyDormLaundryLimit(newLimit);
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_laundry_dorm_daily_limit", String(newLimit));
      try {
        const saved = localStorage.getItem("yurtify_settings");
        const existing = saved ? JSON.parse(saved) : {};
        localStorage.setItem(
          "yurtify_settings",
          JSON.stringify({
            ...existing,
            ...yurtSettings,
            camasirhaneYurtGunlukLimit: newLimit,
          })
        );
      } catch { }
    }
    setYurtSettings((prev) => ({
      ...prev,
      camasirhaneYurtGunlukLimit: newLimit,
    }));
    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    void portalMutate("yurt_update_limits", {
      yurtId: targetYurtId,
      camasirhane_yurt_gunluk_limit: newLimit,
    }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Yurt limiti güncellenemedi.");
    });
  };

  const [laundryLimitSaved, setLaundryLimitSaved] = useState(false);

  const handleSaveLaundryLimits = () => {
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_laundry_daily_limit", String(dailyLaundryLimit));
      localStorage.setItem("yurtify_laundry_dorm_daily_limit", String(dailyDormLaundryLimit));
      try {
        const saved = localStorage.getItem("yurtify_settings");
        const existing = saved ? JSON.parse(saved) : {};
        const merged = {
          ...existing,
          ...yurtSettings,
          camasirhaneGunlukLimit: dailyLaundryLimit,
          camasirhaneYurtGunlukLimit: dailyDormLaundryLimit,
        };
        localStorage.setItem("yurtify_settings", JSON.stringify(merged));
        setYurtSettings(merged);
      } catch { }
    }
    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id;
    if (targetYurtId) {
      void portalMutate("yurt_update_limits", {
        yurtId: targetYurtId,
        camasirhane_gunluk_limit: dailyLaundryLimit,
        camasirhane_yurt_gunluk_limit: dailyDormLaundryLimit,
      }).then((res) => {
        if (res.ok) broadcastPortalSync(targetYurtId);
        else showToast(res.error || "Çamaşırhane limitleri kaydedilemedi.");
      });
    }
    setLaundryLimitSaved(true);
    setTimeout(() => {
      setLaundryLimitSaved(false);
    }, 2500);
  };
  const [settingsLaundryScope, setSettingsLaundryScope] = useState<"kisi" | "yurt">("kisi");
  const [newCustomMachine, setNewCustomMachine] = useState<{
    name: string;
    tur: "yikama" | "kurutma";
    kapasiteKg?: string | number;
    blok?: string;
  }>({
    name: "",
    tur: "yikama",
    kapasiteKg: "",
    blok: "",
  });

  const [isAddMaintenanceModalOpen, setIsAddMaintenanceModalOpen] = useState(false);
  const [isAddAnnouncementModalOpen, setIsAddAnnouncementModalOpen] = useState(false);
  const [editingAnnouncementId, setEditingAnnouncementId] = useState<string | null>(null);

  // Form State'leri
  const [newStudent, setNewStudent] = useState<NewStudentData>({
    adSoyad: "",
    kullaniciAdi: "",
    eposta: "",
    odaNo: "101",
    yatakNo: "1",
  });

  const [newMaintenance, setNewMaintenance] = useState({
    odaNo: "101",
    baslik: "",
    kategori: "Tesisat" as "Tesisat" | "Elektrik" | "İnternet" | "Mobilya" | "Diğer",
    oncelik: "Orta" as "Düşük" | "Orta" | "Acil",
    bildiren: "Öğrenci",
  });

  const [newAnnouncement, setNewAnnouncement] = useState<{
    baslik: string;
    icerik: string;
  }>({
    baslik: "",
    icerik: "",
  });

  // Yemekhane Menüsü (Yönetici öğünler, saat tarifeleri ve kalori gösterimini seçebilir)
  const [dailyMenu, setDailyMenu] = useState<DailyMenuType>(defaultDailyMenu);
  const [pastMenusRefreshKey, setPastMenusRefreshKey] = useState<number>(0);
  const [isCalculatingCalories, setIsCalculatingCalories] = useState(false);
  const autoCalorieTimersRef = useRef<{
    kahvalti?: ReturnType<typeof setTimeout>;
    aksam?: ReturnType<typeof setTimeout>;
  }>({});

  // Günlük Yemek Katılım Bildirimi State'i (Öğrenci Kahvaltı / Akşam Varım - Yokum tercihleri)
  const [mealAttendance, setMealAttendance] = useState<MealAttendanceRecord[]>([]);
  const [isAttendanceListOpen, setIsAttendanceListOpen] = useState(false);
  const [attendanceMealFilter, setAttendanceMealFilter] = useState<"kahvalti" | "aksam">("aksam");

  // Günlük Yemek Menüsü Değerlendirme & Yorum State'i (Öğrenci 1-5 Yıldız ve Geri Bildirimleri)
  const [mealRatings, setMealRatings] = useState<MealRatingRecord[]>([]);

  // Mutfak Stok Envanteri State'i (Yapay Zeka Menü & Maliyet Planlayıcı)
  const [kitchenStock, setKitchenStock] = useState<KitchenStockItem[]>([]);

  // Günün yemek katılım hesaplamaları (Müdürün öğün bazlı göreceği sayılar)
  const todayMealDateKey = getTodayDateKey();
  const todayAllMealAttendance = useMemo(() => {
    return mealAttendance.filter((a) => a.date === todayMealDateKey);
  }, [mealAttendance, todayMealDateKey]);

  const effectiveManagerAttendanceMeal: "kahvalti" | "aksam" =
    dailyMenu.gorunumModu === "tek" ? dailyMenu.aktifOgun : attendanceMealFilter;

  const todayKahvaltiVarCount = useMemo(() => {
    return todayAllMealAttendance.filter(
      (a) => a.mealType === "kahvalti" && a.status === "var"
    ).length;
  }, [todayAllMealAttendance]);

  const todayAksamVarCount = useMemo(() => {
    return todayAllMealAttendance.filter(
      (a) => (a.mealType || "aksam") === "aksam" && a.status === "var"
    ).length;
  }, [todayAllMealAttendance]);

  const todayMealAttendance = useMemo(() => {
    return todayAllMealAttendance.filter(
      (a) => (a.mealType || "aksam") === effectiveManagerAttendanceMeal
    );
  }, [todayAllMealAttendance, effectiveManagerAttendanceMeal]);

  const attendingCount = useMemo(() => {
    return todayMealAttendance.filter((a) => a.status === "var").length;
  }, [todayMealAttendance]);

  const notAttendingCount = useMemo(() => {
    return todayMealAttendance.filter((a) => a.status === "yok").length;
  }, [todayMealAttendance]);

  // Zaman Seçici (Time Range Wheel Picker) Modalı State'i
  const [timePickerModal, setTimePickerModal] = useState<{
    isOpen: boolean;
    tip: "haftaici" | "haftasonu" | "ozelgun";
    field: "kahvalti" | "aksam";
    title: string;
    startHour: number;
    startMinute: number;
    endHour: number;
    endMinute: number;
  }>({
    isOpen: false,
    tip: "haftaici",
    field: "kahvalti",
    title: "",
    startHour: 7,
    startMinute: 30,
    endHour: 10,
    endMinute: 0,
  });

  // Metin alanlarının (textarea) içeriğe göre dinamik ve otomatik büyümesi
  useEffect(() => {
    const supportsFieldSizing =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("field-sizing", "content");

    if (supportsFieldSizing) return;

    const autoResize = (el: HTMLTextAreaElement) => {
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 480)}px`;
    };

    const handleInput = (e: Event) => {
      const target = e.target;
      if (target instanceof HTMLTextAreaElement) {
        autoResize(target);
      }
    };

    document.addEventListener("input", handleInput);

    const resizeAll = () => {
      document.querySelectorAll("textarea").forEach((ta) => autoResize(ta));
    };

    resizeAll();
    const timer = setTimeout(resizeAll, 100);

    return () => {
      document.removeEventListener("input", handleInput);
      clearTimeout(timer);
    };
  }, [dailyMenu, isAddAnnouncementModalOpen, isAddMaintenanceModalOpen]);

  // Yurt Bilgileri ve Ayarları (Yönetici doğrudan değiştirebilir)
  const [yurtSettings, setYurtSettings] = useState<{
    ad: string;
    sehir: string;
    ilce: string;
    adres: string;
    yetkiliAd: string;
    kapasite: number | string;
    sonGirisHaftaIci: string;
    sonGirisHaftaSonu: string;
    ilkCikisHaftaIci: string;
    ilkCikisHaftaSonu: string;
    adminKullaniciAdi?: string;
    adminEposta?: string;
    adminSifre?: string;
    superadminKullaniciAdi?: string;
    superadminEposta?: string;
    adminGirisAktif?: boolean;
    hizliGirisIzin?: boolean;
    guvenliOturum?: boolean;
    camasirhaneGunlukLimit?: number;
    camasirhaneYurtGunlukLimit?: number;
    yemekKatilimAktif?: boolean;
    yemekDegerlendirmeAktif?: boolean;
  }>({
    ad: "Karahan Yükseköğrenim Kız Öğrenci Yurdu",
    sehir: "Ankara",
    ilce: "Yenimahalle",
    adres: "",
    yetkiliAd: "Aybuke Karahan",
    kapasite: 30,
    sonGirisHaftaIci: "23:00",
    sonGirisHaftaSonu: "23:45",
    ilkCikisHaftaIci: "06:00",
    ilkCikisHaftaSonu: "06:30",
    adminKullaniciAdi: "mudur",
    adminEposta: "mudur@gmail.com",
    adminSifre: "",
    superadminKullaniciAdi: "superadmin",
    superadminEposta: "superadmin@yurtify.com",
    adminGirisAktif: true,
    hizliGirisIzin: false,
    guvenliOturum: true,
    camasirhaneGunlukLimit: 2,
    camasirhaneYurtGunlukLimit: 6,
    yemekKatilimAktif: true,
    yemekDegerlendirmeAktif: true,
  });

  const [adminPasswordForm, setAdminPasswordForm] = useState({
    mevcutSifre: "",
    yeniSifre: "",
    yeniSifreTekrar: "",
  });
  const [adminAuthStatus, setAdminAuthStatus] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [adminAuthSaved, setAdminAuthSaved] = useState(false);
  const [showAdminPassword, setShowAdminPassword] = useState<boolean>(false);

  const [failedLoginAttempts, setFailedLoginAttempts] = useState(0);
  const [lockoutUntil, setLockoutUntil] = useState<number | null>(null);

  // Şifremi Unuttum Modal State'leri
  const [isForgotPasswordOpen, setIsForgotPasswordOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotError, setForgotError] = useState("");
  const [forgotSuccess, setForgotSuccess] = useState("");
  const [isForgotSubmitting, setIsForgotSubmitting] = useState(false);
  const [forgotCooldownSec, setForgotCooldownSec] = useState(0);

  // Yönetici Geçici Şifre Zorunlu Değiştirme Modal State'leri
  const [managerForcedNewPass, setManagerForcedNewPass] = useState("");
  const [managerForcedConfirmPass, setManagerForcedConfirmPass] = useState("");
  const [managerForcedError, setManagerForcedError] = useState("");
  const [isManagerForcedUpdating, setIsManagerForcedUpdating] = useState(false);

  useEffect(() => {
    if (forgotCooldownSec <= 0) return;
    const timer = setTimeout(() => {
      setForgotCooldownSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearTimeout(timer);
  }, [forgotCooldownSec]);


  const [searchTerm, setSearchTerm] = useState("");
  const [cityFilter, setCityFilter] = useState("all");
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingYurt, setEditingYurt] = useState<Yurt | null>(null);

  const [newYurt, setNewYurt] = useState({
    ad: "",
    sehir: "İstanbul",
    ilce: "",
    adres: "",
    kapasite: 200,
    yetkiliAd: "",
    yetkiliEposta: "",
    yurtTuru: "Kız Öğrenci Yurdu",
  });

  // Bildirim Yardımcısı (Kullanıcı talebi doğrultusunda üstteki kutucuk kaldırıldı)
  const showToast = (msg?: string) => {
    void msg;
  };
  const [foregroundPush, setForegroundPush] = useState<{ title: string; body: string } | null>(null);

  useEffect(() => {
    if (!currentUser) return;
    let unsubscribe: (() => void) | undefined;
    let cancelled = false;

    subscribeForegroundMessages((payload) => {
      if (cancelled) return;
      const category = payload?.data?.category as NotificationCategory | undefined;
      if (category) {
        const prefs = getNotificationPreferences();
        if (prefs[category] === false) return;
      }
      const title = payload?.notification?.title || payload?.data?.title || "Yurtify";
      const body = payload?.notification?.body || payload?.data?.body || "Yeni bir bildiriminiz var.";
      setForegroundPush({ title, body });
    }).then((unsub) => {
      if (cancelled) {
        unsub();
      } else {
        unsubscribe = unsub;
      }
    });

    return () => {
      cancelled = true;
      if (unsubscribe) unsubscribe();
    };
  }, [currentUser]);

  useEffect(() => {
    if (!foregroundPush) return;
    const timer = setTimeout(() => setForegroundPush(null), 6000);
    return () => clearTimeout(timer);
  }, [foregroundPush]);

  // ========================================================
  // ========================================================
  // 1. SUPABASE REALTIME & VERİTABANI YÖNETİMİ
  // ========================================================

  const selectedYurtIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    selectedYurtIdRef.current = currentUser?.selectedYurtId;
  }, [currentUser?.selectedYurtId]);

  const currentUserRef = useRef<CurrentUser | null>(null);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const yurtlarRefIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    yurtlarRefIdRef.current = yurtlar[0]?.id;
  }, [yurtlar]);

  // Veritabanından doğrudan ve anlık veri çekme fonksiyonu (Tüm Tablolar - Multi-Tenant İzolasyonlu)
  const fetchDbData = useCallback(async (forcedYurtId?: string) => {
    try {
      const targetParam = forcedYurtId || selectedYurtIdRef.current || "";
      const query = targetParam ? `?yurtId=${encodeURIComponent(targetParam)}` : "";
      const res = await fetch(`/api/portal/data${query}`, {
        credentials: "include",
        cache: "no-store",
        headers: {
          ...getTabAuthHeaders(),
        },
      });
      if (res.status === 401 || res.status === 403) {
        return;
      }
      if (!res.ok) {
        console.warn("Sunucu veri çekme uyarısı:", res.status);
        return;
      }

      const payload = (await res.json()) as {
        ok?: boolean;
        curYurtId?: string;
        yurtlar?: DbYurtRow[];
        students?: DbStudentRow[];
        rooms?: DbRoomRow[];
        maintenanceTickets?: DbMaintenanceRow[];
        announcements?: DbAnnouncementRow[];
        laundryMachines?: DbLaundryMachineRow[];
        laundrySlots?: DbLaundrySlotRow[];
        menuRows?: Array<{
          id: string;
          tarih?: string;
          gorunum_modu?: string;
          aktif_ogun?: string;
          kalori_goster?: boolean;
          gun_tipi?: string;
          saatler?: DailyMenuType["saatler"] & { ratings?: MealRatingRecord[] };
          kahvalti_menu?: string;
          kahvalti_saat?: string;
          kahvalti_kalori?: string;
          aksam_menu?: string;
          aksam_saat?: string;
          aksam_kalori?: string;
        }>;
        mealAttendance?: DbMealAttendanceRow[];
        kitchenStock?: DbKitchenStockRow[];
      };

      if (!payload?.ok) return;

      const typedYurtRows = (payload.yurtlar || []) as DbYurtRow[];
      const currentYurtList: Yurt[] = typedYurtRows.map((d) => ({
        id: d.id,
        ad: d.ad,
        sehir: d.sehir,
        ilce: d.ilce,
        adres: d.adres || "",
        kapasite: d.kapasite || 100,
        mevcutOgrenci: d.mevcut_ogrenci ?? 0,
        yetkiliAd: d.yetkili_ad || "Yetkili",
        yetkiliEposta: d.yetkili_eposta || "",
        durum: d.durum || "aktif",
        yurtTuru: d.yurt_turu || "Kız Öğrenci Yurdu",
        kayitTarihi: new Date(d.created_at || Date.now()).toLocaleDateString("tr-TR"),
        admin_kullanici_adi: d.admin_kullanici_adi || "",
        admin_sifre: d.admin_sifre || "",
        geciciSifreMi: d.gecici_sifre_mi ?? false,
        geciciSifreSonKullanma: d.gecici_sifre_son_kullanma ?? null,
      }));
      setYurtlar(currentYurtList);
      if (typeof window !== "undefined") {
        localStorage.setItem("yurtify_yurtlar", JSON.stringify(currentYurtList));
      }

      const curYurtId = payload.curYurtId || forcedYurtId || selectedYurtIdRef.current || currentYurtList[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
      const rawCurYurt: Partial<DbYurtRow> = typedYurtRows.find((y) => y.id === curYurtId) || typedYurtRows[0] || {};
      const curYurtObj = currentYurtList.find((y) => y.id === curYurtId) || currentYurtList[0];

      if (curYurtObj) {
        setYurtSettings((prev) => {
          const syncedSettings = {
            ...prev,
            ad: curYurtObj.ad || prev.ad,
            yetkiliAd: curYurtObj.yetkiliAd || prev.yetkiliAd,
            kapasite: curYurtObj.kapasite || prev.kapasite,
            sehir: curYurtObj.sehir || prev.sehir,
            ilce: curYurtObj.ilce || prev.ilce,
            adres: curYurtObj.adres || prev.adres,
            adminEposta: rawCurYurt.yetkili_eposta || prev.adminEposta,
            adminKullaniciAdi: rawCurYurt.admin_kullanici_adi || rawCurYurt.yetkili_eposta || prev.adminKullaniciAdi,
            adminSifre: rawCurYurt.admin_sifre || prev.adminSifre,
            camasirhaneGunlukLimit: rawCurYurt.camasirhane_gunluk_limit ?? prev.camasirhaneGunlukLimit,
            camasirhaneYurtGunlukLimit: rawCurYurt.camasirhane_yurt_gunluk_limit ?? prev.camasirhaneYurtGunlukLimit,
            yemekKatilimAktif:
              rawCurYurt.yemek_katilim_aktif !== undefined && rawCurYurt.yemek_katilim_aktif !== null
                ? rawCurYurt.yemek_katilim_aktif
                : prev.yemekKatilimAktif,
            yemekDegerlendirmeAktif:
              rawCurYurt.yemek_degerlendirme_aktif !== undefined && rawCurYurt.yemek_degerlendirme_aktif !== null
                ? rawCurYurt.yemek_degerlendirme_aktif
                : prev.yemekDegerlendirmeAktif,
          };
          if (typeof window !== "undefined") {
            try {
              localStorage.setItem(`yurtify_${curYurtId}_settings`, JSON.stringify(syncedSettings));
              localStorage.setItem("yurtify_settings", JSON.stringify(syncedSettings));
            } catch { }
          }
          return syncedSettings;
        });
        if (rawCurYurt.camasirhane_gunluk_limit !== undefined && rawCurYurt.camasirhane_gunluk_limit !== null) {
          setDailyLaundryLimit(Number(rawCurYurt.camasirhane_gunluk_limit));
        }
        if (rawCurYurt.camasirhane_yurt_gunluk_limit !== undefined && rawCurYurt.camasirhane_yurt_gunluk_limit !== null) {
          setDailyDormLaundryLimit(Number(rawCurYurt.camasirhane_yurt_gunluk_limit));
        }
      }

      // 2. Öğrenciler
      const mappedStudents: Student[] = (payload.students || []).map((d) => ({
        id: d.id,
        adSoyad: d.ad_soyad,
        eposta: d.eposta || "",
        kullaniciAdi: d.kullanici_adi || (d.eposta ? d.eposta.split("@")[0] : ""),
        sifre: d.sifre || "",
        geciciSifreMi: d.gecici_sifre_mi ?? false,
        geciciSifreSonKullanma: d.gecici_sifre_son_kullanma ?? null,
        odaNo: d.oda_no || "",
        yatakNo: d.yatak_no || "1",
        kayitTarihi: d.kayit_tarihi || undefined,
        yurtId: d.yurt_id,
      }));
      setStudents(mappedStudents);
      if (typeof window !== "undefined") {
        localStorage.setItem(`yurtify_${curYurtId}_students`, JSON.stringify(mappedStudents));
      }

      // 3. Odalar
      const mappedRooms: Room[] = (payload.rooms || []).map((r) => ({
        id: r.id,
        odaNo: r.oda_no,
        blok: r.blok || "A Blok",
        kat: r.kat ?? 1,
        kapasite: r.kapasite ?? 3,
        doluYatak: r.dolu_yatak ?? 0,
        odaTipi: r.oda_tipi || "Standart",
        durum: r.durum || "Aktif",
        yurtId: r.yurt_id,
      }));
      setRooms(mappedRooms);
      if (typeof window !== "undefined") {
        localStorage.setItem(`yurtify_${curYurtId}_rooms`, JSON.stringify(mappedRooms));
      }

      // 4. Arızalar
      const mappedTickets: MaintenanceTicket[] = (payload.maintenanceTickets || []).map((m) => {
        const rawDurum = (m.durum || "Açık").toString();
        let memnuniyet: "evet" | "hayir" | undefined = undefined;
        if (rawDurum.includes("Memnuniyet: Evet") || m.memnuniyet === "evet") {
          memnuniyet = "evet";
        } else if (rawDurum.includes("Memnuniyet: Hayır") || m.memnuniyet === "hayir") {
          memnuniyet = "hayir";
        }
        const baseDurum: MaintenanceTicket["durum"] = rawDurum.startsWith("Çözüldü")
          ? "Çözüldü"
          : rawDurum.startsWith("İnceleniyor")
            ? "İnceleniyor"
            : "Açık";

        return {
          id: m.id,
          odaNo: m.oda_no,
          baslik: m.baslik,
          kategori: m.kategori,
          oncelik: m.oncelik,
          durum: baseDurum,
          bildiren: m.bildiren || "Öğrenci",
          tarih: m.tarih || new Date(m.created_at || Date.now()).toLocaleDateString("tr-TR"),
          yurtId: m.yurt_id,
          memnuniyet,
        };
      });
      setMaintenanceTickets(mappedTickets);
      if (typeof window !== "undefined") {
        localStorage.setItem(`yurtify_${curYurtId}_maintenance`, JSON.stringify(mappedTickets));
        localStorage.setItem("yurtify_maintenance", JSON.stringify(mappedTickets));
      }

      // 5. Duyurular
      const mappedAnc: Announcement[] = (payload.announcements || []).map((a) => ({
        id: a.id,
        baslik: a.baslik,
        icerik: a.icerik,
        tarih: a.tarih || new Date(a.created_at || Date.now()).toLocaleDateString("tr-TR"),
        yurtId: a.yurt_id,
      }));
      setAnnouncements(mappedAnc);
      if (typeof window !== "undefined") {
        localStorage.setItem(`yurtify_${curYurtId}_announcements`, JSON.stringify(mappedAnc));
      }

      // 6. Çamaşırhane Makineleri
      const machData = payload.laundryMachines || [];
      let loadedMach: LaundryMachine[] = [];
      if (machData.length > 0) {
        loadedMach = machData.map((m) => ({
          id: m.id,
          name: cleanMachineName(m.name || m.id),
          tip: m.tip,
          tur: (m.tur || "yikama") as "yikama" | "kurutma",
          kapasiteKg: m.kapasite_kg || (m.tur === "kurutma" ? 10 : 9),
          yurtId: m.yurt_id,
        }));
        setLaundryMachines(loadedMach);
        if (typeof window !== "undefined") {
          localStorage.setItem(`yurtify_${curYurtId}_laundry_machines`, JSON.stringify(loadedMach));
        }
      } else {
        setLaundryMachines([]);
      }

      // 7. Çamaşırhane Randevuları
      const mappedSlots: LaundrySlot[] = (payload.laundrySlots || []).map((s) => {
        const { formattedRange } = parseSlotMinutes(s.saat_araligi);
        const dynamicStatus = getDynamicSlotStatus({
          tarih: s.tarih,
          saatAraligi: formattedRange,
          durum: s.durum,
        });
        return {
          id: s.id,
          ogrenciAd: s.ogrenci_ad,
          odaNo: s.oda_no,
          makineNo: resolveMachineName(s.makine_no, loadedMach),
          tarih: s.tarih,
          saatAraligi: formattedRange,
          program: s.program,
          durum: dynamicStatus,
          not: s.not_bilgisi || undefined,
          yurtId: s.yurt_id,
        };
      });
      const { updatedSlots } = syncSlotsWithCurrentTime(mappedSlots);
      setLaundrySlots(updatedSlots);
      persistLaundrySlots(curYurtId, updatedSlots);

      // 8. Günün Yemek Menüsü
      const todayKey = getTodayDateKey();
      const menuData = payload.menuRows || [];
      if (menuData.length > 0) {
        const mRow = menuData[0];
        const isToday = mRow.tarih === todayKey;
        const mappedMenu: DailyMenuType = {
          gorunumModu: (mRow.gorunum_modu || "birlikte") as "tek" | "birlikte",
          aktifOgun: (mRow.aktif_ogun || "kahvalti") as "kahvalti" | "aksam",
          kaloriGoster: mRow.kalori_goster ?? true,
          gunTipi: (mRow.gun_tipi || "haftaici") as "haftaici" | "haftasonu" | "ozelgun",
          saatler: mRow.saatler || defaultDailyMenu.saatler,
          kahvalti: isToday ? (mRow.kahvalti_menu || "") : "",
          kahvaltiSaat: mRow.kahvalti_saat || "07:30 - 10:00",
          kahvaltiKalori: isToday ? (mRow.kahvalti_kalori || "") : "",
          aksam: isToday ? (mRow.aksam_menu || "") : "",
          aksamSaat: mRow.aksam_saat || "18:00 - 20:30",
          aksamKalori: isToday ? (mRow.aksam_kalori || "") : "",
          tarih: todayKey,
        };
        setDailyMenu(mappedMenu);
        if (typeof window !== "undefined") {
          localStorage.setItem(`yurtify_${curYurtId}_menu`, JSON.stringify(mappedMenu));
        }

        if (
          isToday &&
          ((mappedMenu.kahvalti.trim() && !mappedMenu.kahvaltiKalori.trim()) ||
            (mappedMenu.aksam.trim() && !mappedMenu.aksamKalori.trim()))
        ) {
          const missingK = mappedMenu.kahvalti.trim() && !mappedMenu.kahvaltiKalori.trim() ? mappedMenu.kahvalti : "";
          const missingA = mappedMenu.aksam.trim() && !mappedMenu.aksamKalori.trim() ? mappedMenu.aksam : "";
          requestMenuCalories(missingK, missingA).then((calc) => {
            if (!calc) return;
            const enrichedMenu: DailyMenuType = {
              ...mappedMenu,
              kahvaltiKalori: mappedMenu.kahvaltiKalori || calc.kahvaltiKalori || "",
              aksamKalori: mappedMenu.aksamKalori || calc.aksamKalori || "",
            };
            if (
              enrichedMenu.kahvaltiKalori !== mappedMenu.kahvaltiKalori ||
              enrichedMenu.aksamKalori !== mappedMenu.aksamKalori
            ) {
              setDailyMenu(enrichedMenu);
              if (typeof window !== "undefined") {
                localStorage.setItem(`yurtify_${curYurtId}_menu`, JSON.stringify(enrichedMenu));
                localStorage.setItem("yurtify_menu", JSON.stringify(enrichedMenu));
              }
              void portalMutate("menu_update_calories", {
                yurtId: curYurtId,
                id: mRow.id,
                kahvalti_kalori: enrichedMenu.kahvaltiKalori,
                aksam_kalori: enrichedMenu.aksamKalori,
              });
            }
          });
        }

        let loadedRatings: MealRatingRecord[] = [];
        if (mRow.saatler && Array.isArray(mRow.saatler.ratings)) {
          loadedRatings = mRow.saatler.ratings;
        } else if (typeof window !== "undefined") {
          try {
            const raw =
              localStorage.getItem(`yurtify_${curYurtId}_meal_ratings`) ||
              localStorage.getItem("yurtify_meal_ratings");
            if (raw) {
              const p = JSON.parse(raw);
              if (Array.isArray(p)) loadedRatings = p;
            }
          } catch { }
        }
        setMealRatings(loadedRatings);
        if (typeof window !== "undefined") {
          localStorage.setItem(`yurtify_${curYurtId}_meal_ratings`, JSON.stringify(loadedRatings));
        }
      } else {
        setDailyMenu({
          ...defaultDailyMenu,
          tarih: todayKey,
        });
        if (typeof window !== "undefined") {
          try {
            const raw =
              localStorage.getItem(`yurtify_${curYurtId}_meal_ratings`) ||
              localStorage.getItem("yurtify_meal_ratings");
            if (raw) {
              const p = JSON.parse(raw);
              if (Array.isArray(p)) setMealRatings(p);
            }
          } catch { }
        }
      }

      // 9. Yemek Katılım Tercihleri
      const mappedAtt: MealAttendanceRecord[] = (payload.mealAttendance || []).map((a) => ({
        id: a.id,
        studentKey: a.student_key,
        studentName: a.student_name,
        date: a.date,
        mealType: a.meal_type === "kahvalti" ? "kahvalti" : "aksam",
        status: a.status as "var" | "yok",
        updatedAt: a.updated_at,
      }));
      setMealAttendance(mappedAtt);
      if (typeof window !== "undefined") {
        localStorage.setItem(`yurtify_${curYurtId}_meal_attendance`, JSON.stringify(mappedAtt));
      }

      // 10. Mutfak Stok Envanteri
      const mappedStock: KitchenStockItem[] = (payload.kitchenStock || []).map((st) => ({
        id: st.id,
        yurtId: st.yurt_id || curYurtId,
        malzemeAdi: st.malzeme_adi,
        kategori: (st.kategori || "Diğer") as StockCategory,
        miktar: Number(st.miktar) || 0,
        birim: (st.birim || "kg") as StockUnit,
        kritikEsik: Number(st.kritik_esik) || 0,
        birimFiyat: Number(st.birim_fiyat) || 0,
        sonGuncelleme: st.son_guncelleme || undefined,
      }));
      setKitchenStock(mappedStock);
    } catch (err) {
      console.warn("Veritabanı bağlantı notu:", err);
    }
  }, []);

  // ==========================================
  // PULL-TO-REFRESH (AŞAĞI KAYDIRARAK GÜNCELLEME - 120FPS GPU TRANSFORM)
  // ==========================================
  const [isPullRefreshing, setIsPullRefreshing] = useState(false);
  const [isRefreshSuccess, setIsRefreshSuccess] = useState(false);
  const [isReadyToRefresh, setIsReadyToRefresh] = useState(false);

  const pullStartYRef = useRef(0);
  const pullStartXRef = useRef(0);
  const isPullingRef = useRef(false);
  const pullDistanceRef = useRef(0);
  const isRefreshingRef = useRef(false);
  const isReadyRef = useRef(false);
  const rafIdRef = useRef<number | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestPullRef = useRef({ distance: 0, progress: 0 });

  const headerRef = useRef<HTMLElement | null>(null);
  const pullContentRef = useRef<HTMLDivElement | null>(null);
  const spinnerContainerRef = useRef<HTMLDivElement | null>(null);
  const spokeSvgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    isRefreshingRef.current = isPullRefreshing;
  }, [isPullRefreshing]);

  const handleRefreshAll = useCallback(async () => {
    try {
      await fetchDbData();
    } catch (e) {
      console.warn("fetchDbData error:", e);
    }
  }, [fetchDbData]);

  const handleRefreshAllRef = useRef(handleRefreshAll);
  useEffect(() => {
    handleRefreshAllRef.current = handleRefreshAll;
  }, [handleRefreshAll]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const PULL_DEADZONE = 6;
    const PULL_MAX = 88;
    const PULL_RESISTANCE = 110;
    const PULL_THRESHOLD = 44;
    const REFRESH_HOLD_OFFSET = 52;

    const clearResetTimer = () => {
      if (resetTimerRef.current) {
        clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
    };

    const resetVisuals = (animated: boolean, onDone?: () => void) => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      clearResetTimer();

      if (animated) {
        if (pullContentRef.current) {
          pullContentRef.current.style.transition = "transform 0.36s cubic-bezier(0.22, 1, 0.36, 1)";
          pullContentRef.current.style.transform = "translate3d(0, 0px, 0)";
        }
        if (spinnerContainerRef.current) {
          spinnerContainerRef.current.style.transition =
            "transform 0.34s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease";
          spinnerContainerRef.current.style.transform = "translate3d(0, -36px, 0) scale(0.86)";
          spinnerContainerRef.current.style.opacity = "0";
        }
        resetTimerRef.current = setTimeout(() => {
          resetTimerRef.current = null;
          if (!isPullingRef.current && !isRefreshingRef.current) {
            if (pullContentRef.current) {
              pullContentRef.current.style.transition = "";
              pullContentRef.current.style.transform = "";
              pullContentRef.current.style.willChange = "";
            }
            if (spinnerContainerRef.current) {
              spinnerContainerRef.current.style.transition = "";
              spinnerContainerRef.current.style.visibility = "hidden";
              spinnerContainerRef.current.style.willChange = "";
            }
            if (spokeSvgRef.current) {
              spokeSvgRef.current.style.transform = "";
            }
          }
          onDone?.();
        }, 370);
      } else {
        if (pullContentRef.current) {
          pullContentRef.current.style.transition = "";
          pullContentRef.current.style.transform = "";
          pullContentRef.current.style.willChange = "";
        }
        if (spinnerContainerRef.current) {
          spinnerContainerRef.current.style.transition = "";
          spinnerContainerRef.current.style.transform = "translate3d(0, -36px, 0) scale(0.86)";
          spinnerContainerRef.current.style.opacity = "0";
          spinnerContainerRef.current.style.visibility = "hidden";
          spinnerContainerRef.current.style.willChange = "";
        }
        if (spokeSvgRef.current) {
          spokeSvgRef.current.style.transform = "";
        }
        onDone?.();
      }
    };

    const hasScrolledParent = (target: HTMLElement | null) => {
      let el = target;
      while (el && el !== document.body && el !== document.documentElement) {
        const style = window.getComputedStyle(el);
        const overflowY = style.overflowY;
        if (
          (overflowY === "auto" || overflowY === "scroll") &&
          el.scrollHeight > el.clientHeight &&
          el.scrollTop > 0
        ) {
          return true;
        }
        el = el.parentElement;
      }
      return false;
    };

    const handleDragStart = (clientY: number, clientX: number, target: HTMLElement | null) => {
      if (!selectedYurtIdRef.current && !sessionStorage.getItem("yurtify_session") && !localStorage.getItem("yurtify_session")) return false;
      if (isRefreshingRef.current) return false;
      const currentScrollY = window.scrollY || document.documentElement.scrollTop || 0;
      if (currentScrollY > 2) return false;

      if (document.querySelector('[role="dialog"], .fixed.inset-0:not(.pointer-events-none)')) {
        return false;
      }

      // Doğrudan tıklanabilir buton, link veya form elemanlarına basıldığında sayfayı çekme
      if (target && target.closest('button, a, input, textarea, select, [contenteditable="true"], [role="dialog"], .fixed.inset-0')) {
        return false;
      }

      if (hasScrolledParent(target)) {
        return false;
      }

      clearResetTimer();
      pullStartYRef.current = clientY;
      pullStartXRef.current = clientX;
      pullDistanceRef.current = 0;
      isReadyRef.current = false;
      isPullingRef.current = true;
      return true;
    };

    const handleDragMove = (clientY: number, clientX: number, preventScrollFn: () => void) => {
      if (!isPullingRef.current || isRefreshingRef.current) return;
      const diffY = clientY - pullStartYRef.current;
      const diffX = Math.abs(clientX - pullStartXRef.current);

      // Yatay kaydırma veya yukarı kaydırma algılanırsa çekmeyi iptal et
      if (pullDistanceRef.current < 8 && diffX > 12 && diffX > diffY * 1.15) {
        isPullingRef.current = false;
        pullDistanceRef.current = 0;
        isReadyRef.current = false;
        setIsReadyToRefresh(false);
        resetVisuals(true);
        return;
      }

      const currentScrollY = window.scrollY || document.documentElement.scrollTop || 0;
      if (diffY > PULL_DEADZONE && currentScrollY <= 4) {
        preventScrollFn();

        const effectivePull = diffY - PULL_DEADZONE;
        const distance = (PULL_MAX * effectivePull) / (effectivePull + PULL_RESISTANCE);
        const progress = Math.min(1, distance / PULL_THRESHOLD);
        pullDistanceRef.current = distance;

        const nowReady = distance >= PULL_THRESHOLD;
        if (nowReady !== isReadyRef.current) {
          isReadyRef.current = nowReady;
          setIsReadyToRefresh(nowReady);
          if (nowReady) {
            try {
              if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
                navigator.vibrate(8);
              }
            } catch { }
          }
        }

        latestPullRef.current = { distance, progress };

        if (rafIdRef.current === null) {
          rafIdRef.current = requestAnimationFrame(() => {
            rafIdRef.current = null;
            if (!isPullingRef.current || isRefreshingRef.current) return;
            const { distance: d, progress: p } = latestPullRef.current;

            if (pullContentRef.current) {
              pullContentRef.current.style.willChange = "transform";
              pullContentRef.current.style.transition = "none";
              pullContentRef.current.style.transform = `translate3d(0, ${d.toFixed(2)}px, 0)`;
            }
            if (spinnerContainerRef.current) {
              const pillY = d * 0.9 - 35;
              const pillScale = 0.86 + p * 0.14;
              const pillOpacity = Math.min(1, Math.max(0, (d - 4) / 20));
              spinnerContainerRef.current.style.visibility = "visible";
              spinnerContainerRef.current.style.willChange = "transform, opacity";
              spinnerContainerRef.current.style.transition = "none";
              spinnerContainerRef.current.style.transform = `translate3d(0, ${pillY.toFixed(2)}px, 0) scale(${pillScale.toFixed(3)})`;
              spinnerContainerRef.current.style.opacity = `${pillOpacity.toFixed(3)}`;
            }
            if (spokeSvgRef.current) {
              spokeSvgRef.current.style.transform = `rotate(${(d * 6.5).toFixed(1)}deg)`;
            }
          });
        }
      } else if (diffY <= -12) {
        isPullingRef.current = false;
        pullDistanceRef.current = 0;
        isReadyRef.current = false;
        setIsReadyToRefresh(false);
        resetVisuals(true);
      }
    };

    const handleDragEnd = async () => {
      if (!isPullingRef.current || isRefreshingRef.current) return;
      isPullingRef.current = false;
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }

      const currentDistance = pullDistanceRef.current;
      isReadyRef.current = false;
      setIsReadyToRefresh(false);

      if (currentDistance >= PULL_THRESHOLD) {
        isRefreshingRef.current = true;
        setIsPullRefreshing(true);
        setIsRefreshSuccess(false);

        if (pullContentRef.current) {
          pullContentRef.current.style.willChange = "transform";
          pullContentRef.current.style.transition = "transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)";
          pullContentRef.current.style.transform = `translate3d(0, ${REFRESH_HOLD_OFFSET}px, 0)`;
        }
        if (spinnerContainerRef.current) {
          spinnerContainerRef.current.style.visibility = "visible";
          spinnerContainerRef.current.style.willChange = "transform, opacity";
          spinnerContainerRef.current.style.transition =
            "transform 0.3s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease";
          spinnerContainerRef.current.style.transform = "translate3d(0, 9px, 0) scale(1)";
          spinnerContainerRef.current.style.opacity = "1";
        }

        try {
          await Promise.all([
            handleRefreshAllRef.current(),
            new Promise((resolve) => setTimeout(resolve, 420)),
          ]);
          setIsRefreshSuccess(true);
        } catch (err) {
          console.warn("Yenileme hatası:", err);
        } finally {
          setTimeout(() => {
            isRefreshingRef.current = false;
            pullDistanceRef.current = 0;
            resetVisuals(true, () => {
              setIsPullRefreshing(false);
              setIsRefreshSuccess(false);
            });
          }, 550);
        }
      } else {
        resetVisuals(true);
        pullDistanceRef.current = 0;
      }
    };

    // Dokunmatik (Mobil / Tablet)
    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      handleDragStart(touch.clientY, touch.clientX, e.target as HTMLElement | null);
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      handleDragMove(touch.clientY, touch.clientX, () => {
        if (e.cancelable) e.preventDefault();
      });
    };

    const handleTouchEnd = () => {
      handleDragEnd();
    };

    // Masaüstü Test için Fare Sürükleme
    let isMouseDown = false;

    const handleMouseDown = (e: MouseEvent) => {
      if (e.button !== 0 || e.clientY > 140) return;
      if (handleDragStart(e.clientY, e.clientX, e.target as HTMLElement | null)) {
        isMouseDown = true;
      }
    };

    const handleMouseMove = (e: MouseEvent) => {
      if (!isMouseDown) return;
      handleDragMove(e.clientY, e.clientX, () => {
        if (e.cancelable) e.preventDefault();
      });
    };

    const handleMouseUp = () => {
      if (!isMouseDown) return;
      isMouseDown = false;
      handleDragEnd();
    };

    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: false });
    window.addEventListener("touchend", handleTouchEnd, { passive: true });
    window.addEventListener("touchcancel", handleTouchEnd, { passive: true });

    window.addEventListener("mousedown", handleMouseDown);
    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);

    return () => {
      if (rafIdRef.current !== null) cancelAnimationFrame(rafIdRef.current);
      clearResetTimer();
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
      window.removeEventListener("touchcancel", handleTouchEnd);

      window.removeEventListener("mousedown", handleMouseDown);
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let pollTimer: ReturnType<typeof setInterval> | null = null;

    queueMicrotask(() => {
      if (cancelled) return;
      // A. Sayfa yenilendiğinde kullanıcıyı atmaması için (Persistent Session)
      if (typeof window !== "undefined") {
        try {
          // Her sekmenin kendi bağımsız oturumunu koruması için (Tab-Isolated Session)
          let savedSession = sessionStorage.getItem("yurtify_session");
          if (!savedSession) {
            savedSession = localStorage.getItem("yurtify_session");
          }
          let parsedSessionUser: CurrentUser | null = null;
          if (savedSession) {
            const parsedUser = JSON.parse(savedSession) as CurrentUser;
            // Beni Hatırla seçiliyse 30 gün, değilse 8 saatlik oturum zaman aşımı kontrolü
            const maxSessionDuration = parsedUser?.rememberMe
              ? 30 * 24 * 60 * 60 * 1000
              : 8 * 60 * 60 * 1000;
            const isExpired = parsedUser?.loginAt && Date.now() - parsedUser.loginAt > maxSessionDuration;
            if (parsedUser && parsedUser.role && !isExpired) {
              const refreshedUser: CurrentUser = parsedUser.rememberMe
                ? { ...parsedUser, loginAt: Date.now() }
                : parsedUser;
              parsedSessionUser = refreshedUser;
              setCurrentUser(refreshedUser);
              persistSession(refreshedUser);
              document.documentElement.classList.add("has-session");
              // Sunucu taraflı imzalı oturum belirtecini doğrula (istemci manipülasyonunu engelle)
              void fetch("/api/auth/session", {
                credentials: "include",
                cache: "no-store",
                headers: {
                  ...getTabAuthHeaders(),
                },
              })
                .then(async (res) => {
                  if (cancelled) return;
                  if (res.status === 401) {
                    setTabAuthToken(null);
                    sessionStorage.removeItem("yurtify_session");
                    localStorage.removeItem("yurtify_session");
                    document.documentElement.classList.remove("has-session");
                    setCurrentUser(null);
                    return;
                  }
                  if (res.ok) {
                    const data = (await res.json()) as {
                      authenticated?: boolean;
                      tabToken?: string;
                      user?: {
                        role?: Role;
                        name?: string;
                        details?: string;
                        selectedYurtId?: string;
                        selectedYurtName?: string;
                      };
                    };
                    if (data?.authenticated && data.user?.role) {
                      if (data.tabToken && !getTabAuthHeaders()["x-yurtify-tab-token"]) {
                        setTabAuthToken(data.tabToken);
                      }
                      setCurrentUser((prev) => {
                        if (!prev) return prev;
                        const serverRole = data.user!.role!;
                        // Süper Admin sekme içi panel geçişi yaptıysa rolünü koru
                        if (prev.role === "yonetici" && serverRole === "superadmin") {
                          return prev;
                        }
                        const verifiedYurtId =
                          serverRole === "superadmin"
                            ? prev.selectedYurtId || data.user!.selectedYurtId
                            : data.user!.selectedYurtId || prev.selectedYurtId;
                        const verifiedYurtName =
                          serverRole === "superadmin"
                            ? prev.selectedYurtName || data.user!.selectedYurtName
                            : data.user!.selectedYurtName || prev.selectedYurtName;
                        if (
                          prev.role === serverRole &&
                          prev.selectedYurtId === verifiedYurtId
                        ) {
                          return prev;
                        }
                        const synced: CurrentUser = {
                          ...prev,
                          role: serverRole,
                          name: data.user!.name || prev.name,
                          details: data.user!.details || prev.details,
                          selectedYurtId: verifiedYurtId,
                          selectedYurtName: verifiedYurtName,
                        };
                        persistSession(synced);
                        return synced;
                      });
                    }
                  }
                })
                .catch(() => {});
            } else {
              setTabAuthToken(null);
              sessionStorage.removeItem("yurtify_session");
              localStorage.removeItem("yurtify_session");
              document.documentElement.classList.remove("has-session");
              setCurrentUser(null);
            }
          } else {
            document.documentElement.classList.remove("has-session");
            setCurrentUser(null);
            // Yerel önbellekte oturum yoksa bile 30 günlük Beni Hatırla httpOnly çerezinden oturumu kurtar
            void fetch("/api/auth/session", {
              credentials: "include",
              cache: "no-store",
            })
              .then(async (res) => {
                if (cancelled || !res.ok) return;
                const data = (await res.json()) as {
                  authenticated?: boolean;
                  tabToken?: string;
                  user?: {
                    role?: Role;
                    name?: string;
                    details?: string;
                    selectedYurtId?: string;
                    selectedYurtName?: string;
                    rememberMe?: boolean;
                  };
                };
                if (data?.authenticated && data.user?.role && data.user.rememberMe) {
                  if (data.tabToken) {
                    setTabAuthToken(data.tabToken);
                  }
                  const restoredUser: CurrentUser = {
                    role: data.user.role,
                    name: data.user.name || "Kullanıcı",
                    details: data.user.details || "",
                    selectedYurtId: data.user.selectedYurtId || "",
                    selectedYurtName: data.user.selectedYurtName || "",
                    sessionToken: createSessionToken(),
                    loginAt: getNowTimestamp(),
                    rememberMe: true,
                  };
                  setCurrentUser(restoredUser);
                  persistSession(restoredUser, true);
                  document.documentElement.classList.add("has-session");
                  void fetchDbData(restoredUser.selectedYurtId);
                }
              })
              .catch(() => {});
          }

          // Eski dummy/mock cache'i temizle
          const savedYurtlar = localStorage.getItem("yurtify_yurtlar");
          if (savedYurtlar) {
            const parsed = JSON.parse(savedYurtlar) as Partial<Yurt>[];
            const hasDummy = parsed.some((y) => y.id === "11111111-1111-1111-1111-111111111111" || y.ad?.includes("Güneş Yükseköğrenim"));
            if (hasDummy) {
              localStorage.removeItem("yurtify_yurtlar");
              setYurtlar([]);
            } else {
              setYurtlar(parsed as Yurt[]);
            }
          }
          // Öğrenci Verilerini Yükle (Sahte/mock hesapları temizle, yalnızca gerçek verileri yükle)
          const fakeStudentEmails = new Set([
            "zeynep.lermi@gmail.com",
            "elif.yildiz@hotmail.com",
            "ayse.demir@gmail.com",
            "merve.kaya@gmail.com",
            "selin.celik@outlook.com",
          ]);

          const savedStudents = localStorage.getItem("yurtify_students");
          let finalStudentList: Student[] = [];

          if (savedStudents) {
            try {
              const parsed = JSON.parse(savedStudents);
              if (Array.isArray(parsed)) {
                finalStudentList = (parsed as Student[]).filter(
                  (s) =>
                    !fakeStudentEmails.has((s.eposta || "").toLowerCase().trim()) &&
                    s.id !== "std-dummy"
                );
              }
            } catch (e) {
              console.error("Öğrenci yükleme hatası:", e);
            }
          }

          setStudents(finalStudentList);
          if (finalStudentList.length > 0) {
            localStorage.setItem("yurtify_students", JSON.stringify(finalStudentList));
          }

          // Eğer mevcut oturum silinen sahte bir öğrenciye aitse oturumu temizle
          if (
            parsedSessionUser &&
            parsedSessionUser.role === "ogrenci" &&
            fakeStudentEmails.has((parsedSessionUser.details || "").toLowerCase().trim())
          ) {
            sessionStorage.removeItem("yurtify_session");
            localStorage.removeItem("yurtify_session");
            document.documentElement.classList.remove("has-session");
            setCurrentUser(null);
          }

          const fakeRoomIds = new Set(["r-101", "r-104", "r-201", "r-202", "r-305", "r-306"]);
          const savedRooms = localStorage.getItem("yurtify_rooms");
          if (savedRooms) {
            try {
              const parsed = JSON.parse(savedRooms);
              if (Array.isArray(parsed)) {
                setRooms((parsed as Room[]).filter((r) => !fakeRoomIds.has(r.id)));
              }
            } catch { }
          } else {
            setRooms([]);
          }

          const fakeIds = new Set(["lnd-1", "lnd-2", "lnd-3", "lnd-4", "lnd-5", "lnd-6", "lnd-7"]);
          const savedLaundry = localStorage.getItem("yurtify_laundry") || localStorage.getItem("yurtify_laundry_slots");
          if (savedLaundry) {
            try {
              const parsed = JSON.parse(savedLaundry);
              if (Array.isArray(parsed)) {
                const realSlots = (parsed as LaundrySlot[]).filter((slot) => !fakeIds.has(slot.id));
                const { updatedSlots } = syncSlotsWithCurrentTime(realSlots);
                setLaundrySlots(updatedSlots);
              }
            } catch { }
          } else {
            setLaundrySlots([]);
          }

          const savedMachines = localStorage.getItem("yurtify_laundry_machines");
          if (savedMachines) {
            try {
              const parsed = JSON.parse(savedMachines);
              if (Array.isArray(parsed)) {
                setLaundryMachines(
                  (parsed as LaundryMachine[]).map((m) => ({
                    ...m,
                    name: cleanMachineName(m.name || m.id),
                  }))
                );
              }
            } catch { }
          } else {
            setLaundryMachines([]);
          }

          const fakeTicketIds = new Set(["mnt-1", "mnt-2", "mnt-3", "mnt-1793774973088"]);
          const defaultYurtId = "af81f031-1988-401e-84af-42ac75b4d409";
          const savedMnt = localStorage.getItem(`yurtify_${defaultYurtId}_maintenance`) || localStorage.getItem("yurtify_maintenance");
          if (savedMnt) {
            try {
              const parsed = JSON.parse(savedMnt);
              if (Array.isArray(parsed)) {
                const clean = (parsed as MaintenanceTicket[]).filter(
                  (t) => !fakeTicketIds.has(t.id) && t.id !== "mnt-1793774973088" && !t.baslik?.includes("lavabo")
                );
                setMaintenanceTickets(clean);
                localStorage.setItem("yurtify_maintenance", JSON.stringify(clean));
                localStorage.setItem(`yurtify_${defaultYurtId}_maintenance`, JSON.stringify(clean));
              }
            } catch { }
          } else {
            setMaintenanceTickets([]);
          }

          const fakeAncIds = new Set(["anc-1", "anc-2", "anc-3"]);
          const savedAnc = localStorage.getItem("yurtify_announcements");
          if (savedAnc) {
            try {
              const parsed = JSON.parse(savedAnc);
              if (Array.isArray(parsed)) {
                setAnnouncements((parsed as Announcement[]).filter((a) => !fakeAncIds.has(a.id)));
              }
            } catch { }
          } else {
            setAnnouncements([]);
          }

          const todayKey = getTodayDateKey();
          const savedMenu = localStorage.getItem("yurtify_menu");
          if (savedMenu) {
            try {
              const parsedMenu = JSON.parse(savedMenu);
              if (parsedMenu.tarih && parsedMenu.tarih !== todayKey) {
                const resetMenu = getResetDailyMenu(parsedMenu);
                setDailyMenu(resetMenu);
              } else {
                setDailyMenu((prev) => ({ ...prev, ...parsedMenu }));
              }
            } catch { }
          } else {
            setDailyMenu({
              ...defaultDailyMenu,
              tarih: todayKey,
            });
          }

          const savedSettings = localStorage.getItem("yurtify_settings");
          if (savedSettings) {
            try {
              const parsedSettings = JSON.parse(savedSettings);
              if (parsedSettings && parsedSettings.ad && !parsedSettings.ad.includes("Güneş")) {
                setYurtSettings((prev) => ({ ...prev, ...parsedSettings }));
              }
              if (parsedSettings && parsedSettings.camasirhaneGunlukLimit !== undefined) {
                setDailyLaundryLimit(Number(parsedSettings.camasirhaneGunlukLimit));
              }
              if (parsedSettings && parsedSettings.camasirhaneYurtGunlukLimit !== undefined) {
                setDailyDormLaundryLimit(Number(parsedSettings.camasirhaneYurtGunlukLimit));
              }
            } catch { }
          }

          const savedAttendance = localStorage.getItem("yurtify_meal_attendance");
          if (savedAttendance) {
            try {
              const parsed = JSON.parse(savedAttendance);
              if (Array.isArray(parsed)) setMealAttendance(parsed);
            } catch { }
          } else {
            setMealAttendance([]);
          }
        } catch (e) {
          console.error("Local storage error:", e);
        } finally {
          setIsAuthChecking(false);
        }
      } else {
        setIsAuthChecking(false);
      }

      // B. Oturum varsa veritabanından en güncel verileri çek ve anlık senkronizasyonu başlat
      void fetchDbData();
      setRealtimeActive(true);

      let syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;
      const triggerSyncedFetch = () => {
        if (cancelled || !currentUserRef.current) return;
        const activeId = selectedYurtIdRef.current || yurtlarRefIdRef.current;
        if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
        syncDebounceTimer = setTimeout(() => {
          if (!cancelled && currentUserRef.current) {
            void fetchDbData(activeId);
          }
        }, 250);
      };

      // Supabase Realtime: duyurular, yurtlar, menü, arızalar, çamaşırhane, odalar, öğrenciler vb. değiştiğinde anında güncelle
      const supabaseRealtime = createSupabaseBrowserClient();
      const realtimeTables = [
        "duyurular",
        "yurtlar",
        "yemekhane_menu",
        "arizalar",
        "camasirhane_randevular",
        "camasirhane_makineler",
        "odalar",
        "ogrenciler",
        "yemek_katilim",
        "mutfak_stok",
      ];
      let realtimeChannel = supabaseRealtime.channel("yurtify-portal-realtime");
      for (const tableName of realtimeTables) {
        realtimeChannel = realtimeChannel.on(
          "postgres_changes",
          { event: "*", schema: "public", table: tableName },
          () => {
            triggerSyncedFetch();
          }
        );
      }
      realtimeChannel.subscribe();

      // Aynı tarayıcıdaki farklı sekmeler arasında anlık senkronizasyon
      let syncChannel: BroadcastChannel | null = null;
      try {
        if (typeof BroadcastChannel !== "undefined") {
          syncChannel = new BroadcastChannel("yurtify_portal_sync");
          syncChannel.onmessage = () => {
            triggerSyncedFetch();
          };
        }
      } catch {
        // Yoksay
      }

      const handleFocusOrVisible = () => {
        if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
        triggerSyncedFetch();
      };
      if (typeof window !== "undefined") {
        window.addEventListener("focus", handleFocusOrVisible);
        window.addEventListener("online", handleFocusOrVisible);
        document.addEventListener("visibilitychange", handleFocusOrVisible);
      }

      pollTimer = setInterval(() => {
        if (!cancelled && currentUserRef.current) {
          const activeId = selectedYurtIdRef.current || yurtlarRefIdRef.current;
          void fetchDbData(activeId);
        }
      }, 10000);

      cleanupSync = () => {
        if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
        if (syncChannel) {
          try {
            syncChannel.close();
          } catch { }
        }
        if (typeof window !== "undefined") {
          window.removeEventListener("focus", handleFocusOrVisible);
          window.removeEventListener("online", handleFocusOrVisible);
          document.removeEventListener("visibilitychange", handleFocusOrVisible);
        }
        void supabaseRealtime.removeChannel(realtimeChannel);
      };
    });

    let cleanupSync: (() => void) | null = null;
    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      if (cleanupSync) cleanupSync();
    };
  }, [fetchDbData]);

  // Aktif seçili yurt değiştiğinde veya kullanıcı başka bir yurda geçtiğinde tüm verileri o yurda izole olarak çek
  useEffect(() => {
    const selectedId = currentUser?.selectedYurtId;
    if (selectedId) {
      queueMicrotask(() => {
        void fetchDbData(selectedId);
      });
    }
  }, [currentUser?.selectedYurtId, fetchDbData]);

  // ========================================================
  // GÜNLÜK MENÜ 00:00 OTOMATİK SIFIRLAMA SİSTEMİ
  // ========================================================
  useEffect(() => {
    let midnightTimer: ReturnType<typeof setTimeout>;

    // 00:00 Gece Yarısı Zamanlayıcısı
    const scheduleMidnightTimer = () => {
      const msUntilMidnight = getMsUntilMidnight() + 500; // 00:00:00'dan 500ms sonra tetiklenir
      midnightTimer = setTimeout(() => {
        setDailyMenu((prev) => {
          const resetMenu = getResetDailyMenu(prev);
          try {
            localStorage.setItem("yurtify_menu", JSON.stringify(resetMenu));
          } catch (e) {
            console.error("Local storage kaydetme hatasi:", e);
          }
          return resetMenu;
        });
        showToast("Yeni gün başladı (00:00). Günlük yemek menüsü sıfırlandı.");
        scheduleMidnightTimer();
      }, msUntilMidnight);
    };

    scheduleMidnightTimer();

    // Sekme görünür olduğunda veya odaklandığında yeni gün kontrolü
    const checkAndResetIfNewDay = () => {
      const todayKey = getTodayDateKey();
      setDailyMenu((prev) => {
        if (prev.tarih && prev.tarih !== todayKey) {
          const resetMenu = getResetDailyMenu(prev);
          try {
            localStorage.setItem("yurtify_menu", JSON.stringify(resetMenu));
          } catch (e) {
            console.error("Local storage hatasi:", e);
          }
          showToast("Yeni gün başladı. Yemek menüsü sıfırlandı.");
          return resetMenu;
        }
        return prev;
      });
    };

    // 30 saniyede bir periyodik kontrol (günün değişmesi ve saat ilerledikçe randevu durumlarının otomatik güncellenmesi)
    const periodicCheck = setInterval(() => {
      checkAndResetIfNewDay();
      setLaundrySlots((prev) => {
        const { updatedSlots, hasChanges } = syncSlotsWithCurrentTime(prev);
        if (hasChanges && typeof window !== "undefined") {
          localStorage.setItem("yurtify_laundry", JSON.stringify(updatedSlots));
          localStorage.setItem("yurtify_laundry_slots", JSON.stringify(updatedSlots));

          // Çamaşır sırası başlangıç ve bitiş bildirimlerini tetikle (tekrarlamayı önleyerek)
          try {
            const notifiedRaw = localStorage.getItem("yurtify_notified_laundry_events");
            const notifiedList: string[] = notifiedRaw ? JSON.parse(notifiedRaw) : [];
            const notifiedSet = new Set<string>(Array.isArray(notifiedList) ? notifiedList : []);
            let setUpdated = false;

            const activeSessionRaw = sessionStorage.getItem("yurtify_session") || localStorage.getItem("yurtify_session");
            const activeSession = activeSessionRaw ? JSON.parse(activeSessionRaw) : null;

            updatedSlots.forEach((nextSlot) => {
              if (nextSlot.not?.includes("Yedek")) return;
              const prevSlot = prev.find((p) => p.id === nextSlot.id);
              if (!prevSlot || prevSlot.durum === nextSlot.durum) return;

              const isOwnerOrAdmin =
                activeSession?.role === "yonetici" ||
                (activeSession?.name &&
                  nextSlot.ogrenciAd &&
                  activeSession.name.trim().toLowerCase() === nextSlot.ogrenciAd.trim().toLowerCase());
              if (!isOwnerOrAdmin) return;

              if (prevSlot.durum === "Sırada" && nextSlot.durum === "Yıkanıyor") {
                const eventKey = `${nextSlot.id}_started`;
                if (!notifiedSet.has(eventKey)) {
                  notifiedSet.add(eventKey);
                  setUpdated = true;
                  sendPushNotification({
                    yurtId: nextSlot.yurtId || activeSession?.selectedYurtId,
                    targetRole: "ogrenci",
                    targetName: nextSlot.ogrenciAd,
                    category: "laundry_reminder",
                    title: "Çamaşırhane Sıranız Başladı",
                    body: `${cleanMachineName(nextSlot.makineNo)} (${nextSlot.saatAraligi}) kullanım sıranız başladı.`,
                    url: "/",
                  });
                }
              } else if (prevSlot.durum === "Yıkanıyor" && nextSlot.durum === "Tamamlandı") {
                const eventKey = `${nextSlot.id}_finished`;
                if (!notifiedSet.has(eventKey)) {
                  notifiedSet.add(eventKey);
                  setUpdated = true;
                  sendPushNotification({
                    yurtId: nextSlot.yurtId || activeSession?.selectedYurtId,
                    targetRole: "ogrenci",
                    targetName: nextSlot.ogrenciAd,
                    category: "laundry_finished",
                    title: "Çamaşırınız Tamamlandı",
                    body: `${cleanMachineName(nextSlot.makineNo)} (${nextSlot.saatAraligi}) yıkamayı tamamladı. Çamaşırlarınızı alabilirsiniz.`,
                    url: "/",
                  });
                }
              }
            });

            if (setUpdated) {
              localStorage.setItem(
                "yurtify_notified_laundry_events",
                JSON.stringify(Array.from(notifiedSet).slice(-100))
              );
            }
          } catch { }

          return updatedSlots;
        }
        return prev;
      });
    }, 30000);

    const syncAllFromStorage = () => {
      const targetId = selectedYurtIdRef.current || yurtlarRefIdRef.current || "af81f031-1988-401e-84af-42ac75b4d409";

      try {
        const freshStudents =
          localStorage.getItem(`yurtify_${targetId}_students`) ||
          localStorage.getItem("yurtify_students");
        if (freshStudents) {
          const parsed = JSON.parse(freshStudents);
          if (Array.isArray(parsed) && parsed.length > 0) setStudents(parsed);
        }
      } catch { }

      try {
        const freshLaundry =
          localStorage.getItem(`yurtify_${targetId}_laundry`) ||
          localStorage.getItem(`yurtify_${targetId}_laundry_slots`) ||
          localStorage.getItem("yurtify_laundry") ||
          localStorage.getItem("yurtify_laundry_slots");
        if (freshLaundry) {
          const parsed = JSON.parse(freshLaundry);
          if (Array.isArray(parsed)) {
            const { updatedSlots, hasChanges } = syncSlotsWithCurrentTime(parsed);
            setLaundrySlots(updatedSlots);
            if (hasChanges) {
              localStorage.setItem(`yurtify_${targetId}_laundry`, JSON.stringify(updatedSlots));
              localStorage.setItem(`yurtify_${targetId}_laundry_slots`, JSON.stringify(updatedSlots));
            }
          }
        }
      } catch { }

      try {
        const freshMnt = localStorage.getItem(`yurtify_${targetId}_maintenance`) || localStorage.getItem("yurtify_maintenance");
        if (freshMnt) {
          const parsed = JSON.parse(freshMnt);
          if (Array.isArray(parsed)) {
            const clean = (parsed as MaintenanceTicket[]).filter(
              (t) => t.id !== "mnt-1793774973088" && !t.baslik?.includes("lavabo")
            );
            setMaintenanceTickets(clean);
          }
        }
      } catch { }

      try {
        const freshAttendance =
          localStorage.getItem(`yurtify_${targetId}_meal_attendance`) ||
          localStorage.getItem("yurtify_meal_attendance");
        if (freshAttendance) {
          const parsed = JSON.parse(freshAttendance);
          if (Array.isArray(parsed)) setMealAttendance(parsed);
        }
      } catch { }
    };

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        checkAndResetIfNewDay();
        syncAllFromStorage();
      }
    };

    const handleFocusSync = () => {
      checkAndResetIfNewDay();
      syncAllFromStorage();
    };

    // Farklı sekmeler arasında menüyü, öğrencileri ve çamaşırhane randevularını anında senkronize et
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === "yurtify_menu" && e.newValue) {
        try {
          const updated = JSON.parse(e.newValue);
          setDailyMenu(updated);
        } catch { }
      }
      if (e.key === "yurtify_students" && e.newValue) {
        try {
          const updated = JSON.parse(e.newValue);
          if (Array.isArray(updated) && updated.length > 0) {
            setStudents(updated);
          }
        } catch { }
      }
      if ((e.key === "yurtify_laundry" || e.key === "yurtify_laundry_slots") && e.newValue) {
        try {
          const updated = JSON.parse(e.newValue);
          if (Array.isArray(updated)) {
            setLaundrySlots(updated);
          }
        } catch { }
      }
      if (e.key === "yurtify_maintenance" && e.newValue) {
        try {
          const updated = JSON.parse(e.newValue);
          if (Array.isArray(updated)) {
            setMaintenanceTickets(updated);
          }
        } catch { }
      }
      if (e.key === "yurtify_meal_attendance" && e.newValue) {
        try {
          const updated = JSON.parse(e.newValue);
          if (Array.isArray(updated)) {
            setMealAttendance(updated);
          }
        } catch { }
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("focus", handleFocusSync);
    window.addEventListener("storage", handleStorageChange);

    return () => {
      clearTimeout(midnightTimer);
      clearInterval(periodicCheck);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("focus", handleFocusSync);
      window.removeEventListener("storage", handleStorageChange);
    };
  }, []);

  // ========================================================
  // 2. GİRİŞ & OTURUM İŞLEMİ (SUPABASE AUTH & KALICI OTURUM)
  // ========================================================
  const loginUserDirect = (
    role: Role,
    customName?: string,
    customDetails?: string,
    targetYurtId?: string,
    targetYurtName?: string
  ) => {
    const chosenYurtId = targetYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    const matchedYurt = yurtlar.find((y) => y.id === chosenYurtId);
    const activeYurtName = targetYurtName || matchedYurt?.ad || yurtSettings.ad || "Karahan Yükseköğrenim Kız Öğrenci Yurdu";

    const sessionToken = createSessionToken();
    const loginAt = getNowTimestamp();
    let userObj: CurrentUser;
    if (role === "superadmin") {
      userObj = {
        role: "superadmin",
        name: customName || "Süper Admin (Sistem Yöneticisi)",
        details: customDetails || "superadmin@yurtify.com",
        selectedYurtId: chosenYurtId,
        selectedYurtName: activeYurtName,
        sessionToken,
        loginAt,
        rememberMe,
      };
    } else if (role === "yonetici") {
      userObj = {
        role: "yonetici",
        name: customName || matchedYurt?.yetkiliAd || yurtSettings.yetkiliAd || "Yurt Müdürü",
        details: customDetails || (matchedYurt?.yetkiliEposta || yurtSettings.adminEposta || "mudur@yurt.com"),
        selectedYurtId: chosenYurtId,
        selectedYurtName: activeYurtName,
        sessionToken,
        loginAt,
        rememberMe,
      };
    } else {
      userObj = {
        role: "ogrenci",
        name: customName || "Öğrenci",
        details: customDetails || "Öğrenci Portalı",
        selectedYurtId: chosenYurtId,
        selectedYurtName: activeYurtName,
        sessionToken,
        loginAt,
        rememberMe,
      };
    }

    setCurrentUser(userObj);
    setIsAuthChecking(false);
    if (typeof window !== "undefined") {
      persistSession(userObj, rememberMe);
      document.documentElement.classList.add("has-session");
      if (rememberMe) {
        const trimmedUser = username.trim();
        localStorage.setItem("yurtify_remember_me", "true");
        if (trimmedUser) {
          localStorage.setItem("yurtify_remembered_username", trimmedUser);
          localStorage.setItem(`yurtify_remembered_username_${role}`, trimmedUser);
        }
        localStorage.setItem("yurtify_remembered_role", role);
      } else {
        localStorage.setItem("yurtify_remember_me", "false");
        localStorage.removeItem("yurtify_remembered_username");
        localStorage.removeItem("yurtify_remembered_role");
        localStorage.removeItem("yurtify_remembered_username_ogrenci");
        localStorage.removeItem("yurtify_remembered_username_yonetici");
        localStorage.removeItem("yurtify_remembered_username_superadmin");
      }
    }
    // Google Analytics 4 Olay Takibi
    trackGAEvent("login_success", {
      role: role,
      user_name: userObj.name,
      yurt_id: userObj.selectedYurtId,
      yurt_name: userObj.selectedYurtName,
    });
    trackGAPageView(
      role === "ogrenci" ? "/ogrenci-portali" : role === "yonetici" ? "/yonetici-paneli" : "/superadmin",
      `${role.toUpperCase()} Portalı`
    );

    // Süper Admin Kullanıcı Hareketleri Günlüğü ve Günlük Giriş Sayacına Kaydet
    recordUserActivity({
      userId: userObj.details || userObj.name,
      userName: userObj.name,
      userRole: role,
      roomNo: role === "ogrenci" ? (customDetails?.includes("Oda") ? customDetails.split("•")[0].replace("Oda", "").trim() : undefined) : undefined,
      yurtName: userObj.selectedYurtName,
      actionType: "login",
      actionTitle: role === "ogrenci" ? "Öğrenci Portalı Girişi" : role === "yonetici" ? "Yönetici Paneli Girişi" : "Süper Admin Girişi",
      actionDetail: `Başarılı oturum açıldı (${userObj.name})`,
      gaEventName: "login_success",
    });

    fetchDbData(chosenYurtId);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();

    // 1. Brute-force ve Geçici Kilitlenme Kontrolü
    const nowMs = getNowTimestamp();
    if (lockoutUntil && nowMs < lockoutUntil) {
      const remainingSec = Math.ceil((lockoutUntil - nowMs) / 1000);
      setErrorMessage(`Çok sayıda hatalı giriş yapıldı. Güvenlik nedeniyle lütfen ${remainingSec} saniye bekleyiniz.`);
      return;
    }

    if (!username.trim() || !password.trim()) {
      setErrorMessage("Lütfen tüm alanları doldurunuz.");
      return;
    }

    setErrorMessage("");
    setIsLoading(true);

    const recordFailedAttempt = (customMsg?: string) => {
      const nextCount = failedLoginAttempts + 1;
      setFailedLoginAttempts(nextCount);
      trackGAEvent("login_failed", {
        role: activeRole,
        identifier: username.trim().toLowerCase(),
        attempt_number: nextCount,
        reason: customMsg || "Hatalı kimlik bilgisi",
      });
      if (nextCount >= 5) {
        const lockoutTime = getNowTimestamp() + 60000;
        setLockoutUntil(lockoutTime);
        setErrorMessage("5 kez art arda hatalı giriş denemesi yapıldı. Sistem güvenliği için giriş 60 saniye süreyle kilitlendi.");
      } else {
        setErrorMessage(customMsg || `Hatalı kullanıcı adı veya şifre. (${5 - nextCount} deneme hakkı kaldı)`);
      }
    };

    try {
      const enteredIdentifier = username.trim().toLowerCase();
      const enteredPassword = password.trim();

      if (activeRole === "superadmin") {
        if (enteredIdentifier.includes(" ") || enteredIdentifier.split(/\s+/).length > 1) {
          recordFailedAttempt("Giriş için ad soyad kullanılamaz. Lütfen süper admin e-posta adresinizi veya kullanıcı adınızı giriniz.");
          setIsLoading(false);
          return;
        }
      }

      if (activeRole === "yonetici") {
        if (enteredIdentifier.includes(" ") || enteredIdentifier.split(/\s+/).length > 1) {
          recordFailedAttempt("Giriş için ad soyad kullanılamaz. Lütfen yönetici e-posta adresinizi veya kullanıcı adınızı giriniz.");
          setIsLoading(false);
          return;
        }

        if (yurtSettings.adminGirisAktif === false) {
          setErrorMessage("Yönetici girişi yurt ayarlarından geçici olarak durdurulmuştur.");
          setIsLoading(false);
          return;
        }
      }

      if (activeRole === "ogrenci") {
        if (/\s/.test(enteredIdentifier)) {
          recordFailedAttempt("Giriş için ad soyad kullanılamaz. Lütfen öğrenci e-posta adresinizi veya kullanıcı adınızı giriniz.");
          setIsLoading(false);
          return;
        }
      }

      // Tüm roller için sunucu API'si üzerinden kimlik doğrulama ve imzalı httpOnly oturum çerezi alma
      const loginRes = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          role: activeRole,
          identifier: enteredIdentifier,
          password: enteredPassword,
          rememberMe,
        }),
      });

      const loginData = (await loginRes.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        tabToken?: string;
        user?: {
          role: Role;
          name: string;
          details: string;
          selectedYurtId: string;
          selectedYurtName: string;
        };
      };

      if (!loginRes.ok || !loginData?.ok || !loginData.user) {
        recordFailedAttempt(loginData?.error || "Hatalı kullanıcı adı veya şifre.");
        setIsLoading(false);
        return;
      }

      if (loginData.tabToken) {
        setTabAuthToken(loginData.tabToken);
      }

      setFailedLoginAttempts(0);
      setLockoutUntil(null);
      loginUserDirect(
        loginData.user.role,
        loginData.user.name,
        loginData.user.details,
        loginData.user.selectedYurtId,
        loginData.user.selectedYurtName
      );
      return;
    } catch (err: unknown) {
      console.error("Giriş işlemi hatası:", err);
      setErrorMessage("Giriş işlemi gerçekleştirilemedi. Lütfen bilgilerinizi kontrol ederek tekrar deneyiniz.");
    } finally {
      setIsLoading(false);
    }
  };

  const handleRoleChange = (role: Role) => {
    setActiveRole(role);
    setErrorMessage("");
    setPassword("");
    if (rememberMe && typeof window !== "undefined") {
      const savedForRole = localStorage.getItem(`yurtify_remembered_username_${role}`);
      const savedRole = localStorage.getItem("yurtify_remembered_role");
      const fallbackUser = savedRole === role ? localStorage.getItem("yurtify_remembered_username") : null;
      setUsername(savedForRole || fallbackUser || "");
    } else {
      setUsername("");
    }
  };

  const handleRememberMeChange = (checked: boolean) => {
    setRememberMe(checked);
    if (typeof window === "undefined") return;
    localStorage.setItem("yurtify_remember_me", checked ? "true" : "false");
    if (!checked) {
      localStorage.removeItem("yurtify_remembered_username");
      localStorage.removeItem("yurtify_remembered_role");
      localStorage.removeItem("yurtify_remembered_username_ogrenci");
      localStorage.removeItem("yurtify_remembered_username_yonetici");
      localStorage.removeItem("yurtify_remembered_username_superadmin");
    } else if (username.trim()) {
      localStorage.setItem("yurtify_remembered_username", username.trim());
      localStorage.setItem(`yurtify_remembered_username_${activeRole}`, username.trim());
      localStorage.setItem("yurtify_remembered_role", activeRole);
    }
  };

  const openForgotPasswordModal = () => {
    setForgotError("");
    setForgotSuccess("");
    const trimmedUser = username.trim();
    setForgotEmail(trimmedUser.includes("@") ? trimmedUser : "");
    setIsForgotPasswordOpen(true);
  };

  const handleForgotPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError("");
    setForgotSuccess("");

    const cleanEmail = forgotEmail.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setForgotError("Lütfen geçerli bir e-posta adresi giriniz.");
      return;
    }

    if (forgotCooldownSec > 0) {
      setForgotError(`Yeni bir kod istemeden önce lütfen ${forgotCooldownSec} saniye bekleyiniz.`);
      return;
    }

    setIsForgotSubmitting(true);
    try {
      const targetRole = activeRole === "yonetici" ? "yonetici" : "ogrenci";
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: cleanEmail,
          role: targetRole,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: string;
        error?: string;
        retryAfter?: number;
      };

      if (!res.ok || !data.ok) {
        if (typeof data.retryAfter === "number" && data.retryAfter > 0) {
          setForgotCooldownSec(data.retryAfter);
        }
        setForgotError(data.error || "Şifre sıfırlama talebi işlenemedi.");
        return;
      }

      setForgotSuccess(
        data.message ||
          "Geçici şifreniz e-posta adresinize gönderildi. Lütfen gelen kutunuzu ve spam klasörünüzü kontrol ediniz."
      );
      setForgotCooldownSec(60);
      setUsername(cleanEmail);
      setPassword("");
    } catch {
      setForgotError("Sunucuya bağlanılamadı. Lütfen internet bağlantınızı kontrol ederek tekrar deneyiniz.");
    } finally {
      setIsForgotSubmitting(false);
    }
  };

  // Çıkış Yap: Hem React state'i hem LocalStorage'ı hem Supabase oturumunu temizler
  const handleLogout = async () => {
    await deactivateCurrentPushToken();
    trackGAEvent("logout", {
      role: currentUser?.role || "unknown",
      name: currentUser?.name || "Kullanıcı",
    });
    const prevRole = currentUser?.role || activeRole;
    const isRememberActive =
      typeof window !== "undefined"
        ? localStorage.getItem("yurtify_remember_me") !== "false" && rememberMe
        : rememberMe;

    setCurrentUser(null);
    setIsAuthChecking(false);
    setIsSuperAdminLogin(prevRole === "superadmin" && isRememberActive);
    const nextRole: Role = isRememberActive ? prevRole : "ogrenci";
    setActiveRole(nextRole);

    if (isRememberActive && typeof window !== "undefined") {
      const rememberedName =
        localStorage.getItem(`yurtify_remembered_username_${nextRole}`) ||
        localStorage.getItem("yurtify_remembered_username") ||
        "";
      setUsername(rememberedName);
    } else {
      setUsername("");
    }
    setPassword("");
    setErrorMessage("");
    if (typeof window !== "undefined") {
      setTabAuthToken(null);
      sessionStorage.removeItem("yurtify_session");
      localStorage.removeItem("yurtify_session");
      document.documentElement.classList.remove("has-session");
      if (window.location.search.includes("superadmin")) {
        window.history.replaceState({}, "", "/");
      }
    }
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
      });
    } catch { }
  };

  // ========================================================
  // 3. DOĞRUDAN SUPABASE CRUD İŞLEMLERİ
  // ========================================================

  // A. Yeni Yurt Ekle (Doğrudan Supabase'e yazar & veritabanından yeniler - Multi-Tenant İzolasyonlu)
  const handleCreateYurt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newYurt.ad.trim() || !newYurt.yetkiliAd.trim() || !newYurt.yetkiliEposta.trim()) {
      showToast("Lütfen zorunlu alanları (Yurt Adı, Yetkili Adı ve E-posta) doldurunuz.");
      return;
    }

    const uniqueId = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : undefined;

    const payload: Record<string, string | number> = {
      ad: newYurt.ad.trim(),
      sehir: newYurt.sehir,
      ilce: newYurt.ilce.trim() || "Merkez",
      adres: newYurt.adres.trim(),
      kapasite: Number(newYurt.kapasite) || 100,
      mevcut_ogrenci: 0,
      yetkili_ad: newYurt.yetkiliAd.trim(),
      yetkili_eposta: newYurt.yetkiliEposta.trim(),
      durum: "aktif",
      yurt_turu: newYurt.yurtTuru,
      admin_sifre: "mudur123456",
      admin_kullanici_adi: newYurt.yetkiliEposta.trim(),
      camasirhane_gunluk_limit: 2,
      camasirhane_yurt_gunluk_limit: 25,
    };
    if (uniqueId) payload.id = uniqueId;

    setIsAddModalOpen(false);
    showToast(`"${newYurt.ad}" veritabanına ekleniyor...`);

    try {
      const todayKey = getTodayDateKey();
      const createdYurtId = uniqueId || crypto.randomUUID();
      payload.id = createdYurtId;
      const res = await portalMutate("yurt_create", {
        yurt: payload,
        defaultMachines: [
          {
            id: `mach_${createdYurtId}_1`,
            yurt_id: createdYurtId,
            name: "Çamaşır Makinesi 1 (Zemin Kat)",
            tip: "Standart 9 Kg",
            tur: "yikama",
            kapasite_kg: 9,
            blok: "A Blok",
          },
          {
            id: `mach_${createdYurtId}_2`,
            yurt_id: createdYurtId,
            name: "Çamaşır Makinesi 2 (Zemin Kat)",
            tip: "Standart 9 Kg",
            tur: "yikama",
            kapasite_kg: 9,
            blok: "A Blok",
          },
          {
            id: `mach_${createdYurtId}_3`,
            yurt_id: createdYurtId,
            name: "Kurutma Makinesi 1 (Zemin Kat)",
            tip: "Kurutma 10 Kg",
            tur: "kurutma",
            kapasite_kg: 10,
            blok: "A Blok",
          },
        ],
        defaultMenu: {
          id: `menu_${createdYurtId}_${todayKey}`,
          yurt_id: createdYurtId,
          tarih: todayKey,
          gorunum_modu: "birlikte",
          aktif_ogun: "kahvalti",
          kalori_goster: true,
          gun_tipi: "haftaici",
          kahvalti_menu: "",
          kahvalti_saat: "07:30 - 10:00",
          kahvalti_kalori: "",
          aksam_menu: "",
          aksam_saat: "18:00 - 20:30",
          aksam_kalori: "",
          saatler: defaultDailyMenu.saatler,
        },
      });
      if (!res.ok) {
        showToast(`Hata: ${res.error || "Yurt eklenemedi"}`);
      } else {
        showToast(`"${newYurt.ad}" başarıyla veritabanına kaydedildi!`);
      }
    } catch (err: unknown) {
      console.error("Yurt ekleme hatası:", err);
    } finally {
      await fetchDbData();
    }

    setNewYurt({
      ad: "",
      sehir: "İstanbul",
      ilce: "",
      adres: "",
      kapasite: 200,
      yetkiliAd: "",
      yetkiliEposta: "",
      yurtTuru: "Kız Öğrenci Yurdu",
    });
  };

  // B. Yurt Sil (Tüm bağlı verilerle birlikte tam temizleme)
  const deleteYurt = async (id: string, ad: string) => {
    if (!confirm(`"${ad}" yurdunu veritabanından kalıcı olarak silmek istediğinize emin misiniz?`)) return;

    showToast(`"${ad}" veritabanından siliniyor...`);
    try {
      const res = await portalMutate("yurt_delete", { id });
      if (!res.ok) {
        console.warn("Yurt silme hatası:", res.error);
      } else {
        showToast(`"${ad}" başarıyla silindi.`);
      }
    } catch (e) {
      console.warn("Yurt silme hatası:", e);
    } finally {
      await fetchDbData();
    }
  };

  // D. Yurt Bilgilerini Düzenle
  const handleOpenEditYurt = (yurt: Yurt) => {
    const isCurrentActiveYurt =
      currentUser?.selectedYurtId === yurt.id || yurtlar.length === 1;
    const syncedYurt: Yurt = {
      ...yurt,
      admin_kullanici_adi:
        yurt.admin_kullanici_adi ||
        (isCurrentActiveYurt ? yurtSettings.adminKullaniciAdi : "") ||
        yurt.yetkiliEposta,
    };
    setEditingYurt(syncedYurt);
    setIsEditModalOpen(true);
  };

  const handleUpdateYurt = async (updatedData: Partial<Yurt> & { id: string }) => {
    const nextAdminUsername = (
      updatedData.admin_kullanici_adi ||
      updatedData.yetkiliEposta ||
      ""
    ).trim();

    setYurtlar((prev) => {
      const updatedList = prev.map((y) =>
        y.id === updatedData.id
          ? {
              ...y,
              ...updatedData,
              admin_kullanici_adi: nextAdminUsername || y.admin_kullanici_adi,
            }
          : y
      );
      if (typeof window !== "undefined") {
        localStorage.setItem("yurtify_yurtlar", JSON.stringify(updatedList));
      }
      return updatedList;
    });

    if (currentUser?.selectedYurtId === updatedData.id || yurtlar.length === 1) {
      setYurtSettings((prev) => {
        const nextSettings = {
          ...prev,
          ad: updatedData.ad || prev.ad,
          yetkiliAd: updatedData.yetkiliAd || prev.yetkiliAd,
          adminEposta: updatedData.yetkiliEposta || prev.adminEposta,
          adminKullaniciAdi: nextAdminUsername || prev.adminKullaniciAdi,
          adminSifre: updatedData.admin_sifre || prev.adminSifre,
        };
        if (typeof window !== "undefined") {
          localStorage.setItem("yurtify_settings", JSON.stringify(nextSettings));
        }
        return nextSettings;
      });
    }

    try {
      const payload = {
        ad: updatedData.ad,
        sehir: updatedData.sehir,
        ilce: updatedData.ilce,
        adres: updatedData.adres,
        yurt_turu: updatedData.yurtTuru,
        durum: updatedData.durum,
        yetkili_ad: updatedData.yetkiliAd,
        yetkili_eposta: updatedData.yetkiliEposta,
        admin_kullanici_adi: nextAdminUsername,
      };

      const res = await portalMutate("yurt_update", {
        id: updatedData.id,
        yurtId: updatedData.id,
        fields: payload,
      });
      if (!res.ok) {
        console.error("Yurt güncelleme hatası:", res.error);
        showToast(`Yurt bilgileri kaydedilemedi: ${res.error || "Sunucu hatası"}`);
      } else {
        broadcastPortalSync(updatedData.id);
        await fetchDbData(updatedData.id);
      }
    } catch (err: unknown) {
      console.error("Yurt güncelleme işleminde hata:", err);
    }
  };

  // ==========================================
  // YÖNETİCİ OPERASYONEL FONKSİYONLARI
  // ==========================================

  // Çamaşırhane Sırası Fonksiyonları
  const handleSaveLaundry = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLaundry.ogrenciAd.trim() || !newLaundry.odaNo.trim()) {
      showToast("Lütfen öğrenci adı ve oda numarasını giriniz.");
      return;
    }

    const resolvedMachineName = resolveMachineName(newLaundry.makineNo, laundryMachines);

    const isConflict = laundrySlots.some(
      (s) =>
        s.tarih === newLaundry.tarih &&
        s.saatAraligi === newLaundry.saatAraligi &&
        resolveMachineName(s.makineNo, laundryMachines) === resolvedMachineName &&
        s.durum !== "İptal" &&
        s.durum !== "Tamamlandı"
    );

    if (isConflict) {
      showToast("Hata: Bu makine seçilen saatte doludur. Sıra oluşturulamaz.");
      return;
    }

    if (dailyLaundryLimit > 0) {
      const studentDayCount = laundrySlots.filter(
        (s) =>
          s.tarih === newLaundry.tarih &&
          s.ogrenciAd.toLowerCase() === newLaundry.ogrenciAd.trim().toLowerCase() &&
          s.durum !== "İptal"
      ).length;

      if (studentDayCount >= dailyLaundryLimit) {
        showToast(
          `Bilgi: ${newLaundry.ogrenciAd.trim()} için belirlenen günlük maksimum çamaşır sınırına (${dailyLaundryLimit} yıkama) ulaşıldı.`
        );
      }
    }

    if (dailyDormLaundryLimit > 0) {
      const dormDayCount = laundrySlots.filter(
        (s) => s.tarih === newLaundry.tarih && s.durum !== "İptal"
      ).length;

      if (dormDayCount >= dailyDormLaundryLimit) {
        showToast(
          `Bilgi: ${newLaundry.tarih} tarihi için yurt geneli günlük maksimum çamaşır kapasitesine (${dailyDormLaundryLimit} randevu) ulaşıldı.`
        );
      }
    }

    const { formattedRange } = parseSlotMinutes(newLaundry.saatAraligi);
    const dynamicStatus = getDynamicSlotStatus({
      tarih: newLaundry.tarih,
      saatAraligi: formattedRange,
      durum: newLaundry.durum,
    });

    const createdSlot: LaundrySlot = {
      id: `lnd-${Date.now()}`,
      ogrenciAd: newLaundry.ogrenciAd.trim(),
      odaNo: newLaundry.odaNo.trim(),
      makineNo: resolvedMachineName,
      tarih: newLaundry.tarih,
      saatAraligi: formattedRange,
      program: newLaundry.program,
      durum: dynamicStatus,
      not: newLaundry.not?.trim() || undefined,
    };

    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    createdSlot.yurtId = targetYurtId;
    const currentSlots = getLatestLaundrySlots(targetYurtId);
    const updated = [createdSlot, ...currentSlots.filter((s) => s.id !== createdSlot.id)];
    setLaundrySlots(updated);
    persistLaundrySlots(targetYurtId, updated);

    void portalMutate("laundry_add", {
      yurtId: targetYurtId,
      row: {
        id: createdSlot.id,
        yurt_id: targetYurtId,
        ogrenci_ad: createdSlot.ogrenciAd,
        oda_no: createdSlot.odaNo,
        makine_no: createdSlot.makineNo,
        tarih: createdSlot.tarih,
        saat_araligi: createdSlot.saatAraligi,
        program: createdSlot.program,
        durum: createdSlot.durum,
        not_bilgisi: createdSlot.not || null,
      },
    }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Randevu kaydedilemedi.");
    });

    setIsAddLaundryModalOpen(false);
    showToast(`${createdSlot.ogrenciAd} için çamaşırhane sırası oluşturuldu!`);
    setNewLaundry({
      ogrenciAd: "",
      odaNo: "",
      makineNo: "Makine 1 (A-1)",
      tarih: selectedLaundryDate,
      saatAraligi: "09:00 - 10:30",
      program: "Renkli & Karışık",
      durum: "Sırada",
      not: "",
    });
  };

  const persistLaundrySlots = (targetYurtId: string, slots: LaundrySlot[]) => {
    if (typeof window === "undefined") return;
    const serialized = JSON.stringify(slots);
    localStorage.setItem(`yurtify_${targetYurtId}_laundry`, serialized);
    localStorage.setItem(`yurtify_${targetYurtId}_laundry_slots`, serialized);
    localStorage.setItem("yurtify_laundry", serialized);
    localStorage.setItem("yurtify_laundry_slots", serialized);
  };

  const getLatestLaundrySlots = (targetYurtId?: string): LaundrySlot[] => {
    if (laundrySlots.length > 0) return laundrySlots;
    if (typeof window !== "undefined") {
      const keys = [
        ...(targetYurtId ? [`yurtify_${targetYurtId}_laundry`, `yurtify_${targetYurtId}_laundry_slots`] : []),
        "yurtify_laundry",
        "yurtify_laundry_slots",
      ];
      for (const k of keys) {
        try {
          const raw = localStorage.getItem(k);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) return parsed as LaundrySlot[];
          }
        } catch { }
      }
    }
    return laundrySlots;
  };

  const handleUpdateLaundryStatus = (id: string, newStatus: "Yıkanıyor" | "Sırada" | "Tamamlandı" | "İptal") => {
    const fallbackYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    const currentSlots = getLatestLaundrySlots(fallbackYurtId);
    const targetSlot = currentSlots.find((s) => s.id === id);
    const resolvedYurtId = targetSlot?.yurtId || fallbackYurtId;
    const updated = currentSlots.map((s) => (s.id === id ? { ...s, durum: newStatus } : s));
    setLaundrySlots(updated);
    persistLaundrySlots(resolvedYurtId, updated);
    void portalMutate("laundry_update_status", {
      yurtId: resolvedYurtId,
      id,
      durum: newStatus,
    }).then((res) => {
      if (res.ok) broadcastPortalSync(resolvedYurtId);
      else showToast(res.error || "Randevu durumu güncellenemedi.");
    });

    if (targetSlot?.ogrenciAd && !targetSlot.not?.includes("Yedek")) {
      const targetYurtId = targetSlot.yurtId || currentUser?.selectedYurtId || yurtlar[0]?.id;
      if (newStatus === "Yıkanıyor") {
        sendPushNotification({
          yurtId: targetYurtId,
          targetRole: "ogrenci",
          targetName: targetSlot.ogrenciAd,
          category: "laundry_reminder",
          title: "Çamaşırhane Sıranız Başladı",
          body: `${cleanMachineName(targetSlot.makineNo)} (${targetSlot.saatAraligi}) kullanım sıranız başladı.`,
          url: "/",
        });
      } else if (newStatus === "Tamamlandı") {
        sendPushNotification({
          yurtId: targetYurtId,
          targetRole: "ogrenci",
          targetName: targetSlot.ogrenciAd,
          category: "laundry_finished",
          title: "Çamaşırınız Tamamlandı",
          body: `${cleanMachineName(targetSlot.makineNo)} (${targetSlot.saatAraligi}) yıkamayı tamamladı. Çamaşırlarınızı alabilirsiniz.`,
          url: "/",
        });
      }
    }

    showToast(`Çamaşır durumu güncellendi: ${newStatus}`);
  };

  // Çamaşırhane Randevu İptali ve Yedek Bekleme Sırasındaki İlk Öğrenciyi Asil Randevuya Yükseltme
  const cancelAndPromoteLaundrySlot = (slotId: string, customYurtId?: string) => {
    const fallbackYurtId = customYurtId || currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    const currentSlots = getLatestLaundrySlots(fallbackYurtId);
    const cancelledSlot = currentSlots.find((s) => s.id === slotId);
    const remainingSlots = currentSlots.filter((s) => s.id !== slotId);
    const resolvedYurtId = customYurtId || cancelledSlot?.yurtId || fallbackYurtId;

    if (!cancelledSlot) {
      setLaundrySlots(remainingSlots);
      persistLaundrySlots(resolvedYurtId, remainingSlots);
      void portalMutate("laundry_cancel", {
        yurtId: resolvedYurtId,
        id: slotId,
      });
      showToast("Çamaşır sırası iptal edildi.");
      return;
    }

    // İptal edilen randevu asil randevu muydu?
    const isCancelledAsil = !cancelledSlot.not || !cancelledSlot.not.includes("Yedek");

    // Aynı makine, aynı tarih ve aynı saat dilimindeki diğer bekleme sırası randevularını bul
    const sameSlotWaitlist = remainingSlots
      .filter((s) =>
        cleanMachineName(s.makineNo) === cleanMachineName(cancelledSlot.makineNo) &&
        normalizeDateStr(s.tarih) === normalizeDateStr(cancelledSlot.tarih) &&
        s.saatAraligi === cancelledSlot.saatAraligi &&
        s.durum !== "İptal" &&
        s.durum !== "Tamamlandı"
      )
      .sort((a, b) => {
        const numA = parseInt(a.not?.match(/#(\d+)/)?.[1] || "999");
        const numB = parseInt(b.not?.match(/#(\d+)/)?.[1] || "999");
        return numA - numB;
      });

    let updatedSlots = remainingSlots;

    if (isCancelledAsil && sameSlotWaitlist.length > 0) {
      // 1. Sıradaki bekleyen öğrenciyi asil randevuya yükselt!
      const promotedSlot = sameSlotWaitlist[0];
      const dynamicStatus = getDynamicSlotStatus({
        tarih: promotedSlot.tarih,
        saatAraligi: promotedSlot.saatAraligi,
        durum: "Sırada",
      });

      updatedSlots = updatedSlots.map((s) => {
        if (s.id === promotedSlot.id) {
          return {
            ...s,
            durum: dynamicStatus,
            not: "Asil Randevuya Yükseltildi (Yedekten Onaylandı)",
          };
        }
        if (
          cleanMachineName(s.makineNo) === cleanMachineName(cancelledSlot.makineNo) &&
          normalizeDateStr(s.tarih) === normalizeDateStr(cancelledSlot.tarih) &&
          s.saatAraligi === cancelledSlot.saatAraligi &&
          s.not?.includes("Yedek")
        ) {
          const currentNum = parseInt(s.not.match(/#(\d+)/)?.[1] || "2");
          const newNum = Math.max(1, currentNum - 1);
          return {
            ...s,
            not: `Yedek Sıra (#${newNum})`,
          };
        }
        return s;
      });

      void portalMutate("laundry_cancel", {
        yurtId: resolvedYurtId,
        id: slotId,
        promotedSlot: {
          id: promotedSlot.id,
          durum: dynamicStatus,
          not_bilgisi: "Asil Randevuya Yükseltildi (Yedekten Onaylandı)",
        },
        reindexedWaitlist: sameSlotWaitlist.slice(1).map((otherWait, idx) => ({
          id: otherWait.id,
          not_bilgisi: `Yedek Sıra (#${idx + 1})`,
        })),
      });

      showToast(`Randevu silindi. Bekleme sırasındaki 1. öğrenci (${promotedSlot.ogrenciAd}) asil randevuya yükseltildi!`);
      sendPushNotification({
        yurtId: customYurtId || currentUser?.selectedYurtId || yurtlar[0]?.id,
        targetRole: "ogrenci",
        targetName: promotedSlot.ogrenciAd,
        category: "laundry_reminder",
        title: "Çamaşırhane Sıranız Onaylandı",
        body: `${cleanMachineName(promotedSlot.makineNo)} (${promotedSlot.saatAraligi}) için beklediğiniz randevu asil sıraya yükseltildi.`,
        url: "/",
      });
    } else {
      void portalMutate("laundry_cancel", {
        yurtId: resolvedYurtId,
        id: slotId,
      });
      showToast("Çamaşır sırası silindi.");
    }

    setLaundrySlots(updatedSlots);
    persistLaundrySlots(resolvedYurtId, updatedSlots);
  };

  const handleDeleteLaundry = (id: string) => {
    cancelAndPromoteLaundrySlot(id);
  };

  const openQuickAddLaundry = (machine: string, timeSlot: string, date: string) => {
    const resolvedMachine = resolveMachineName(machine, laundryMachines);
    setNewLaundry({
      ogrenciAd: "",
      odaNo: "",
      makineNo: resolvedMachine,
      tarih: date,
      saatAraligi: timeSlot,
      program: resolvedMachine.includes("Kurutma") ? "Kurutma & Havalandırma" : "Renkli & Karışık",
      durum: "Sırada",
      not: "",
    });
    setIsAddLaundryModalOpen(true);
  };

  // Makine Sayısı & Filo Yönetim Fonksiyonları
  const handleQuickSetCount = (type: "yikama" | "kurutma", delta: number) => {
    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    const currentWashing = laundryMachines.filter((m) => m.tur === "yikama" || m.tip.toLowerCase().includes("yıkama") || m.id.includes("Makine"));
    const currentDryers = laundryMachines.filter((m) => m.tur === "kurutma" || m.tip.toLowerCase().includes("kurutma") || m.id.includes("Kurutma"));

    if (type === "yikama") {
      const newCount = currentWashing.length + delta;
      if (newCount < 1) {
        showToast("En az 1 adet çamaşır yıkama makinesi bulunmalıdır.");
        return;
      }
      if (newCount > 30) {
        showToast("Maksimum 30 adet çamaşır makinesi belirlenebilir.");
        return;
      }

      const updatedWashing = [...currentWashing];
      if (delta > 0) {
        const nextNum = updatedWashing.length + 1;
        const block = nextNum <= 3 ? "A Blok" : nextNum <= 6 ? "B Blok" : "C Blok";
        const id = `mach_wash_${Date.now()}_${nextNum}`;
        const newMachine: LaundryMachine = {
          id,
          name: `Makine ${nextNum} (${block})`,
          tip: "Yıkama • 9 kg",
          tur: "yikama",
          kapasiteKg: 9,
        };
        updatedWashing.push(newMachine);

        void portalMutate("machine_add", {
          yurtId: targetYurtId,
          row: {
            id: newMachine.id,
            yurt_id: targetYurtId,
            name: newMachine.name,
            tip: newMachine.tip,
            tur: newMachine.tur,
            kapasite_kg: newMachine.kapasiteKg,
            blok: block,
          },
        });
      } else {
        const removed = updatedWashing.pop();
        if (removed) {
          void portalMutate("machine_delete", {
            yurtId: targetYurtId,
            id: removed.id,
          });
        }
      }

      const updatedAll = [...updatedWashing, ...currentDryers];
      setLaundryMachines(updatedAll);
      if (typeof window !== "undefined") {
        localStorage.setItem("yurtify_laundry_machines", JSON.stringify(updatedAll));
        localStorage.setItem(`yurtify_${targetYurtId}_laundry_machines`, JSON.stringify(updatedAll));
      }
      showToast(`Çamaşır yıkama makinesi sayısı ${updatedWashing.length} olarak güncellendi.`);
    } else {
      const newCount = currentDryers.length + delta;
      if (newCount < 0) return;
      if (newCount > 15) {
        showToast("Maksimum 15 adet kurutma makinesi belirlenebilir.");
        return;
      }

      const updatedDryers = [...currentDryers];
      if (delta > 0) {
        const nextNum = updatedDryers.length + 1;
        const id = `mach_dry_${Date.now()}_${nextNum}`;
        const newMachine: LaundryMachine = {
          id,
          name: `Kurutma ${nextNum} (Merkez)`,
          tip: "Kurutma • 10 kg",
          tur: "kurutma",
          kapasiteKg: 10,
        };
        updatedDryers.push(newMachine);

        void portalMutate("machine_add", {
          yurtId: targetYurtId,
          row: {
            id: newMachine.id,
            yurt_id: targetYurtId,
            name: newMachine.name,
            tip: newMachine.tip,
            tur: newMachine.tur,
            kapasite_kg: newMachine.kapasiteKg,
            blok: "Merkez",
          },
        });
      } else {
        const removed = updatedDryers.pop();
        if (removed) {
          void portalMutate("machine_delete", {
            yurtId: targetYurtId,
            id: removed.id,
          });
        }
      }

      const updatedAll = [...currentWashing, ...updatedDryers];
      setLaundryMachines(updatedAll);
      if (typeof window !== "undefined") {
        localStorage.setItem("yurtify_laundry_machines", JSON.stringify(updatedAll));
        localStorage.setItem(`yurtify_${targetYurtId}_laundry_machines`, JSON.stringify(updatedAll));
      }
      showToast(`Kurutma makinesi sayısı ${updatedDryers.length} olarak güncellendi.`);
    }
  };

  const handleAddCustomMachine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCustomMachine.name.trim()) {
      showToast("Lütfen geçerli bir makine adı giriniz.");
      return;
    }

    const cleanName = newCustomMachine.name.trim();
    const cleanBlok = (newCustomMachine.blok || "").trim();
    const displayName = cleanBlok ? `${cleanName} (${cleanBlok})` : cleanName;

    const parsedKapasite = typeof newCustomMachine.kapasiteKg === "string"
      ? parseFloat(newCustomMachine.kapasiteKg.trim())
      : Number(newCustomMachine.kapasiteKg ?? 0);
    const hasKapasite = !isNaN(parsedKapasite) && parsedKapasite > 0;

    const typeLabel = newCustomMachine.tur === "kurutma" ? "Kurutma" : "Yıkama";
    const tipText = hasKapasite
      ? `${typeLabel} • ${parsedKapasite} kg`
      : typeLabel;

    const createdMachine: LaundryMachine = {
      id: `mach_${Date.now()}`,
      name: displayName,
      tip: tipText,
      tur: newCustomMachine.tur,
      kapasiteKg: hasKapasite ? parsedKapasite : (newCustomMachine.tur === "kurutma" ? 10 : 9),
    };

    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    const updated = [...laundryMachines, createdMachine];
    setLaundryMachines(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem(`yurtify_${targetYurtId}_laundry_machines`, JSON.stringify(updated));
    }

    void portalMutate("machine_add", {
      yurtId: targetYurtId,
      row: {
        id: createdMachine.id,
        yurt_id: targetYurtId,
        name: createdMachine.name,
        tip: createdMachine.tip,
        tur: createdMachine.tur,
        kapasite_kg: createdMachine.kapasiteKg,
        blok: cleanBlok || null,
      },
    }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Makine veritabanına eklenemedi.");
    });

    setNewCustomMachine({ name: "", tur: "yikama", kapasiteKg: "", blok: "" });
    showToast(`"${createdMachine.name}" çamaşırhaneye eklendi.`);
  };

  const handleDeleteMachine = (id: string) => {
    if (laundryMachines.length <= 1) {
      showToast("En az 1 adet makine tanımlı kalmalıdır.");
      return;
    }
    const updated = laundryMachines.filter((m) => m.id !== id);
    setLaundryMachines(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_laundry_machines", JSON.stringify(updated));
    }
    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    void portalMutate("machine_delete", { yurtId: targetYurtId, id }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Makine silinemedi.");
    });
    showToast("Makine sistemden kaldırıldı.");
  };



  // 1. Yeni Öğrenci Kaydet
  const handleAddStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudent.adSoyad.trim() || !newStudent.odaNo.trim()) {
      showToast("Lütfen öğrenci adı ve oda numarasını eksiksiz giriniz.");
      return;
    }

    const targetRoom = (newStudent.odaNo || "").trim();
    const targetBed = (newStudent.yatakNo || "").trim();

    // Aynı oda ve aynı yatak kontrolü: Aynı yatağa birden fazla kişi yerleştirilemez
    const existingOccupant = students.find(
      (s) =>
        (s.odaNo || "").trim().toLowerCase() === targetRoom.toLowerCase() &&
        (s.yatakNo || "").trim().toLowerCase() === targetBed.toLowerCase()
    );

    if (existingOccupant) {
      showToast(`HATA: Oda ${targetRoom}, ${targetBed}. yatakta zaten "${existingOccupant.adSoyad}" kayıtlıdır! Aynı yatağa birden fazla kişi atanamaz.`);
      return;
    }

    const rawName = newStudent.adSoyad.trim();
    const cleanEmail = (newStudent.eposta || "").trim().toLowerCase();
    if (
      cleanEmail &&
      students.some((s) => (s.eposta || "").trim().toLowerCase() === cleanEmail)
    ) {
      showToast(`HATA: "${cleanEmail}" e-posta adresi başka bir öğrenciye zaten tanımlı!`);
      return;
    }

    // Yönetim şifre belirleyemez; isim, kullanıcı adı ve isteğe bağlı e-posta belirleyebilir
    const cleanUsername = (
      (newStudent.kullaniciAdi || "").trim() ||
      rawName
        .toLowerCase()
        .trim()
        .replace(/ğ/g, "g")
        .replace(/ü/g, "u")
        .replace(/ş/g, "s")
        .replace(/ı/g, "i")
        .replace(/ö/g, "o")
        .replace(/ç/g, "c")
        .replace(/\s+/g, ".")
        .replace(/[^a-z0-9.]/g, "")
    ).toLowerCase();

    // Yönetim şifre belirleyemez; sistem standart başlangıç şifresi atar, öğrenci profilinden dilediğinde değiştirebilir
    const initialDefaultPassword = "ogrenci123";

    const createdStudent: Student = {
      id: "std-" + Date.now(),
      adSoyad: rawName,
      kullaniciAdi: cleanUsername,
      eposta: cleanEmail,
      sifre: initialDefaultPassword,
      geciciSifreMi: true,
      odaNo: newStudent.odaNo,
      yatakNo: newStudent.yatakNo,
    };

    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    createdStudent.yurtId = targetYurtId;

    let currentList = students;
    if (typeof window !== "undefined") {
      try {
        const stored = localStorage.getItem(`yurtify_${targetYurtId}_students`) || localStorage.getItem("yurtify_students");
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            currentList = parsed;
          }
        }
      } catch { }
    }

    const updatedStudents = [
      createdStudent,
      ...currentList.filter(
        (s) =>
          s.id !== createdStudent.id &&
          (s.kullaniciAdi || "").toLowerCase() !== cleanUsername
      ),
    ];
    setStudents(updatedStudents);
    if (typeof window !== "undefined") {
      localStorage.setItem(`yurtify_${targetYurtId}_students`, JSON.stringify(updatedStudents));
    }

    void portalMutate("student_add", {
      yurtId: targetYurtId,
      mevcut_ogrenci: updatedStudents.length,
      row: {
        id: createdStudent.id,
        yurt_id: targetYurtId,
        ad_soyad: createdStudent.adSoyad,
        kullanici_adi: createdStudent.kullaniciAdi,
        eposta: cleanEmail || null,
        sifre: createdStudent.sifre,
        gecici_sifre_mi: true,
        oda_no: createdStudent.odaNo,
        yatak_no: createdStudent.yatakNo,
        kayit_tarihi: new Date().toISOString().split("T")[0],
      },
    }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Öğrenci veritabanına kaydedilemedi.");
    });

    // Oda doluluğunu 1 artır
    setRooms((prev) =>
      prev.map((r) => (r.odaNo === newStudent.odaNo ? { ...r, doluYatak: Math.min(r.kapasite, r.doluYatak + 1) } : r))
    );

    setIsAddStudentModalOpen(false);
    setNewStudent({
      adSoyad: "",
      kullaniciAdi: "",
      eposta: "",
      odaNo: "101",
      yatakNo: "1",
    });
    showToast(`"${createdStudent.adSoyad}" (Kullanıcı Adı: ${cleanUsername}) başarıyla kaydedildi!`);
  };

  // 1.B Öğrenci Bilgilerini Güncelle (Yönetici Düzenlemesi)
  const handleEditStudent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStudent) return;

    const targetRoom = (editingStudent.odaNo || "").trim();
    const targetBed = (editingStudent.yatakNo || "").trim();

    // Aynı oda ve aynı yatak kontrolü (düzenlenen öğrenci hariç)
    const existingOccupant = students.find(
      (s) =>
        s.id !== editingStudent.id &&
        (s.odaNo || "").trim().toLowerCase() === targetRoom.toLowerCase() &&
        (s.yatakNo || "").trim().toLowerCase() === targetBed.toLowerCase()
    );

    if (existingOccupant) {
      showToast(`HATA: Oda ${targetRoom}, ${targetBed}. yatakta zaten "${existingOccupant.adSoyad}" kayıtlıdır! Aynı yatağa birden fazla kişi atanamaz.`);
      return;
    }

    const cleanEmail = (editingStudent.eposta || "").trim().toLowerCase();
    if (
      cleanEmail &&
      students.some(
        (s) =>
          s.id !== editingStudent.id &&
          (s.eposta || "").trim().toLowerCase() === cleanEmail
      )
    ) {
      showToast(`HATA: "${cleanEmail}" e-posta adresi başka bir öğrenciye zaten tanımlı!`);
      return;
    }

    const oldStudent = students.find((s) => s.id === editingStudent.id);
    const sanitizedStudent: Student = {
      ...editingStudent,
      eposta: cleanEmail,
      sifre: oldStudent?.sifre || editingStudent.sifre || "",
    };

    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    const updated = students.map((s) => (s.id === editingStudent.id ? sanitizedStudent : s));
    setStudents(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_students", JSON.stringify(updated));
    }

    void portalMutate("student_update", {
      yurtId: targetYurtId,
      id: editingStudent.id,
      fields: {
        ad_soyad: sanitizedStudent.adSoyad,
        kullanici_adi: sanitizedStudent.kullaniciAdi,
        eposta: cleanEmail || null,
        oda_no: sanitizedStudent.odaNo,
        yatak_no: sanitizedStudent.yatakNo,
      },
    }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Öğrenci güncellenemedi.");
    });

    // Eğer oda değiştiyse odaların doluluklarını senkronize et
    if (oldStudent && oldStudent.odaNo !== editingStudent.odaNo) {
      setRooms((prev) =>
        prev.map((r) => {
          if (r.odaNo === oldStudent.odaNo) return { ...r, doluYatak: Math.max(0, r.doluYatak - 1) };
          if (r.odaNo === editingStudent.odaNo) return { ...r, doluYatak: Math.min(r.kapasite, r.doluYatak + 1) };
          return r;
        })
      );
    }

    setEditingStudent(null);
    showToast(`Öğrenci "${editingStudent.adSoyad}" bilgileri başarıyla güncellendi.`);
  };

  // 2. Öğrenci Sil
  const handleDeleteStudent = (id: string, name: string) => {
    if (!confirm(`"${name}" isimli öğrencinin kaydını silmek istediğinize emin misiniz?`)) return;

    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    const targetStudent = students.find((s) => s.id === id);
    const updated = students.filter((s) => s.id !== id);
    setStudents(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem(`yurtify_${targetYurtId}_students`, JSON.stringify(updated));
    }

    void portalMutate("student_delete", {
      yurtId: targetYurtId,
      id,
      mevcut_ogrenci: Math.max(0, updated.length),
    }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Öğrenci silinemedi.");
    });

    // Odanın doluluk sayısını 1 düşür
    if (targetStudent) {
      setRooms((prev) =>
        prev.map((r) => (r.odaNo === targetStudent.odaNo ? { ...r, doluYatak: Math.max(0, r.doluYatak - 1) } : r))
      );
    }
    showToast(`Öğrenci kaydı silindi: ${name}`);
  };

  // Öğrenci Kapasitesini Manuel Güncelle
  const handleUpdateCapacity = (newCap: number) => {
    const finalCap = Math.max(0, newCap);
    const updatedSettings = {
      ...yurtSettings,
      kapasite: finalCap,
    };
    setYurtSettings(updatedSettings);
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_settings", JSON.stringify(updatedSettings));
    }

    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id;
    if (yurtlar.length > 0) {
      const updatedYurtlar = yurtlar.map((y) =>
        y.id === targetYurtId || yurtlar.length === 1
          ? { ...y, kapasite: finalCap }
          : y
      );
      setYurtlar(updatedYurtlar);
      if (typeof window !== "undefined") {
        localStorage.setItem("yurtify_yurtlar", JSON.stringify(updatedYurtlar));
      }
    }

    if (targetYurtId) {
      void portalMutate("yurt_update_capacity", {
        yurtId: targetYurtId,
        kapasite: finalCap,
      }).then((res) => {
        if (res.ok) broadcastPortalSync(targetYurtId);
        else showToast(res.error || "Kapasite güncellenemedi.");
      });
    }

    showToast(`Yurt kapasitesi ${finalCap} öğrenci olarak güncellendi.`);
  };

  // ==========================================
  // ODA & YATAK YÖNETİMİ FONKSİYONLARI
  // ==========================================

  // A. Yeni Oda Ekle
  const handleAddRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoom.odaNo.trim()) {
      showToast("Lütfen oda numarasını giriniz.");
      return;
    }
    if (rooms.some((r) => r.odaNo === newRoom.odaNo.trim())) {
      showToast(`Hata: "Oda ${newRoom.odaNo}" zaten mevcut!`);
      return;
    }

    const createdRoom: Room = {
      id: "r-" + Date.now(),
      odaNo: newRoom.odaNo.trim(),
      blok: newRoom.blok,
      kat: Number(newRoom.kat) || 1,
      kapasite: Number(newRoom.kapasite) || 3,
      doluYatak: 0,
      odaTipi: newRoom.odaTipi,
      durum: "Aktif",
    };

    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    createdRoom.yurtId = targetYurtId;

    const updatedRooms = [...rooms, createdRoom];
    setRooms(updatedRooms);
    if (typeof window !== "undefined") {
      localStorage.setItem(`yurtify_${targetYurtId}_rooms`, JSON.stringify(updatedRooms));
    }

    void portalMutate("room_add", {
      yurtId: targetYurtId,
      row: {
        id: createdRoom.id,
        yurt_id: targetYurtId,
        oda_no: createdRoom.odaNo,
        blok: createdRoom.blok,
        kat: createdRoom.kat,
        kapasite: createdRoom.kapasite,
        dolu_yatak: 0,
        oda_tipi: createdRoom.odaTipi,
        durum: createdRoom.durum,
      },
    }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Oda veritabanına kaydedilemedi.");
    });

    setIsAddRoomModalOpen(false);
    setNewRoom({ odaNo: "", blok: "A Blok", kat: 1, kapasite: 3, odaTipi: "Standart Balkonlu" });
    showToast(`Oda ${createdRoom.odaNo} (${createdRoom.kapasite} Yataklı) başarıyla oluşturuldu!`);
  };

  // B. Oda Güncelle (Kapasite, Tip, Blok, Kat vb.)
  const handleUpdateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRoom) return;

    const updated = rooms.map((r) => (r.id === editingRoom.id ? editingRoom : r));
    setRooms(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_rooms", JSON.stringify(updated));
    }

    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    void portalMutate("room_update", {
      yurtId: targetYurtId,
      id: editingRoom.id,
      fields: {
        oda_no: editingRoom.odaNo,
        blok: editingRoom.blok,
        kat: editingRoom.kat,
        kapasite: editingRoom.kapasite,
        oda_tipi: editingRoom.odaTipi,
        durum: editingRoom.durum,
      },
    }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Oda güncellenemedi.");
    });

    setEditingRoom(null);
    showToast(`Oda ${editingRoom.odaNo} ayarları kaydedildi.`);
  };

  // C. Oda Sil
  const handleDeleteRoom = (id: string, odaNo: string) => {
    const studentsInRoom = students.filter((s) => s.odaNo === odaNo);
    if (studentsInRoom.length > 0) {
      showToast(`Oda ${odaNo} içinde kayıtlı ${studentsInRoom.length} öğrenci var! Önce öğrencileri başka odaya taşıyınız.`);
      return;
    }
    if (!confirm(`Oda ${odaNo}'i sistemden silmek istediğinize emin misiniz?`)) return;

    const updated = rooms.filter((r) => r.id !== id);
    setRooms(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_rooms", JSON.stringify(updated));
    }

    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    void portalMutate("room_delete", { yurtId: targetYurtId, id }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Oda silinemedi.");
    });
    showToast(`Oda ${odaNo} silindi.`);
  };

  // ==========================================
  // YEMEKHANE & YURT AYARLARI FONKSİYONLARI
  // ==========================================
  const syncMenuToDb = async (menuToSync: DailyMenuType) => {
    const todayKey = getTodayDateKey();
    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    const res = await portalMutate("menu_upsert", {
      yurtId: targetYurtId,
      row: {
        id: `menu_${targetYurtId}_${todayKey}`,
        yurt_id: targetYurtId,
        tarih: todayKey,
        gorunum_modu: menuToSync.gorunumModu,
        aktif_ogun: menuToSync.aktifOgun,
        kalori_goster: menuToSync.kaloriGoster,
        gun_tipi: menuToSync.gunTipi,
        kahvalti_menu: menuToSync.kahvalti,
        kahvalti_saat: menuToSync.kahvaltiSaat,
        kahvalti_kalori: menuToSync.kahvaltiKalori,
        aksam_menu: menuToSync.aksam,
        aksam_saat: menuToSync.aksamSaat,
        aksam_kalori: menuToSync.aksamKalori,
        saatler: menuToSync.saatler,
      },
    });
    if (!res.ok) {
      showToast(res.error || "Yemek menüsü veritabanına kaydedilemedi.");
      return false;
    }
    setPastMenusRefreshKey((prev) => prev + 1);
    broadcastPortalSync(targetYurtId);
    return true;
  };

  const requestMenuCalories = async (
    kahvaltiText: string,
    aksamText: string
  ): Promise<{ kahvaltiKalori: string; aksamKalori: string } | null> => {
    try {
      const res = await fetch("/api/ai/menu-calories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          kahvalti: kahvaltiText,
          aksam: aksamText,
        }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as {
        ok?: boolean;
        kahvalti?: { label?: string };
        aksam?: { label?: string };
      };
      if (!data.ok) return null;
      return {
        kahvaltiKalori: data.kahvalti?.label || "",
        aksamKalori: data.aksam?.label || "",
      };
    } catch {
      return null;
    }
  };

  const autoCalculateMealCalorie = async (mealType: "kahvalti" | "aksam", mealText: string) => {
    const trimmed = mealText.trim();
    if (!trimmed) return;
    setIsCalculatingCalories(true);
    try {
      const result = await requestMenuCalories(
        mealType === "kahvalti" ? trimmed : "",
        mealType === "aksam" ? trimmed : ""
      );
      if (!result) return;
      const computedLabel =
        mealType === "kahvalti" ? result.kahvaltiKalori : result.aksamKalori;
      if (!computedLabel) return;
      setDailyMenu((prev) => {
        const currentText = (mealType === "kahvalti" ? prev.kahvalti : prev.aksam).trim();
        if (currentText !== trimmed) return prev;
        return {
          ...prev,
          ...(mealType === "kahvalti"
            ? { kahvaltiKalori: computedLabel }
            : { aksamKalori: computedLabel }),
        };
      });
    } finally {
      setIsCalculatingCalories(false);
    }
  };

  const scheduleAutoCalorie = (mealType: "kahvalti" | "aksam", mealText: string) => {
    const existingTimer = autoCalorieTimersRef.current[mealType];
    if (existingTimer) {
      clearTimeout(existingTimer);
    }
    if (!mealText.trim()) return;
    autoCalorieTimersRef.current[mealType] = setTimeout(() => {
      void autoCalculateMealCalorie(mealType, mealText);
    }, 700);
  };

  const handleSaveMenu = async (e: React.FormEvent) => {
    e.preventDefault();
    const todayKey = getTodayDateKey();
    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";

    let nextKahvaltiKalori = dailyMenu.kahvalti.trim() ? dailyMenu.kahvaltiKalori : "";
    let nextAksamKalori = dailyMenu.aksam.trim() ? dailyMenu.aksamKalori : "";

    const needsKahvaltiCalc = Boolean(dailyMenu.kahvalti.trim() && !nextKahvaltiKalori.trim());
    const needsAksamCalc = Boolean(dailyMenu.aksam.trim() && !nextAksamKalori.trim());

    if (needsKahvaltiCalc || needsAksamCalc) {
      setIsCalculatingCalories(true);
      try {
        const calc = await requestMenuCalories(
          needsKahvaltiCalc ? dailyMenu.kahvalti : "",
          needsAksamCalc ? dailyMenu.aksam : ""
        );
        if (calc) {
          if (needsKahvaltiCalc && calc.kahvaltiKalori) {
            nextKahvaltiKalori = calc.kahvaltiKalori;
          }
          if (needsAksamCalc && calc.aksamKalori) {
            nextAksamKalori = calc.aksamKalori;
          }
        }
      } finally {
        setIsCalculatingCalories(false);
      }
    }

    const updated = {
      ...dailyMenu,
      kahvaltiKalori: nextKahvaltiKalori,
      aksamKalori: nextAksamKalori,
      tarih: todayKey,
    };
    setDailyMenu(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem(`yurtify_${targetYurtId}_menu`, JSON.stringify(updated));
      localStorage.setItem("yurtify_menu", JSON.stringify(updated));
    }

    syncMenuToDb(updated);
    showToast("Günün yemek menüsü güncellendi ve öğrencilere yayınlandı!");
    sendPushNotification({
      yurtId: targetYurtId,
      targetRole: "ogrenci",
      category: "menu",
      title: "Günün Yemek Menüsü Güncellendi",
      body:
        updated.gorunumModu === "tek" && updated.aktifOgun === "kahvalti"
          ? `Kahvaltı (${updated.kahvaltiSaat}): ${updated.kahvalti.slice(0, 100)}`
          : updated.gorunumModu === "tek" && updated.aktifOgun === "aksam"
            ? `Akşam Yemeği (${updated.aksamSaat}): ${updated.aksam.slice(0, 100)}`
            : `Kahvaltı ve Akşam Yemeği menüsü güncellendi. Günün menüsünü görüntüleyebilirsiniz.`,
      url: "/",
    });
  };

  const handleManualResetMenu = () => {
    if (confirm("Bugünün yemek menüsü sıfırlansın mı? Sabah ve akşam menü içerikleri temizlenecektir.")) {
      const reset = getResetDailyMenu(dailyMenu);
      setDailyMenu(reset);
      if (typeof window !== "undefined") {
        localStorage.setItem("yurtify_menu", JSON.stringify(reset));
      }
      syncMenuToDb(reset);
      showToast("Günün yemek menüsü sıfırlandı.");
    }
  };

  // Öğün bazlı yemek katılım tercihini kaydet (Öğrenci Kahvaltı / Akşam Varım - Yokum tercihi)
  const handleSaveMealAttendance = async (
    status: "var" | "yok",
    mealType: "kahvalti" | "aksam" = "aksam",
    studentName?: string,
    studentKey?: string
  ): Promise<boolean> => {
    const isTargetMealPublished = Boolean(
      dailyMenu &&
        (mealType === "kahvalti"
          ? (dailyMenu.gorunumModu === "birlikte" || dailyMenu.aktifOgun === "kahvalti") &&
            Boolean(dailyMenu.kahvalti?.trim())
          : (dailyMenu.gorunumModu === "birlikte" || dailyMenu.aktifOgun === "aksam") &&
            Boolean(dailyMenu.aksam?.trim()))
    );

    if (!isTargetMealPublished) {
      showToast("Bu öğünün menüsü henüz yayınlanmadığı için katılım tercihi kaydedilemez.");
      return false;
    }

    const today = getTodayDateKey();
    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    const sName = studentName || currentUser?.name || "Öğrenci";
    const matchedStudent = students.find(
      (s) => (s.adSoyad || "").trim().toLowerCase() === sName.trim().toLowerCase()
    );
    const sKey =
      studentKey ||
      (matchedStudent?.id ? `std:${matchedStudent.id}` : "") ||
      (matchedStudent?.eposta || "").trim().toLowerCase() ||
      (matchedStudent?.kullaniciAdi || "").trim().toLowerCase() ||
      sName.trim().toLowerCase();

    let current = mealAttendance;
    if (typeof window !== "undefined") {
      try {
        const raw =
          localStorage.getItem(`yurtify_${targetYurtId}_meal_attendance`) ||
          localStorage.getItem("yurtify_meal_attendance");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) current = parsed;
        }
      } catch { }
    }

    const filtered = current.filter(
      (r) =>
        !(
          r.date === today &&
          (r.mealType || "aksam") === mealType &&
          (r.studentKey.toLowerCase() === sKey.toLowerCase() ||
            r.studentName.toLowerCase() === sName.toLowerCase())
        )
    );

    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

    const newRecord: MealAttendanceRecord = {
      id: `att-${Date.now()}`,
      studentKey: sKey,
      studentName: sName,
      date: today,
      mealType: mealType,
      status: status,
      updatedAt: timeStr,
    };

    const updated = [newRecord, ...filtered];
    setMealAttendance(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem(`yurtify_${targetYurtId}_meal_attendance`, JSON.stringify(updated));
    }

    const res = await portalMutate("meal_attendance_upsert", {
      yurtId: targetYurtId,
      row: {
        id: newRecord.id,
        yurt_id: targetYurtId,
        student_key: newRecord.studentKey,
        student_name: newRecord.studentName,
        date: newRecord.date,
        meal_type: mealType,
        status: newRecord.status,
        updated_at: newRecord.updatedAt,
      },
    });

    if (!res.ok) {
      setMealAttendance(current);
      if (typeof window !== "undefined") {
        localStorage.setItem(`yurtify_${targetYurtId}_meal_attendance`, JSON.stringify(current));
      }
      showToast(res.error || "Yemek katılım tercihi sunucuya kaydedilemedi. Lütfen sayfayı yenileyip tekrar deneyiniz.");
      return false;
    }

    return true;
  };

  // Günün Yemek Menüsünü Puanlama & Yorum Kaydetme (Öğrenci)
  const handleSaveMealRating = async (rating: number, comment: string) => {
    const today = getTodayDateKey();
    const isMenuPublished = Boolean(
      dailyMenu &&
      (!dailyMenu.tarih || dailyMenu.tarih === today) &&
      (dailyMenu.gorunumModu === "tek"
        ? (dailyMenu.aktifOgun === "kahvalti"
            ? Boolean(dailyMenu.kahvalti?.trim())
            : Boolean(dailyMenu.aksam?.trim()))
        : Boolean(dailyMenu.kahvalti?.trim() || dailyMenu.aksam?.trim()))
    );

    if (!isMenuPublished) {
      showToast("Günün yemek menüsü yayınlanmadan değerlendirme yapılamaz.");
      return;
    }

    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    const sName = currentUser?.name || "Öğrenci";
    const currentStudent = students.find((s) => s.adSoyad.trim().toLowerCase() === sName.trim().toLowerCase());

    const newRatingRecord: MealRatingRecord = {
      id: createEntityId("rating", true),
      studentName: sName,
      odaNo: currentStudent?.odaNo || "",
      rating,
      comment: comment.trim(),
      date: today,
      createdAt: new Date().toISOString(),
      yurtId: targetYurtId,
    };

    const currentRatings = mealRatings.filter(
      (r) => !(r.date === today && r.studentName.trim().toLowerCase() === sName.trim().toLowerCase())
    );
    const updatedRatings = [newRatingRecord, ...currentRatings];
    setMealRatings(updatedRatings);

    if (typeof window !== "undefined") {
      localStorage.setItem(`yurtify_${targetYurtId}_meal_ratings`, JSON.stringify(updatedRatings));
      localStorage.setItem("yurtify_meal_ratings", JSON.stringify(updatedRatings));
    }

    trackGAEvent("meal_rating_submitted", {
      rating,
      has_comment: !!comment.trim(),
      student_room: currentStudent?.odaNo || "",
      yurt_id: targetYurtId,
    });

    recordUserActivity({
      userId: currentStudent?.id || sName,
      userName: sName,
      userRole: "ogrenci",
      roomNo: currentStudent?.odaNo || "",
      yurtName: currentUser?.selectedYurtName || yurtSettings.ad,
      actionType: "meal_rating",
      actionTitle: "Yemekhane Menüsünü Puanladı",
      actionDetail: `Puan: ${rating} Yıldız • Yorum: "${comment.trim() || 'Yorumsuz'}"`,
      gaEventName: "meal_rating_submitted",
    });

    const updatedSaatler = {
      ...(dailyMenu.saatler || {}),
      ratings: updatedRatings,
    };
    await portalMutate("meal_rating_upsert", {
      yurtId: targetYurtId,
      row: {
        id: `menu_${targetYurtId}_${today}`,
        yurt_id: targetYurtId,
        tarih: today,
        gorunum_modu: dailyMenu.gorunumModu,
        aktif_ogun: dailyMenu.aktifOgun,
        kalori_goster: dailyMenu.kaloriGoster,
        gun_tipi: dailyMenu.gunTipi,
        kahvalti_menu: dailyMenu.kahvalti,
        kahvalti_saat: dailyMenu.kahvaltiSaat,
        kahvalti_kalori: dailyMenu.kahvaltiKalori,
        aksam_menu: dailyMenu.aksam,
        aksam_saat: dailyMenu.aksamSaat,
        aksam_kalori: dailyMenu.aksamKalori,
        saatler: updatedSaatler,
      },
    });
  };

  // Mutfak Stok Yönetimi (Yapay Zeka Menü & Maliyet Planlayıcı)
  const sortKitchenStock = (items: KitchenStockItem[]) =>
    [...items].sort((a, b) => a.malzemeAdi.localeCompare(b.malzemeAdi, "tr-TR"));

  const getTargetStockYurtId = () =>
    currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";

  const toDbStockRow = (item: KitchenStockItem, yurtId: string) => ({
    id: item.id,
    yurt_id: yurtId,
    malzeme_adi: item.malzemeAdi,
    kategori: item.kategori,
    miktar: item.miktar,
    birim: item.birim,
    kritik_esik: item.kritikEsik,
    birim_fiyat: item.birimFiyat,
    son_guncelleme: item.sonGuncelleme || new Date().toISOString(),
  });

  const handleAddKitchenStock = async (
    item: Omit<KitchenStockItem, "id" | "yurtId" | "sonGuncelleme">
  ): Promise<{ ok: boolean; error?: string; mode?: "created" | "updated" }> => {
    const targetYurtId = getTargetStockYurtId();
    const nowIso = new Date().toISOString();
    const normalizedName = item.malzemeAdi.trim().toLocaleLowerCase("tr-TR");
    const existingItem = kitchenStock.find(
      (s) => s.malzemeAdi.trim().toLocaleLowerCase("tr-TR") === normalizedName
    );

    const savedItem: KitchenStockItem = existingItem
      ? {
          ...existingItem,
          kategori: item.kategori,
          miktar: Math.round((existingItem.miktar + item.miktar) * 100) / 100,
          birim: item.birim,
          kritikEsik: item.kritikEsik,
          birimFiyat: item.birimFiyat,
          sonGuncelleme: nowIso,
        }
      : {
          ...item,
          id: createEntityId("stk", true),
          yurtId: targetYurtId,
          sonGuncelleme: nowIso,
        };

    setKitchenStock((prev) => {
      const filtered = prev.filter((s) => s.id !== savedItem.id);
      return sortKitchenStock([...filtered, savedItem]);
    });

    const res = await portalMutate("stock_upsert", {
      yurtId: targetYurtId,
      row: toDbStockRow(savedItem, targetYurtId),
    });

    if (!res.ok) {
      setKitchenStock((prev) => {
        const withoutSaved = prev.filter((s) => s.id !== savedItem.id);
        return existingItem ? sortKitchenStock([...withoutSaved, existingItem]) : withoutSaved;
      });
      return { ok: false, error: res.error || "Malzeme veritabanına kaydedilemedi." };
    }

    return { ok: true, mode: existingItem ? "updated" : "created" };
  };

  const handleUpdateKitchenStock = async (
    updatedItem: KitchenStockItem
  ): Promise<{ ok: boolean; error?: string }> => {
    const targetYurtId = getTargetStockYurtId();
    const nowIso = new Date().toISOString();
    const prevSnapshot = kitchenStock.find((s) => s.id === updatedItem.id);
    const itemToSave: KitchenStockItem = {
      ...updatedItem,
      yurtId: targetYurtId,
      sonGuncelleme: nowIso,
    };

    setKitchenStock((prev) =>
      sortKitchenStock(prev.map((s) => (s.id === itemToSave.id ? itemToSave : s)))
    );

    const res = await portalMutate("stock_upsert", {
      yurtId: targetYurtId,
      row: toDbStockRow(itemToSave, targetYurtId),
    });

    if (!res.ok) {
      if (prevSnapshot) {
        setKitchenStock((prev) =>
          sortKitchenStock(prev.map((s) => (s.id === prevSnapshot.id ? prevSnapshot : s)))
        );
      }
      return { ok: false, error: res.error || "Malzeme güncellenemedi." };
    }

    if (itemToSave.miktar <= itemToSave.kritikEsik) {
      showToast(
        `Stok Alarmı: ${itemToSave.malzemeAdi} kritik seviyede (${itemToSave.miktar} ${itemToSave.birim}).`
      );
    }

    return { ok: true };
  };

  const handleSeedDefaultKitchenStock = async (): Promise<{
    ok: boolean;
    addedCount: number;
    error?: string;
  }> => {
    const targetYurtId = getTargetStockYurtId();
    const nowIso = new Date().toISOString();
    const existingNames = new Set(
      kitchenStock.map((s) => s.malzemeAdi.trim().toLocaleLowerCase("tr-TR"))
    );

    const newItems: KitchenStockItem[] = DEFAULT_KITCHEN_STOCK_ITEMS.filter(
      (tpl) => !existingNames.has(tpl.malzemeAdi.trim().toLocaleLowerCase("tr-TR"))
    ).map((tpl, idx) => ({
      id: `${createEntityId("stk", true)}-${idx}`,
      yurtId: targetYurtId,
      malzemeAdi: tpl.malzemeAdi,
      kategori: tpl.kategori,
      miktar: tpl.miktar,
      birim: tpl.birim,
      kritikEsik: tpl.kritikEsik,
      birimFiyat: tpl.birimFiyat,
      sonGuncelleme: nowIso,
    }));

    if (newItems.length === 0) {
      return { ok: true, addedCount: 0 };
    }

    const addedIds = new Set(newItems.map((i) => i.id));
    setKitchenStock((prev) => sortKitchenStock([...prev, ...newItems]));

    const res = await portalMutate("stock_upsert_bulk", {
      yurtId: targetYurtId,
      rows: newItems.map((item) => toDbStockRow(item, targetYurtId)),
    });

    if (!res.ok) {
      setKitchenStock((prev) => prev.filter((s) => !addedIds.has(s.id)));
      return {
        ok: false,
        addedCount: 0,
        error: res.error || "Temel mutfak stokları yüklenemedi.",
      };
    }

    return { ok: true, addedCount: newItems.length };
  };

  const handleUpdateKitchenStockQuantity = async (id: string, nextQuantity: number) => {
    const nowIso = new Date().toISOString();
    const prevSnapshot = kitchenStock.find((s) => s.id === id);

    setKitchenStock((prev) =>
      prev.map((s) => (s.id === id ? { ...s, miktar: nextQuantity, sonGuncelleme: nowIso } : s))
    );

    if (prevSnapshot && nextQuantity <= prevSnapshot.kritikEsik) {
      showToast(
        `Stok Alarmı: ${prevSnapshot.malzemeAdi} kritik seviyeye düştü (${nextQuantity} ${prevSnapshot.birim}).`
      );
    }

    const targetYurtId = getTargetStockYurtId();
    const res = await portalMutate("stock_update_qty", {
      yurtId: targetYurtId,
      id,
      miktar: nextQuantity,
      son_guncelleme: nowIso,
    });

    if (!res.ok && prevSnapshot) {
      setKitchenStock((prev) => prev.map((s) => (s.id === id ? prevSnapshot : s)));
      showToast(res.error || "Stok miktarı güncellenemedi.");
    }
  };

  const handleDeleteKitchenStock = async (id: string) => {
    const prevSnapshot = kitchenStock.find((s) => s.id === id);
    setKitchenStock((prev) => prev.filter((s) => s.id !== id));

    const targetYurtId = getTargetStockYurtId();
    const res = await portalMutate("stock_delete", { yurtId: targetYurtId, id });
    if (!res.ok && prevSnapshot) {
      setKitchenStock((prev) => sortKitchenStock([...prev, prevSnapshot]));
      showToast(res.error || "Malzeme silinemedi.");
      return;
    }
    showToast("Malzeme stoktan kaldırıldı.");
  };

  const handleDeductKitchenStockBulk = async (
    usages: Array<{ stokId: string; amount: number }>
  ) => {
    const targetYurtId = getTargetStockYurtId();
    const nowIso = new Date().toISOString();
    const usageMap = new Map<string, number>();
    usages.forEach((u) => {
      usageMap.set(u.stokId, (usageMap.get(u.stokId) || 0) + u.amount);
    });

    const prevSnapshot = kitchenStock;
    const newlyCritical: KitchenStockItem[] = [];
    const nextList = kitchenStock.map((item) => {
      const deduct = usageMap.get(item.id);
      if (!deduct) return item;
      const nextMiktar = Math.max(0, Math.round((item.miktar - deduct) * 100) / 100);
      if (nextMiktar <= item.kritikEsik) {
        newlyCritical.push({ ...item, miktar: nextMiktar });
      }
      return { ...item, miktar: nextMiktar, sonGuncelleme: nowIso };
    });

    setKitchenStock(nextList);

    const bulkUpdates = nextList
      .filter((item) => usageMap.has(item.id))
      .map((item) => ({
        id: item.id,
        miktar: item.miktar,
        son_guncelleme: nowIso,
      }));
    if (bulkUpdates.length > 0) {
      const res = await portalMutate("stock_deduct_bulk", {
        yurtId: targetYurtId,
        updates: bulkUpdates,
      });
      if (!res.ok) {
        setKitchenStock(prevSnapshot);
        showToast(res.error || "Stok düşümü kaydedilemedi.");
        return;
      }
    }

    if (newlyCritical.length > 0) {
      const names = newlyCritical
        .map((c) => `${c.malzemeAdi} (${c.miktar} ${c.birim})`)
        .join(", ");
      sendPushNotification({
        yurtId: targetYurtId,
        targetRole: "yonetici",
        category: "menu",
        title: "Mutfak Stok Alarmı",
        body: `Kritik seviye uyarısı: ${names}`,
        url: "/",
      });
    }
  };

  const handleApplyAiMenuToForm = async (mealType: "aksam" | "kahvalti", dishesText: string) => {
    setDailyMenu((prev) => ({
      ...prev,
      gorunumModu: prev.gorunumModu === "birlikte" ? "birlikte" : "tek",
      aktifOgun: mealType,
      ...(mealType === "kahvalti"
        ? { kahvalti: dishesText, kahvaltiKalori: "" }
        : { aksam: dishesText, aksamKalori: "" }),
    }));
    const calc = await requestMenuCalories(
      mealType === "kahvalti" ? dishesText : "",
      mealType === "aksam" ? dishesText : ""
    );
    if (calc) {
      setDailyMenu((prev) => ({
        ...prev,
        ...(mealType === "kahvalti" && calc.kahvaltiKalori
          ? { kahvaltiKalori: calc.kahvaltiKalori }
          : {}),
        ...(mealType === "aksam" && calc.aksamKalori
          ? { aksamKalori: calc.aksamKalori }
          : {}),
      }));
    }
  };

  const handleSelectMealMode = (mode: "kahvalti" | "aksam" | "birlikte") => {
    let updated;
    if (mode === "birlikte") {
      updated = { ...dailyMenu, gorunumModu: "birlikte" as const };
      showToast("Görünüm modu: Her iki öğün de aktif.");
    } else {
      updated = { ...dailyMenu, gorunumModu: "tek" as const, aktifOgun: mode };
      showToast(`Tek öğün modu: ${mode === "kahvalti" ? "Sabah Kahvaltısı" : "Akşam Yemeği"} seçildi.`);
    }
    setDailyMenu(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_menu", JSON.stringify(updated));
    }
    syncMenuToDb(updated);
  };

  const handleToggleGunTipi = (tip: "haftaici" | "haftasonu" | "ozelgun") => {
    const currentSaatler = dailyMenu.saatler || {
      haftaici: { kahvalti: "07:30 - 10:00", aksam: "18:00 - 20:30" },
      haftasonu: { kahvalti: "08:30 - 11:30", aksam: "18:30 - 21:00" },
      ozelgun: { kahvalti: "09:00 - 12:00", aksam: "19:00 - 21:30" },
    };
    const activeSaatler = currentSaatler[tip] || currentSaatler.haftaici;
    const updated = {
      ...dailyMenu,
      gunTipi: tip,
      kahvaltiSaat: activeSaatler.kahvalti,
      aksamSaat: activeSaatler.aksam,
      saatler: currentSaatler,
    };
    setDailyMenu(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_menu", JSON.stringify(updated));
    }
    syncMenuToDb(updated);
    const tipLabels = {
      haftaici: "Hafta İçi",
      haftasonu: "Hafta Sonu",
      ozelgun: "Bayram / Özel Gün",
    };
    showToast(`Yemek saati tarifesi seçildi: ${tipLabels[tip]}`);
  };

  const handleToggleYemekSetting = async (key: "yemekKatilimAktif" | "yemekDegerlendirmeAktif") => {
    const prevVal = yurtSettings[key] !== false;
    const nextVal = !prevVal;
    const updated = {
      ...yurtSettings,
      [key]: nextVal,
    };
    setYurtSettings(updated);
    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_settings", JSON.stringify(updated));
      localStorage.setItem(`yurtify_${targetYurtId}_settings`, JSON.stringify(updated));
    }

    const dbField = key === "yemekKatilimAktif" ? "yemek_katilim_aktif" : "yemek_degerlendirme_aktif";
    const res = await portalMutate("yurt_update", {
      id: targetYurtId,
      yurtId: targetYurtId,
      fields: { [dbField]: nextVal },
    });

    if (!res.ok) {
      const reverted = { ...updated, [key]: prevVal };
      setYurtSettings(reverted);
      if (typeof window !== "undefined") {
        localStorage.setItem("yurtify_settings", JSON.stringify(reverted));
        localStorage.setItem(`yurtify_${targetYurtId}_settings`, JSON.stringify(reverted));
      }
      showToast(res.error || "Ayar sunucuya kaydedilemedi.");
      return;
    }

    broadcastPortalSync(targetYurtId);
    const label = key === "yemekKatilimAktif" ? "Katılım bildirimi" : "Yemek değerlendirme sistemi";
    const statusLabel = nextVal ? "açıldı" : "kapatıldı";
    showToast(`${label} ${statusLabel}.`);
  };

  const handleUpdateScheduleTimes = (
    tip: "haftaici" | "haftasonu" | "ozelgun",
    field: "kahvalti" | "aksam",
    value: string
  ) => {
    const currentSaatler = dailyMenu.saatler || {
      haftaici: { kahvalti: "07:30 - 10:00", aksam: "18:00 - 20:30" },
      haftasonu: { kahvalti: "08:30 - 11:30", aksam: "18:30 - 21:00" },
      ozelgun: { kahvalti: "09:00 - 12:00", aksam: "19:00 - 21:30" },
    };
    const newSaatler = {
      ...currentSaatler,
      [tip]: {
        ...currentSaatler[tip],
        [field]: value,
      },
    };
    const updated = {
      ...dailyMenu,
      saatler: newSaatler,
      kahvaltiSaat: (dailyMenu.gunTipi || "haftaici") === tip && field === "kahvalti" ? value : dailyMenu.kahvaltiSaat,
      aksamSaat: (dailyMenu.gunTipi || "haftaici") === tip && field === "aksam" ? value : dailyMenu.aksamSaat,
    };
    setDailyMenu(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_menu", JSON.stringify(updated));
    }
    syncMenuToDb(updated);
  };

  const formatDisplayHours = (rangeStr: string) => {
    if (!rangeStr) return rangeStr;
    return rangeStr
      .split("-")
      .map((part) => {
        const trimmed = part.trim();
        const [h, m] = trimmed.split(":");
        if (h !== undefined && m !== undefined) {
          return `${h.padStart(2, "0")}:${m.padStart(2, "0")}`;
        }
        return trimmed;
      })
      .join(" - ");
  };

  const openTimePicker = (
    tip: "haftaici" | "haftasonu" | "ozelgun",
    field: "kahvalti" | "aksam",
    title: string
  ) => {
    const currentTimeStr =
      dailyMenu.saatler?.[tip]?.[field] ||
      (field === "kahvalti" ? "07:30 - 10:00" : "18:00 - 20:30");

    const parts = currentTimeStr.split("-").map((s) => s.trim());
    let sH = field === "kahvalti" ? 7 : 18;
    let sM = field === "kahvalti" ? 30 : 0;
    let eH = field === "kahvalti" ? 10 : 20;
    let eM = field === "kahvalti" ? 0 : 30;

    if (parts.length >= 1 && parts[0].includes(":")) {
      const [h, m] = parts[0].split(":").map((v) => parseInt(v, 10));
      if (!isNaN(h)) sH = Math.min(23, Math.max(0, h));
      if (!isNaN(m)) sM = Math.min(55, Math.max(0, Math.round(m / 5) * 5));
    }
    if (parts.length >= 2 && parts[1].includes(":")) {
      const [h, m] = parts[1].split(":").map((v) => parseInt(v, 10));
      if (!isNaN(h)) eH = Math.min(23, Math.max(0, h));
      if (!isNaN(m)) eM = Math.min(55, Math.max(0, Math.round(m / 5) * 5));
    }

    setTimePickerModal({
      isOpen: true,
      tip,
      field,
      title,
      startHour: sH,
      startMinute: sM,
      endHour: eH,
      endMinute: eM,
    });
  };

  const handleApplyTimePicker = (
    overrideSH?: number,
    overrideSM?: number,
    overrideEH?: number,
    overrideEM?: number
  ) => {
    const finalSH = typeof overrideSH === "number" ? overrideSH : timePickerModal.startHour;
    const finalSM = typeof overrideSM === "number" ? overrideSM : timePickerModal.startMinute;
    const finalEH = typeof overrideEH === "number" ? overrideEH : timePickerModal.endHour;
    const finalEM = typeof overrideEM === "number" ? overrideEM : timePickerModal.endMinute;

    const sH = String(finalSH).padStart(2, "0");
    const sM = String(finalSM).padStart(2, "0");
    const eH = String(finalEH).padStart(2, "0");
    const eM = String(finalEM).padStart(2, "0");
    const formatted = `${sH}:${sM} - ${eH}:${eM}`;

    handleUpdateScheduleTimes(timePickerModal.tip, timePickerModal.field, formatted);
    setTimePickerModal((prev) => ({
      ...prev,
      isOpen: false,
      startHour: finalSH,
      startMinute: finalSM,
      endHour: finalEH,
      endMinute: finalEM,
    }));
    showToast(`Servis saati güncellendi: ${formatted}`);
  };

  const handleSaveAdminSecuritySettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminAuthStatus(null);
    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id;
    const isChangingPassword = Boolean(
      adminPasswordForm.yeniSifre.trim() ||
        adminPasswordForm.yeniSifreTekrar.trim() ||
        adminPasswordForm.mevcutSifre.trim()
    );

    if (isChangingPassword) {
      if (!adminPasswordForm.mevcutSifre.trim()) {
        setAdminAuthStatus({ type: "error", message: "Şifre güncellemek için mevcut şifrenizi girmeniz zorunludur." });
        return;
      }
      if (adminPasswordForm.yeniSifre !== adminPasswordForm.yeniSifreTekrar) {
        setAdminAuthStatus({ type: "error", message: "Yeni şifreler birbiriyle uyuşmuyor." });
        return;
      }
      if (adminPasswordForm.yeniSifre.length < 6) {
        setAdminAuthStatus({ type: "error", message: "Yeni şifre en az 6 karakter olmalıdır." });
        return;
      }
      const hasLetter = /[a-zA-Z]/.test(adminPasswordForm.yeniSifre);
      const hasNumber = /[0-9]/.test(adminPasswordForm.yeniSifre);
      if (!hasLetter || !hasNumber) {
        setAdminAuthStatus({ type: "error", message: "Yeni şifre güvenliğiniz için en az bir harf ve bir rakam içermelidir." });
        return;
      }
    }

    const trimmedUsername = (yurtSettings.adminKullaniciAdi || "").trim() || (yurtSettings.adminEposta || "").trim();
    const trimmedEmail = (yurtSettings.adminEposta || "").trim();

    if (targetYurtId) {
      const res = await portalMutate("yurt_update_admin_security", {
        yurtId: targetYurtId,
        currentPassword: adminPasswordForm.mevcutSifre.trim(),
        newPassword: isChangingPassword ? adminPasswordForm.yeniSifre.trim() : "",
        admin_kullanici_adi: trimmedUsername,
        yetkili_eposta: trimmedEmail,
      });

      if (!res.ok) {
        setAdminAuthStatus({
          type: "error",
          message: res.error || "Yönetici güvenlik ayarları güncellenemedi.",
        });
        return;
      }

      setYurtlar((prev) => {
        const updatedYurtlar = prev.map((y) =>
          y.id === targetYurtId
            ? {
                ...y,
                yetkiliEposta: trimmedEmail || y.yetkiliEposta,
                admin_kullanici_adi: trimmedUsername,
                geciciSifreMi: isChangingPassword ? false : y.geciciSifreMi,
                geciciSifreSonKullanma: isChangingPassword ? null : y.geciciSifreSonKullanma,
              }
            : y
        );
        if (typeof window !== "undefined") {
          localStorage.setItem("yurtify_yurtlar", JSON.stringify(updatedYurtlar));
        }
        return updatedYurtlar;
      });
    }

    const settingsToSave = {
      ...yurtSettings,
      adminKullaniciAdi: trimmedUsername,
      adminEposta: trimmedEmail,
    };

    setYurtSettings(settingsToSave);
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_settings", JSON.stringify(settingsToSave));
    }

    setAdminPasswordForm({ mevcutSifre: "", yeniSifre: "", yeniSifreTekrar: "" });
    setAdminAuthStatus({ type: "success", message: "Yönetici giriş ve şifre ayarları başarıyla kaydedildi." });
    setAdminAuthSaved(true);
    setTimeout(() => {
      setAdminAuthSaved(false);
      setAdminAuthStatus(null);
    }, 3500);
  };


  // 6. Arıza Durumu Döngüsü (Açık -> İnceleniyor -> Çözüldü)
  const handleToggleMaintenanceStatus = (id: string) => {
    let targetedNextDurum: string = "İnceleniyor";
    const targetTicket = maintenanceTickets.find((m) => m.id === id);
    const updated = maintenanceTickets.map((m) => {
      if (m.id === id) {
        let nextDurum: "Açık" | "İnceleniyor" | "Çözüldü" = "İnceleniyor";
        if (m.durum === "Açık") nextDurum = "İnceleniyor";
        else if (m.durum === "İnceleniyor") nextDurum = "Çözüldü";
        else nextDurum = "Açık";
        targetedNextDurum = nextDurum;
        showToast(`Arıza durumu: ${nextDurum}`);
        return { ...m, durum: nextDurum };
      }
      return m;
    });
    setMaintenanceTickets(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_maintenance", JSON.stringify(updated));
    }

    const targetYurtId = targetTicket?.yurtId || currentUser?.selectedYurtId || yurtlar[0]?.id;
    void portalMutate("maintenance_update_status", {
      yurtId: targetYurtId,
      id,
      durum: targetedNextDurum,
    }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Arıza durumu güncellenemedi.");
    });

    if (targetTicket?.bildiren && (targetedNextDurum === "İnceleniyor" || targetedNextDurum === "Çözüldü")) {
      const targetYurtId = targetTicket.yurtId || currentUser?.selectedYurtId || yurtlar[0]?.id;
      sendPushNotification({
        yurtId: targetYurtId,
        targetRole: "ogrenci",
        targetName: targetTicket.bildiren,
        category: "maintenance",
        title: "Arıza Talebiniz Güncellendi",
        body: `"${targetTicket.baslik}" talebinizin durumu "${targetedNextDurum}" olarak güncellendi.`,
        url: "/",
      });
    }
  };

  // 6.b. Arıza Talebini Sil (Öğrenci veya Yönetici)
  const handleDeleteMaintenanceTicket = (id: string) => {
    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    const updated = maintenanceTickets.filter((m) => m.id !== id);
    setMaintenanceTickets(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_maintenance", JSON.stringify(updated));
      localStorage.setItem(`yurtify_${targetYurtId}_maintenance`, JSON.stringify(updated));
    }

    void portalMutate("maintenance_delete", { yurtId: targetYurtId, id }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Arıza kaydı silinemedi.");
    });
  };

// 6.c. Arıza Hizmet Memnuniyeti Belirtme (Öğrenci)
  const handleRateMaintenanceTicket = (id: string, satisfaction: "evet" | "hayir") => {
    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    const updated = maintenanceTickets.map((m) =>
      m.id === id ? { ...m, memnuniyet: satisfaction } : m
    );
    setMaintenanceTickets(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem("yurtify_maintenance", JSON.stringify(updated));
      localStorage.setItem(`yurtify_${targetYurtId}_maintenance`, JSON.stringify(updated));
    }

    trackGAEvent("maintenance_satisfaction_submitted", {
      ticket_id: id,
      satisfaction,
      yurt_id: targetYurtId,
    });

    recordUserActivity({
      userId: currentUser?.name || "Öğrenci",
      userName: currentUser?.name || "Öğrenci",
      userRole: "ogrenci",
      yurtName: currentUser?.selectedYurtName || yurtSettings.ad,
      actionType: "maintenance_satisfaction",
      actionTitle: "Arıza Hizmet Memnuniyeti Belirtti",
      actionDetail: `Arıza çözümü onaylandı (Memnuniyet: ${satisfaction === "evet" ? "Evet" : "Hayır"})`,
      gaEventName: "maintenance_satisfaction_submitted",
    });

    const statusWithFeedback = `Çözüldü (Memnuniyet: ${satisfaction === "evet" ? "Evet" : "Hayır"})`;
    void portalMutate("maintenance_rate", {
      yurtId: targetYurtId,
      id,
      durum: statusWithFeedback,
    }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Memnuniyet değerlendirmesi kaydedilemedi.");
    });
  };
  // 7. Yeni Arıza Talebi Ekle
  const handleAddMaintenance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMaintenance.baslik.trim()) {
      showToast("Lütfen arıza başlığı giriniz.");
      return;
    }

    const created: MaintenanceTicket = {
      id: createEntityId("mnt"),
      odaNo: newMaintenance.odaNo,
      baslik: newMaintenance.baslik.trim(),
      kategori: newMaintenance.kategori,
      oncelik: newMaintenance.oncelik,
      durum: "Açık",
      bildiren: newMaintenance.bildiren || "Yönetim",
      tarih: new Date().toLocaleDateString("tr-TR"),
    };

    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    created.yurtId = targetYurtId;

    const updated = [created, ...maintenanceTickets];
    setMaintenanceTickets(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem(`yurtify_${targetYurtId}_maintenance`, JSON.stringify(updated));
    }

    trackGAEvent("maintenance_ticket_created", {
      category: created.kategori,
      room: created.odaNo,
      priority: created.oncelik,
      yurt_id: targetYurtId,
    });

    recordUserActivity({
      userId: created.bildiren,
      userName: created.bildiren,
      userRole: currentUser?.role || "ogrenci",
      roomNo: created.odaNo,
      yurtName: currentUser?.selectedYurtName || yurtSettings.ad,
      actionType: "maintenance_ticket",
      actionTitle: "Teknik Arıza Talebi Oluşturdu",
      actionDetail: `Başlık: "${created.baslik}" • Kategori: ${created.kategori}`,
      gaEventName: "maintenance_ticket_created",
    });

    void portalMutate("maintenance_create", {
      yurtId: targetYurtId,
      row: {
        id: created.id,
        yurt_id: targetYurtId,
        oda_no: created.odaNo,
        baslik: created.baslik,
        kategori: created.kategori,
        oncelik: created.oncelik,
        durum: created.durum,
        bildiren: created.bildiren,
        tarih: created.tarih,
      },
    }).then((res) => {
      if (res.ok) broadcastPortalSync(targetYurtId);
      else showToast(res.error || "Arıza kaydı veritabanına kaydedilemedi.");
    });

    setIsAddMaintenanceModalOpen(false);
    setNewMaintenance({ odaNo: "101", baslik: "", kategori: "Tesisat", oncelik: "Orta", bildiren: "Yönetim" });
    showToast(` Oda ${created.odaNo} için yeni arıza kaydı oluşturuldu.`);
  };

  const openNewAnnouncementModal = () => {
    setEditingAnnouncementId(null);
    setNewAnnouncement({ baslik: "", icerik: "" });
    setIsAddAnnouncementModalOpen(true);
  };

  const openEditAnnouncementModal = (announcement: Announcement) => {
    setEditingAnnouncementId(announcement.id);
    setNewAnnouncement({
      baslik: announcement.baslik,
      icerik: announcement.icerik,
    });
    setIsAddAnnouncementModalOpen(true);
  };

  // 8. Yeni Duyuru Ekle / Mevcut Duyuruyu Düzenle
  const handleAddAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAnnouncement.baslik.trim() || !newAnnouncement.icerik.trim()) {
      showToast("Lütfen başlık ve içerik doldurunuz.");
      return;
    }

    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    const trimmedTitle = newAnnouncement.baslik.trim();
    const trimmedBody = newAnnouncement.icerik.trim();

    if (editingAnnouncementId) {
      const updated = announcements.map((a) =>
        a.id === editingAnnouncementId
          ? {
              ...a,
              baslik: trimmedTitle,
              icerik: trimmedBody,
            }
          : a
      );
      setAnnouncements(updated);
      if (typeof window !== "undefined") {
        localStorage.setItem(`yurtify_${targetYurtId}_announcements`, JSON.stringify(updated));
        localStorage.setItem("yurtify_announcements", JSON.stringify(updated));
      }

      const res = await portalMutate("announcement_update", {
        yurtId: targetYurtId,
        id: editingAnnouncementId,
        fields: {
          baslik: trimmedTitle,
          icerik: trimmedBody,
        },
      });

      setIsAddAnnouncementModalOpen(false);
      setEditingAnnouncementId(null);
      setNewAnnouncement({ baslik: "", icerik: "" });

      if (!res.ok) {
        showToast(`Duyuru güncellenemedi: ${res.error || "Sunucu hatası"}`);
        void fetchDbData(targetYurtId);
        return;
      }

      broadcastPortalSync(targetYurtId);
      void fetchDbData(targetYurtId);
      showToast("Duyuru güncellendi.");
      return;
    }

    const created: Announcement = {
      id: "anc-" + Date.now(),
      baslik: trimmedTitle,
      icerik: trimmedBody,
      tarih: new Date().toLocaleDateString("tr-TR"),
      yurtId: targetYurtId,
    };

    const prevAnnouncements = announcements;
    const updated = [created, ...announcements];
    setAnnouncements(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem(`yurtify_${targetYurtId}_announcements`, JSON.stringify(updated));
      localStorage.setItem("yurtify_announcements", JSON.stringify(updated));
    }

    const res = await portalMutate("announcement_add", {
      yurtId: targetYurtId,
      row: {
        id: created.id,
        yurt_id: targetYurtId,
        baslik: created.baslik,
        icerik: created.icerik,
        tarih: created.tarih,
      },
    });

    if (!res.ok) {
      setAnnouncements(prevAnnouncements);
      if (typeof window !== "undefined") {
        localStorage.setItem(`yurtify_${targetYurtId}_announcements`, JSON.stringify(prevAnnouncements));
        localStorage.setItem("yurtify_announcements", JSON.stringify(prevAnnouncements));
      }
      showToast(`Duyuru yayınlanamadı: ${res.error || "Sunucu hatası"}`);
      return;
    }

    setIsAddAnnouncementModalOpen(false);
    setNewAnnouncement({ baslik: "", icerik: "" });
    broadcastPortalSync(targetYurtId);
    void fetchDbData(targetYurtId);
    showToast("Yeni duyuru panoya asıldı!");
    sendPushNotification({
      yurtId: targetYurtId,
      targetRole: "ogrenci",
      category: "announcements",
      title: `Yeni Duyuru: ${created.baslik}`,
      body: created.icerik.slice(0, 140),
      url: "/",
    });
  };

  // 9. Duyuru Sil
  const handleDeleteAnnouncement = async (id: string) => {
    const prevAnnouncements = announcements;
    const updated = announcements.filter((a) => a.id !== id);
    const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
    setAnnouncements(updated);
    if (typeof window !== "undefined") {
      localStorage.setItem(`yurtify_${targetYurtId}_announcements`, JSON.stringify(updated));
      localStorage.setItem("yurtify_announcements", JSON.stringify(updated));
    }
    const res = await portalMutate("announcement_delete", { yurtId: targetYurtId, id });
    if (!res.ok) {
      setAnnouncements(prevAnnouncements);
      if (typeof window !== "undefined") {
        localStorage.setItem(`yurtify_${targetYurtId}_announcements`, JSON.stringify(prevAnnouncements));
        localStorage.setItem("yurtify_announcements", JSON.stringify(prevAnnouncements));
      }
      showToast(`Duyuru silinemedi: ${res.error || "Sunucu hatası"}`);
      return;
    }
    broadcastPortalSync(targetYurtId);
    void fetchDbData(targetYurtId);
    showToast("Duyuru kaldırıldı.");
  };

  // Filtreler & Metrikler
  const filteredYurtlar = yurtlar.filter((y) => {
    const matchesSearch =
      y.ad.toLowerCase().includes(searchTerm.toLowerCase()) ||
      y.sehir.toLowerCase().includes(searchTerm.toLowerCase()) ||
      y.yetkiliAd.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCity = cityFilter === "all" || y.sehir === cityFilter;
    return matchesSearch && matchesCity;
  });

  const totalOgrenci = yurtlar.reduce((acc, y) => acc + y.mevcutOgrenci, 0);
  const activeYurtlar = yurtlar.filter((y) => y.durum === "aktif").length;

  // ==========================================
  // OTURUM KONTROLÜ (GİRİŞ EKRANI PARLAMASINI ÖNLER & AKICI GEÇİŞ)
  // ==========================================
  // Aşağı Çekerek Yenileme (Pull-to-refresh) Göstergesi
  const renderPullIndicator = () => {
    return (
      <div
        aria-hidden="true"
        className="fixed top-[58px] sm:top-[66px] left-0 right-0 z-30 pointer-events-none flex justify-center select-none px-4"
      >
        <div
          ref={spinnerContainerRef}
          style={{
            transform: "translate3d(0, -36px, 0) scale(0.86)",
            opacity: 0,
            visibility: "hidden",
          }}
        >
          <div
            className={`h-[34px] px-3.5 rounded-full backdrop-blur-md border shadow-sm flex items-center gap-2 transition-colors duration-200 ${
              isRefreshSuccess
                ? "bg-emerald-50/95 dark:bg-emerald-950/90 border-emerald-200 dark:border-emerald-800/60 text-emerald-600 dark:text-emerald-400"
                : isReadyToRefresh
                  ? "bg-white/95 dark:bg-[#1E293B]/95 border-[#0284C7]/50 dark:border-[#38BDF8]/50 text-[#0284C7] dark:text-[#38BDF8]"
                  : "bg-white/95 dark:bg-[#1E293B]/95 border-[#E2E8F0] dark:border-[#334155] text-[#64748B] dark:text-[#94A3B8]"
            }`}
          >
            {isRefreshSuccess ? (
              <>
                <svg className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                <span className="text-[11px] font-bold whitespace-nowrap">
                  Güncellendi
                </span>
              </>
            ) : isPullRefreshing ? (
              <>
                <svg
                  className="w-4 h-4 text-[#0284C7] dark:text-[#38BDF8] shrink-0 animate-spin"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                >
                  <line x1="12" y1="3.5" x2="12" y2="7.5" opacity="1" />
                  <line x1="12" y1="3.5" x2="12" y2="7.5" transform="rotate(45 12 12)" opacity="0.87" />
                  <line x1="12" y1="3.5" x2="12" y2="7.5" transform="rotate(90 12 12)" opacity="0.75" />
                  <line x1="12" y1="3.5" x2="12" y2="7.5" transform="rotate(135 12 12)" opacity="0.62" />
                  <line x1="12" y1="3.5" x2="12" y2="7.5" transform="rotate(180 12 12)" opacity="0.5" />
                  <line x1="12" y1="3.5" x2="12" y2="7.5" transform="rotate(225 12 12)" opacity="0.38" />
                  <line x1="12" y1="3.5" x2="12" y2="7.5" transform="rotate(270 12 12)" opacity="0.25" />
                  <line x1="12" y1="3.5" x2="12" y2="7.5" transform="rotate(315 12 12)" opacity="0.12" />
                </svg>
                <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] whitespace-nowrap">
                  Yenileniyor...
                </span>
              </>
            ) : (
              <>
                <svg
                  ref={spokeSvgRef}
                  className={`w-4 h-4 shrink-0 transition-colors duration-200 ${
                    isReadyToRefresh
                      ? "text-[#0284C7] dark:text-[#38BDF8]"
                      : "text-[#64748B] dark:text-[#94A3B8]"
                  }`}
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                >
                  <line x1="12" y1="3.5" x2="12" y2="7.5" opacity="1" />
                  <line x1="12" y1="3.5" x2="12" y2="7.5" transform="rotate(45 12 12)" opacity="0.87" />
                  <line x1="12" y1="3.5" x2="12" y2="7.5" transform="rotate(90 12 12)" opacity="0.75" />
                  <line x1="12" y1="3.5" x2="12" y2="7.5" transform="rotate(135 12 12)" opacity="0.62" />
                  <line x1="12" y1="3.5" x2="12" y2="7.5" transform="rotate(180 12 12)" opacity="0.5" />
                  <line x1="12" y1="3.5" x2="12" y2="7.5" transform="rotate(225 12 12)" opacity="0.38" />
                  <line x1="12" y1="3.5" x2="12" y2="7.5" transform="rotate(270 12 12)" opacity="0.25" />
                  <line x1="12" y1="3.5" x2="12" y2="7.5" transform="rotate(315 12 12)" opacity="0.12" />
                </svg>
                <span className="text-[11px] font-semibold whitespace-nowrap">
                  {isReadyToRefresh ? "Bırakın, yenilenecek" : "Yenilemek için çekin"}
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderSplashOverlay = () => {
    if (!isSplashMounted) return null;
    return (
      <div
        className={`fixed inset-0 z-[9999] bg-[#F8FAFC] dark:bg-[#0B1220] flex flex-col justify-center items-center p-4 transition-all duration-300 ease-out select-none pointer-events-none ${
          splashFading ? "opacity-0 scale-[0.99]" : "opacity-100 scale-100"
        }`}
      >
        <div className="flex flex-col items-center gap-2.5">
          <div className="w-12 h-12 rounded-xl bg-[#0284C7] border border-[#0369A1] flex items-center justify-center text-white font-black text-2xl shadow-xs">
            Y
          </div>
          <span className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Yurtify
          </span>
          <div className="w-4 h-4 border-2 border-[#0284C7] dark:border-[#38BDF8] border-t-transparent rounded-full animate-spin mt-0.5" />
        </div>
      </div>
    );
  };

  if (isAuthChecking) {
    return renderSplashOverlay();
  }

  // ==========================================
  // GİRİŞ KAPISI
  // ==========================================
  if (!currentUser) {
    return (
      <div className="login-screen-container min-h-screen bg-[#F8FAFC] dark:bg-[#0B1220] text-slate-900 dark:text-slate-100 flex flex-col justify-center items-center px-4 py-6 relative overflow-hidden font-sans">
        {renderSplashOverlay()}
        {/* Canlı Realtime & DB Durum Rozeti ve Tema Değiştirici */}
        <div className="absolute top-3 right-3 sm:top-4 sm:right-4 flex items-center gap-2 z-20">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Aydınlık moda geç" : "Karanlık moda geç"}
            title={theme === "dark" ? "Aydınlık Moda Geç" : "Karanlık Moda Geç"}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold border transition-all cursor-pointer bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 shadow-xs active:scale-95 hover:border-[#0284C7]"
          >
            {theme === "dark" ? (
              <>
                <svg className="w-3.5 h-3.5 text-sky-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="5" />
                  <line x1="12" y1="1" x2="12" y2="3" />
                  <line x1="12" y1="21" x2="12" y2="23" />
                  <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                  <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                  <line x1="1" y1="12" x2="3" y2="12" />
                  <line x1="21" y1="12" x2="23" y2="12" />
                  <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                  <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                </svg>
                <span>Aydınlık Mod</span>
              </>
            ) : (
              <>
                <svg className="w-3.5 h-3.5 text-[#0284C7] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                </svg>
                <span>Karanlık Mod</span>
              </>
            )}
          </button>

          <div className="hidden xs:flex items-center gap-1.5 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 rounded-full text-[11px] shadow-xs">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                realtimeActive ? "bg-[#0284C7] animate-pulse" : "bg-emerald-500"
              }`}
            ></span>
            <span className="text-slate-600 dark:text-slate-300 font-medium">
              {realtimeActive ? "Canlı Bağlantı" : "Sistem Hazır"}
            </span>
          </div>
        </div>

        <div className="w-full max-w-[340px] sm:max-w-[360px] relative z-10">
          <div className="text-center mb-4">
            <div className="inline-flex w-12 h-12 rounded-xl bg-[#0284C7] border border-[#0369A1] items-center justify-center text-white font-black text-2xl mb-2 shadow-xs">
              Y
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Yurtify
            </h1>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-medium">
              Yurt Yönetim & Öğrenci Bilgi Sistemi
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xs">
{/* 3 Seçenekli Giriş Rolü Seçici: Öğrenci, Yurt Müdürü, Süper Admin */}
            <div className="flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl mb-4 border border-slate-200 dark:border-slate-700 text-xs font-semibold">
              <button
                type="button"
                onClick={() => {
                  setIsSuperAdminLogin(false);
                  handleRoleChange("ogrenci");
                }}
                className={`flex-1 min-h-[44px] py-1.5 px-1 rounded-lg transition-all cursor-pointer flex items-center justify-center text-center ${
                  activeRole === "ogrenci"
                    ? "bg-[#0284C7] text-white shadow-xs font-bold"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                Öğrenci
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsSuperAdminLogin(false);
                  handleRoleChange("yonetici");
                }}
                className={`flex-1 min-h-[44px] py-1.5 px-1 rounded-lg transition-all cursor-pointer flex items-center justify-center text-center ${
                  activeRole === "yonetici"
                    ? "bg-[#0284C7] text-white shadow-xs font-bold"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                }`}
              >
                Yurt Müdürü
              </button>
              {isSuperAdminLogin && (
                <button
                  type="button"
                  onClick={() => {
                    setIsSuperAdminLogin(true);
                    handleRoleChange("superadmin");
                  }}
                  className={`flex-1 min-h-[44px] py-1.5 px-1 rounded-lg transition-all cursor-pointer flex items-center justify-center text-center ${
                    activeRole === "superadmin"
                      ? "bg-[#0284C7] text-white shadow-xs font-bold"
                      : "text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                  }`}
                >
                  Süper Admin
                </button>
              )}
            </div>

            <form onSubmit={handleLogin} className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {activeRole === "superadmin"
                    ? "Süper Admin E-posta veya Kullanıcı Adı"
                    : activeRole === "yonetici"
                      ? "Yönetici E-posta veya Kullanıcı Adı"
                      : "Öğrenci E-posta veya Kullanıcı Adı"}
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  className="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#0284C7] focus:ring-1 focus:ring-[#0284C7]/30 transition-all font-medium"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">Şifre</label>
                  {activeRole !== "superadmin" && (
                    <button
                      type="button"
                      onClick={openForgotPasswordModal}
                      className="text-[11px] text-[#0284C7] dark:text-[#38BDF8] hover:underline cursor-pointer font-semibold py-1 px-1 -mr-1 min-h-[32px] flex items-center"
                    >
                      Şifremi Unuttum
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className="w-full min-h-[44px] bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:border-[#0284C7] focus:ring-1 focus:ring-[#0284C7]/30 transition-all font-medium"
                />
              </div>

              {/* Beni Hatırla Seçeneği */}
              <div className="flex items-center justify-between pt-0.5">
                <label className="inline-flex items-center gap-2.5 min-h-[44px] pr-2 cursor-pointer select-none text-slate-700 dark:text-slate-300 text-xs">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => handleRememberMeChange(e.target.checked)}
                    className="w-5 h-5 rounded text-[#0284C7] focus:ring-[#0284C7] border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 cursor-pointer"
                  />
                  <span className="font-medium text-xs sm:text-sm">Beni Hatırla</span>
                </label>
              </div>

              {errorMessage && (
                <div className="p-2.5 rounded-lg text-xs font-medium bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                  {errorMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="w-full min-h-[44px] py-2.5 px-4 bg-[#0284C7] hover:bg-[#0369A1] active:bg-[#075985] text-white font-semibold rounded-lg transition-colors cursor-pointer text-xs sm:text-sm disabled:opacity-60 disabled:cursor-not-allowed shadow-xs border border-[#0369A1]"
              >
                {isLoading ? "Giriş Yapılıyor..." : "Giriş Yap"}
              </button>
            </form>

            {isSuperAdminLogin && (
              <div className="mt-3.5 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setIsSuperAdminLogin(false);
                    handleRoleChange("ogrenci");
                    if (typeof window !== "undefined") {
                      window.history.replaceState({}, "", "/");
                    }
                  }}
                  className="text-xs text-slate-500 dark:text-slate-400 hover:text-[#0284C7] dark:hover:text-[#38BDF8] font-semibold transition-colors cursor-pointer py-1"
                >
                  ← Öğrenci & Müdür Girişine Dön
                </button>
              </div>
            )}
          </div>

          {/* Gizli Sistem Masası Tetikleyicisi (Yalnızca tıklandığında Süper Admin sekmesini açar) */}
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={() => {
                const nextState = !isSuperAdminLogin;
                setIsSuperAdminLogin(nextState);
                if (nextState) {
                  handleRoleChange("superadmin");
                } else {
                  handleRoleChange("ogrenci");
                }
              }}
              className="text-[10px] text-slate-400 dark:text-slate-600 hover:text-slate-600 dark:hover:text-slate-300 transition-opacity cursor-pointer inline-flex items-center gap-1 opacity-30 hover:opacity-100 select-none"
              title="Sistem Yöneticisi Konsolu"
            >
              <svg
                width={12}
                height={12}
                style={{ width: "12px", height: "12px", maxWidth: "12px", maxHeight: "12px", flexShrink: 0 }}
                className="w-3 h-3 inline-block"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
              <span>Yurtify Altyapı</span>
            </button>
          </div>
        </div>

        {/* Şifremi Unuttum Modalı */}
        {isForgotPasswordOpen && (
          <div
            className="fixed inset-0 z-[9998] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="forgot-password-title"
          >
            <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-2xl relative my-auto">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-[#0284C7] dark:text-[#38BDF8] shrink-0">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <h2
                      id="forgot-password-title"
                      className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 leading-tight"
                    >
                      Şifremi Unuttum
                    </h2>
                    <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {activeRole === "yonetici" ? "Yurt Müdürü Hesabı" : "Öğrenci Hesabı"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsForgotPasswordOpen(false)}
                  className="min-w-[44px] min-h-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  aria-label="Kapat"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mb-4 leading-relaxed">
                Sistemde kayıtlı e-posta adresinizi giriniz. Hesabınız doğrulanırsa tek kullanımlık geçici şifreniz e-posta ile gönderilecektir.
              </p>

              {forgotError && (
                <div className="p-3 mb-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                  {forgotError}
                </div>
              )}

              {forgotSuccess && (
                <div className="p-3 mb-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-xs font-semibold leading-relaxed">
                  {forgotSuccess}
                </div>
              )}

              <form onSubmit={handleForgotPasswordSubmit} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Kayıtlı E-posta Adresi
                  </label>
                  <input
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="ornek@eposta.com"
                    autoComplete="email"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-hidden focus:border-[#0284C7] focus:ring-1 focus:ring-[#0284C7]"
                  />
                </div>

                <div className="pt-1 flex flex-col gap-2">
                  <button
                    type="submit"
                    disabled={isForgotSubmitting || forgotCooldownSec > 0}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold text-sm shadow-xs transition-colors cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
                  >
                    {isForgotSubmitting
                      ? "Gönderiliyor..."
                      : forgotCooldownSec > 0
                        ? `Tekrar Gönder (${forgotCooldownSec} sn)`
                        : "Geçici Şifre Gönder"}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsForgotPasswordOpen(false)}
                    className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold text-xs transition-colors cursor-pointer"
                  >
                    {forgotSuccess ? "Giriş Ekranına Dön" : "Vazgeç"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==========================================
  // PANELLER (DASHBOARD)
  // ==========================================
  const openTickets = maintenanceTickets.filter((t) => t.durum !== "Çözüldü").length;

  const activeManagerYurt =
    currentUser.role === "yonetici"
      ? yurtlar.find((y) => y.id === currentUser.selectedYurtId) || yurtlar[0]
      : undefined;

  const isManagerTemporaryPasswordActive = Boolean(
    currentUser.role === "yonetici" &&
      !currentUser.name.includes("Süper Admin") &&
      activeManagerYurt?.geciciSifreMi === true
  );

  const handleManagerForcedPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setManagerForcedError("");

    const trimmedNew = managerForcedNewPass.trim();
    const trimmedConfirm = managerForcedConfirmPass.trim();

    if (!trimmedNew || trimmedNew.length < 6) {
      setManagerForcedError("Yeni şifreniz en az 6 karakter olmalıdır.");
      return;
    }
    if (
      trimmedNew.toLowerCase() === "mudur123456" ||
      (activeManagerYurt?.admin_sifre && trimmedNew === activeManagerYurt.admin_sifre)
    ) {
      setManagerForcedError("Yeni şifreniz mevcut geçici şifrenizle aynı olamaz.");
      return;
    }
    if (trimmedNew !== trimmedConfirm) {
      setManagerForcedError("Girdiğiniz yeni şifreler birbiriyle eşleşmiyor.");
      return;
    }
    if (!activeManagerYurt?.id) {
      setManagerForcedError("Aktif yurt bilgisi bulunamadı.");
      return;
    }

    setIsManagerForcedUpdating(true);
    try {
      const res = await portalMutate("yurt_forced_password_change", {
        yurtId: activeManagerYurt.id,
        newPassword: trimmedNew,
      });

      if (!res.ok) {
        setManagerForcedError(`Şifre güncellenemedi: ${res.error || "Hata"}`);
        return;
      }

      setYurtlar((prev) => {
        const updatedYurtlar = prev.map((y) =>
          y.id === activeManagerYurt.id
            ? {
                ...y,
                admin_sifre: trimmedNew,
                geciciSifreMi: false,
                geciciSifreSonKullanma: null,
              }
            : y
        );
        if (typeof window !== "undefined") {
          localStorage.setItem("yurtify_yurtlar", JSON.stringify(updatedYurtlar));
        }
        return updatedYurtlar;
      });

      setYurtSettings((prev) => {
        const nextSettings = { ...prev, adminSifre: trimmedNew };
        if (typeof window !== "undefined") {
          localStorage.setItem("yurtify_settings", JSON.stringify(nextSettings));
        }
        return nextSettings;
      });

      setManagerForcedNewPass("");
      setManagerForcedConfirmPass("");
      showToast("Yeni şifreniz başarıyla belirlendi.");
    } catch {
      setManagerForcedError("Şifre güncellenirken beklenmeyen bir hata oluştu.");
    } finally {
      setIsManagerForcedUpdating(false);
    }
  };

  const managerTabItems: {
    id: ManagerTabKey;
    label: string;
    name: string;
    shortName: string;
    badge: string;
    icon: React.ReactNode;
  }[] = [
    {
      id: "anasayfa",
      label: "Ana Sayfa",
      name: "Ana Sayfa",
      shortName: "Ana Sayfa",
      badge: "Genel Bakış",
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
        </svg>
      ),
    },
    {
      id: "yemekhane",
      label: "Yemekhane",
      name: "Yemekhane",
      shortName: "Yemekhane",
      badge: "Menü & Saat",
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
        </svg>
      ),
    },
    {
      id: "camasirhane",
      label: `Çamaşırhane (${liveLaundrySlots.filter((s) => s.durum === "Yıkanıyor" || s.durum === "Sırada").length})`,
      name: "Çamaşırhane",
      shortName: "Çamaşır",
      badge: `${liveLaundrySlots.filter((s) => s.durum === "Yıkanıyor" || s.durum === "Sırada").length} Aktif`,
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4h16v16H4V4zm8 12a4 4 0 100-8 4 4 0 000 8zm-5-9h.01M10 7h.01" />
        </svg>
      ),
    },
    {
      id: "arizalar",
      label: `Arızalar (${openTickets})`,
      name: "Arızalar",
      shortName: "Arızalar",
      badge: `${openTickets} Açık`,
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
        </svg>
      ),
    },
    {
      id: "ayarlar",
      label: "Yurt Ayarları",
      name: "Yurt Ayarları",
      shortName: "Ayarlar",
      badge: `${students.length} Öğrenci & Sistem`,
      icon: (
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
    },
  ];

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col font-sans">
      {renderSplashOverlay()}
      {foregroundPush && (
        <div className="fixed top-4 right-4 left-4 sm:left-auto sm:max-w-sm z-[9998] bg-white dark:bg-[#1E293B] border border-[#0284C7]/40 dark:border-[#38BDF8]/40 rounded-2xl p-3.5 shadow-xl flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#0284C7] text-white flex items-center justify-center shrink-0 mt-0.5">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
              </svg>
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate">{foregroundPush.title}</div>
              <div className="text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5 leading-snug">{foregroundPush.body}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setForegroundPush(null)}
            className="text-xs font-bold text-[#64748B] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] px-1.5 py-0.5 cursor-pointer shrink-0"
            aria-label="Kapat"
          >
            Kapat
          </button>
        </div>
      )}
      {/* Sabit Üst Bar (Ekrana Çivilenmiş / Kaydırmada Asla Hareket Etmez) */}
      <header
        ref={headerRef}
        className="fixed top-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md border-b border-[#E2E8F0] dark:border-[#1E293B] px-3.5 sm:px-8 py-3 sm:py-3.5 flex items-center justify-between shadow-xs transform translate-z-0 select-none"
      >
        <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1 pr-2">
          {/* Logo İkonu */}
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#0284C7] border border-[#0369A1] text-white flex items-center justify-center font-black text-base sm:text-lg shadow-xs shrink-0">
            Y
          </div>

          {/* Marka & Yurt Bilgisi */}
          <div className="min-w-0 flex-1 flex flex-col justify-center">
            {/* EN ÖNEMLİ PARÇA: YURDUN İSMİ (ANA BAŞLIK) */}
            {(currentUser.role !== "superadmin" || currentUser.selectedYurtName) ? (
              <>
                <h1 className="font-bold text-[13px] sm:text-sm md:text-base text-[#0F172A] dark:text-[#F8FAFC] tracking-tight leading-snug line-clamp-2">
                  {yurtSettings.ad || currentUser.selectedYurtName || yurtlar[0]?.ad || "Karahan Yükseköğrenim Kız Öğrenci Yurdu"}
                </h1>

                {/* ALT SATIR: ZARİF, İNCE PORTAL VE ROL BİLGİSİ */}
                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                  <span className="font-medium text-[11px] text-[#64748B] dark:text-[#94A3B8] tracking-normal shrink-0 leading-none">
                    Yurtify
                  </span>
                  <span className="text-[#94A3B8] text-[9px] shrink-0 leading-none">•</span>
                  <span className="text-[10px] sm:text-[11px] font-semibold text-[#0284C7] dark:text-[#38BDF8] shrink-0 leading-none">
                    {currentUser.role === "yonetici" ? "Yurt Müdürü" : currentUser.role === "superadmin" ? "Süper Admin" : "Öğrenci"}
                  </span>

                  {yurtlar.length > 1 && currentUser.name.includes("Süper Admin") && (
                    <select
                      value={currentUser.selectedYurtId || yurtlar[0]?.id}
                      onChange={(e) => {
                        const chosenId = e.target.value;
                        const targetY = yurtlar.find((y) => y.id === chosenId);
                        if (targetY) {
                          const updated = {
                            ...currentUser,
                            selectedYurtId: chosenId,
                            selectedYurtName: targetY.ad,
                          };
                          setCurrentUser(updated);
                          if (typeof window !== "undefined") {
                            persistSession(updated);
                          }
                          fetchDbData(chosenId);
                        }
                      }}
                      className="ml-1 bg-white dark:bg-[#1E293B] border border-[#CBD5E1] dark:border-[#334155] rounded-lg px-1.5 py-0.5 text-[10px] font-semibold text-[#0F172A] dark:text-[#F8FAFC] max-w-[150px] sm:max-w-[180px] truncate cursor-pointer"
                    >
                      {yurtlar.map((y) => (
                        <option key={y.id} value={y.id}>
                          {y.ad}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <span className="font-semibold text-xs sm:text-sm text-slate-800 dark:text-slate-100 tracking-tight shrink-0">Yurtify</span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 bg-[#0284C7] text-white">
                  Süper Admin
                </span>
              </div>
            )}
          </div>
        </div>

        {((currentUser.name.includes("Süper Admin") && currentUser.role === "yonetici") ||
          currentUser.role === "superadmin") && (
          <div className="flex items-center gap-2 sm:gap-3">
            {currentUser.name.includes("Süper Admin") && currentUser.role === "yonetici" && (
              <button
                onClick={() => {
                  const superUser = {
                    role: "superadmin" as const,
                    name: "Sistem Sahibi (Süper Admin)",
                    details: "Platform Yöneticisi • Tüm Yurtlar & Lisans Yönetimi",
                    rememberMe: currentUser?.rememberMe,
                    loginAt: Date.now(),
                    sessionToken: currentUser?.sessionToken,
                  };
                  setCurrentUser(superUser);
                  if (typeof window !== "undefined") {
                    persistSession(superUser);
                  }
                  fetchDbData();
                }}
                className="px-2.5 py-1.5 sm:px-3.5 sm:py-1.5 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-bold bg-[#0284C7] hover:bg-[#0369A1] text-white border border-[#0369A1] transition-colors cursor-pointer"
              >
                ← <span className="hidden sm:inline">Süper Admin </span>Dön
              </button>
            )}

            {currentUser.role === "superadmin" && (
              <button
                onClick={handleLogout}
                className="px-2.5 py-1.5 sm:px-3.5 sm:py-1.5 rounded-lg sm:rounded-xl text-[10px] sm:text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors cursor-pointer"
              >
                Çıkış Yap
              </button>
            )}
          </div>
        )}
      </header>

      {/* Sabit Header Boşluk Doldurucu (İçeriğin Sabit Header Altında Kalmasını Önler) */}
      <div className="h-[58px] sm:h-[66px] shrink-0 pointer-events-none" aria-hidden="true" />

      {/* Yenileme Göstergesi (Sabit Header Altından Akıcı Şekilde Aşağı Süzülür) */}
      {renderPullIndicator()}

      {/* Ana Gövde (GPU Transform ile Çekme Hareketi) */}
      <div ref={pullContentRef} className="flex-1 flex flex-col">
      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 py-4 sm:py-6 md:py-8 pb-24 md:pb-8 space-y-4 sm:space-y-6 md:space-y-8">
        {/* ========================================================= */}
        {/* A. SÜPER ADMİN PANELİ */}
        {/* ========================================================= */}
        {currentUser.role === "superadmin" && (
          <div className="space-y-4 sm:space-y-6 md:space-y-8">
            {/* Süper Admin Üst Sekmeleri (Yurtlar vs Analitik & Kullanıcı Hareketleri) */}
            <div className="flex items-center gap-2 border-b border-[#E2E8F0] dark:border-[#334155] pb-2">
              <button
                type="button"
                onClick={() => setSuperadminSubTab("yurtlar")}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  superadminSubTab === "yurtlar"
                    ? "bg-[#0284C7] text-white shadow-xs"
                    : "bg-white dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 border border-[#E2E8F0] dark:border-[#334155] hover:bg-slate-50"
                }`}
              >
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                </svg>
                <span>Yurtlar ve Şubeler ({yurtlar.length})</span>
              </button>

              <button
                type="button"
                onClick={() => setSuperadminSubTab("analitik")}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  superadminSubTab === "analitik"
                    ? "bg-[#0284C7] text-white shadow-xs"
                    : "bg-white dark:bg-[#1E293B] text-slate-700 dark:text-slate-200 border border-[#E2E8F0] dark:border-[#334155] hover:bg-slate-50"
                }`}
              >
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
                </svg>
                <span>Kullanıcı Hareketleri & GA4 Analitik</span>
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
              </button>
            </div>

            {superadminSubTab === "analitik" ? (
              <SuperAdminAnalyticsView onBackToDorms={() => setSuperadminSubTab("yurtlar")} />
            ) : (
              <>
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 sm:gap-4 bg-white border border-[#E2E8F0] p-4 sm:p-6 rounded-2xl sm:rounded-3xl">
              <h2 className="text-lg sm:text-xl md:text-2xl font-black text-[#0F172A]">
                Yurtlar ve Şubeler
              </h2>

              <button
                onClick={() => setIsAddModalOpen(true)}
                className="w-full sm:w-auto justify-center px-4 py-2 sm:px-5 sm:py-2.5 rounded-xl sm:rounded-2xl bg-[#0284C7] hover:bg-[#0369A1] text-white font-black text-xs sm:text-sm flex items-center gap-2 cursor-pointer transition-colors border border-[#0369A1]"
              >
                + Yeni Yurt Ekle
              </button>
            </div>

            {/* İstatistikler (Flat 5-Color Tones) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-4">
              <div className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-[#E2E8F0] border-t-3 sm:border-t-4 border-t-[#0F172A]">
                <div className="text-[11px] sm:text-xs font-semibold text-[#64748B]">Kayıtlı Yurt</div>
                <div className="text-xl sm:text-2xl md:text-3xl font-black text-[#0F172A] mt-0.5 sm:mt-1">{yurtlar.length}</div>
                <div className="text-[10px] sm:text-[11px] font-bold text-[#64748B] mt-0.5 sm:mt-1">{activeYurtlar} Yurt Aktif</div>
              </div>

              <div className="bg-white p-3.5 sm:p-5 rounded-xl sm:rounded-2xl border border-[#E2E8F0] border-t-3 sm:border-t-4 border-t-[#0284C7]">
                <div className="text-[11px] sm:text-xs font-semibold text-[#64748B]">Toplam Öğrenci</div>
                <div className="text-xl sm:text-2xl md:text-3xl font-black text-[#0F172A] mt-0.5 sm:mt-1">{totalOgrenci}</div>
                <div className="text-[10px] sm:text-[11px] font-bold text-[#0284C7] mt-0.5 sm:mt-1">
                  Sistem Geneli Kayıtlı
                </div>
              </div>
            </div>

            {/* Arama & Filtreleme */}
            <div className="bg-white dark:bg-[#1E293B] p-4 rounded-2xl border border-[#E2E8F0] dark:border-[#334155] flex flex-col sm:flex-row gap-4 justify-between items-center shadow-xs">
              <div className="w-full sm:w-96">
                <input
                  type="text"
                  placeholder="Yurt adı, şehir veya yetkili ara..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-4 py-2.5 text-xs text-[#0F172A] dark:text-[#F8FAFC] placeholder-slate-400 focus:outline-none focus:border-[#0284C7] focus:ring-1 focus:ring-[#0284C7]/30"
                />
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto">
                <select
                  value={cityFilter}
                  onChange={(e) => setCityFilter(e.target.value)}
                  className="bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 py-2 text-xs text-[#0F172A] dark:text-[#F8FAFC] focus:outline-none focus:border-[#0284C7] focus:ring-1 focus:ring-[#0284C7]/30 cursor-pointer"
                >
                  <option value="all">Tüm Şehirler</option>
                  <option value="İstanbul">İstanbul</option>
                  <option value="Ankara">Ankara</option>
                  <option value="İzmir">İzmir</option>
                </select>
                <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap font-medium">
                  {filteredYurtlar.length} Yurt Listeleniyor
                </span>
              </div>
            </div>

            {/* Yurtlar Tablosu */}
            {/* Yurtlar Listesi (Mobil Kartlar & Masaüstü Tablo) */}
            <div className="bg-white rounded-2xl sm:rounded-3xl border border-[#E2E8F0] p-3 sm:p-4 shadow-xs">
              {/* 1. MOBİL KART GÖRÜNÜMÜ */}
              <div className="sm:hidden space-y-3">
                {filteredYurtlar.length === 0 ? (
                  <div className="p-8 text-center text-[#64748B] bg-[#F8FAFC] rounded-2xl border border-[#E2E8F0]">
                    <p className="font-bold text-sm text-[#0F172A]">Henüz Kayıtlı Yurt Bulunmuyor</p>
                    <p className="text-xs text-[#64748B] mt-1">
                      İlk yurdunuzu tanımlamak için yukarıdaki <strong>&ldquo;Yeni Yurt Ekle&rdquo;</strong> butonunu kullanabilirsiniz.
                    </p>
                  </div>
                ) : (
                  filteredYurtlar.map((yurt) => {
                    return (
                      <div
                        key={yurt.id}
                        className="bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 rounded-2xl space-y-3 shadow-xs"
                      >
                        {/* Başlık & Durum */}
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="font-bold text-[#0F172A] text-sm">{yurt.ad}</h4>
                            <p className="text-[11px] text-[#64748B]">{yurt.sehir} / {yurt.ilce}</p>
                          </div>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${yurt.durum === "aktif"
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : yurt.durum === "deneme"
                                  ? "bg-sky-50 text-sky-700 border border-sky-200"
                                  : "bg-rose-50 text-rose-700 border border-rose-200"
                              }`}
                          >
                            {yurt.durum === "aktif"
                              ? "● Aktif"
                              : yurt.durum === "deneme"
                                ? "● Deneme"
                                : "● Askıda"}
                          </span>
                        </div>

                        {/* Kayıtlı Öğrenci */}
                        <div className="bg-white p-2.5 rounded-xl border border-[#E2E8F0] flex justify-between items-center text-[11px]">
                          <span className="text-[#64748B] font-medium">Kayıtlı Öğrenci</span>
                          <span className="font-bold text-[#0F172A]">
                            {yurt.mevcutOgrenci} Öğrenci
                          </span>
                        </div>

                        {/* Yetkili & İletişim */}
                        <div className="text-[11px] space-y-0.5">
                          <div className="text-[#0F172A]">Yetkili: <strong>{yurt.yetkiliAd}</strong></div>
                          <div className="text-[#64748B] text-[10px] truncate">{yurt.yetkiliEposta}</div>
                          <div className="text-[#0284C7] text-[10px] font-semibold truncate">
                            Kullanıcı Adı: {yurt.admin_kullanici_adi || yurt.yetkiliEposta}
                          </div>
                        </div>

                        {/* Aksiyon Butonları */}
                        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#E2E8F0]">
                          <button
                            onClick={() => {
                              const managerUser = {
                                role: "yonetici" as const,
                                name: `${yurt.yetkiliAd} (Süper Admin)`,
                                details: `Yurt Müdürü • ${yurt.ad}`,
                                selectedYurtId: yurt.id,
                                selectedYurtName: yurt.ad,
                                rememberMe: currentUser?.rememberMe,
                                loginAt: Date.now(),
                                sessionToken: currentUser?.sessionToken,
                              };
                              setCurrentUser(managerUser);
                              if (typeof window !== "undefined") {
                                persistSession(managerUser);
                              }
                              fetchDbData(yurt.id);
                            }}
                            className="flex-1 py-1.5 px-2 bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold rounded-lg text-xs transition-colors cursor-pointer text-center border border-[#0369A1] min-h-[36px]"
                          >
                            Paneline Geç
                          </button>
                          <button
                            onClick={() => handleOpenEditYurt(yurt)}
                            className="py-1.5 px-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg text-xs transition-colors cursor-pointer border border-[#E2E8F0] min-h-[36px]"
                          >
                            Düzenle
                          </button>
                          <button
                            onClick={() => deleteYurt(yurt.id, yurt.ad)}
                            className="py-1.5 px-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg text-xs transition-colors cursor-pointer border border-rose-200 min-h-[36px]"
                          >
                            Sil
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* 2. MASAÜSTÜ TABLO GÖRÜNÜMÜ */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[700px]">
                  <thead className="bg-[#F8FAFC] text-[#64748B] uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="p-4">Yurt Adı & Lokasyon</th>
                      <th className="p-4">Yetkili / İletişim</th>
                      <th className="p-4">Kayıtlı Öğrenci</th>
                      <th className="p-4">Yurt Türü & Durum</th>
                      <th className="p-4 text-right">İşlemler</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredYurtlar.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-12 text-center text-[#64748B]">
                          <p className="font-bold text-sm text-[#0F172A]">Henüz Kayıtlı Yurt Bulunmuyor</p>
                          <p className="text-xs text-[#64748B] mt-1 max-w-sm mx-auto">
                            Veritabanınız tamamen temiz. İlk yurdunuzu tanımlamak için yukarıdaki <strong>&ldquo;Yeni Yurt Ekle&rdquo;</strong> butonunu kullanabilirsiniz.
                          </p>
                        </td>
                      </tr>
                    ) : (
                      filteredYurtlar.map((yurt) => {
                        return (
                          <tr key={yurt.id} className="hover:bg-[#F8FAFC] transition-colors">
                            <td className="p-4">
                              <div className="font-bold text-[#0F172A] text-sm">{yurt.ad}</div>
                              <div className="text-[#64748B] text-[11px] flex items-center gap-1 mt-0.5">
                                {yurt.sehir} / {yurt.ilce}
                              </div>
                              <div className="text-[10px] text-[#64748B]">Kayıt: {yurt.kayitTarihi}</div>
                            </td>

                            <td className="p-4">
                              <div className="font-medium text-[#0F172A]">{yurt.yetkiliAd}</div>
                              <div className="text-[#64748B] text-[11px]">{yurt.yetkiliEposta}</div>
                              <div className="text-[#0284C7] text-[10px] font-semibold mt-0.5">
                                Kullanıcı Adı: {yurt.admin_kullanici_adi || yurt.yetkiliEposta}
                              </div>
                            </td>

                            <td className="p-4">
                              <span className="font-bold text-[#0F172A] text-xs">
                                {yurt.mevcutOgrenci} Öğrenci
                              </span>
                            </td>

                            <td className="p-4">
                              <span className="inline-block text-[11px] font-semibold text-[#64748B] bg-[#F1F5F9] border border-[#E2E8F0] px-2.5 py-0.5 rounded-md mb-1">
                                {yurt.yurtTuru}
                              </span>
                              <div>
                                <span
                                  className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${yurt.durum === "aktif"
                                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                      : yurt.durum === "deneme"
                                        ? "bg-sky-50 text-sky-700 border border-sky-200"
                                        : "bg-rose-50 text-rose-700 border border-rose-200"
                                    }`}
                                >
                                  {yurt.durum === "aktif"
                                    ? "● Aktif"
                                    : yurt.durum === "deneme"
                                      ? "● Deneme"
                                      : "● Askıda"}
                                </span>
                              </div>
                            </td>

                            <td className="p-4 text-right space-x-2 whitespace-nowrap">
                              <button
                                onClick={() => {
                                  const managerUser = {
                                    role: "yonetici" as const,
                                    name: `${yurt.yetkiliAd} (Süper Admin)`,
                                    details: `Yurt Müdürü • ${yurt.ad}`,
                                    selectedYurtId: yurt.id,
                                    selectedYurtName: yurt.ad,
                                    rememberMe: currentUser?.rememberMe,
                                    loginAt: Date.now(),
                                    sessionToken: currentUser?.sessionToken,
                                  };
                                  setCurrentUser(managerUser);
                                  if (typeof window !== "undefined") {
                                    persistSession(managerUser);
                                  }
                                  fetchDbData(yurt.id);
                                }}
                                className="px-2.5 py-1.5 bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold rounded-lg text-[11px] transition-colors cursor-pointer border border-[#0369A1]"
                              >
                                Paneline Geç
                              </button>

                              <button
                                onClick={() => handleOpenEditYurt(yurt)}
                                className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg text-[11px] transition-colors cursor-pointer border border-[#E2E8F0]"
                              >
                                Düzenle
                              </button>

                              <button
                                onClick={() => deleteYurt(yurt.id, yurt.ad)}
                                className="px-2 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg text-[11px] transition-colors cursor-pointer border border-rose-200"
                              >
                                Sil
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* YURT EKLEME MODALI */}
            <AddYurtModal
              isOpen={isAddModalOpen}
              newYurt={newYurt}
              setNewYurt={setNewYurt}
              onClose={() => setIsAddModalOpen(false)}
              onSubmit={handleCreateYurt}
            />

            {/* YURT DÜZENLEME MODALI */}
            <EditYurtModal
              isOpen={isEditModalOpen}
              yurt={editingYurt}
              onClose={() => {
                setIsEditModalOpen(false);
                setEditingYurt(null);
              }}
              onUpdate={handleUpdateYurt}
            />
              </>
            )}

            {/* Google Analytics 4 (GA4) Canlı İzleyici - YALNIZCA SÜPER ADMİN İÇİN */}
            <GoogleAnalyticsLivePanel />
          </div>
        )}

        {/* ========================================================= */}
        {/* B. YURT YÖNETİCİSİ / MÜDÜRÜ TAM YETKİLİ KONTROL PANELİ */}
        {/* ========================================================= */}
        {currentUser.role === "yonetici" && (() => {
          // Dinamik İstatistik Hesaplamaları
          const openTickets = maintenanceTickets.filter((t) => t.durum !== "Çözüldü").length;

          const getStudentFloor = (student: Student): number => {
            const matchedRoom = rooms.find(
              (r) => (r.odaNo || "").trim().toLowerCase() === (student.odaNo || "").trim().toLowerCase()
            );
            if (matchedRoom && typeof matchedRoom.kat === "number" && !isNaN(matchedRoom.kat)) {
              return matchedRoom.kat;
            }
            const numMatch = (student.odaNo || "").match(/\d+/);
            if (numMatch) {
              const num = parseInt(numMatch[0], 10);
              if (!isNaN(num)) {
                return num >= 100 ? Math.floor(num / 100) : 0;
              }
            }
            return Number.MAX_SAFE_INTEGER;
          };

          const getFloorLabel = (floor: number): string => {
            if (floor === Number.MAX_SAFE_INTEGER) return "Kat Belirtilmemiş";
            if (floor === 0) return "Zemin Kat";
            return `${floor}. Kat`;
          };

          // Filtrelenmiş ve Kata Göre Sıralanmış Öğrenciler (1. Kat -> 2. Kat -> 3. Kat...)
          const filteredStudents = students
            .filter((s) => {
              const query = studentSearch.toLowerCase();
              return (
                s.adSoyad.toLowerCase().includes(query) ||
                s.odaNo.toLowerCase().includes(query) ||
                (s.eposta && s.eposta.toLowerCase().includes(query))
              );
            })
            .sort((a, b) => {
              const floorDiff = getStudentFloor(a) - getStudentFloor(b);
              if (floorDiff !== 0) return floorDiff;
              const roomDiff = (a.odaNo || "").localeCompare(b.odaNo || "", "tr", { numeric: true });
              if (roomDiff !== 0) return roomDiff;
              const bedDiff = (a.yatakNo || "").localeCompare(b.yatakNo || "", "tr", { numeric: true });
              if (bedDiff !== 0) return bedDiff;
              return (a.adSoyad || "").localeCompare(b.adSoyad || "", "tr");
            });

          const groupedStudentsByFloor = filteredStudents.reduce<
            Array<{ floor: number; label: string; items: Student[] }>
          >((groups, student) => {
            const floor = getStudentFloor(student);
            const lastGroup = groups[groups.length - 1];
            if (lastGroup && lastGroup.floor === floor) {
              lastGroup.items.push(student);
            } else {
              groups.push({ floor, label: getFloorLabel(floor), items: [student] });
            }
            return groups;
          }, []);

          return (
            <div className="space-y-4 sm:space-y-6">
              {/* YÖNETİCİ MODÜL SEKMELERİ (Masaüstü: Üst Yatay Sekmeler / Mobilde: Ortadan Kaldırıldı) */}
              <div className="hidden md:flex items-center justify-center gap-1 sm:gap-1.5 p-1 sm:p-1.5 bg-[#F1F5F9] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl sm:rounded-2xl overflow-x-auto no-scrollbar">
                {managerTabItems.map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setManagerTab(tab.id)}
                    className={`px-3 sm:px-4 py-1.5 sm:py-2.5 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${managerTab === tab.id
                        ? "bg-[#0284C7] text-white border border-[#0369A1]"
                        : "text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] hover:bg-white dark:hover:bg-[#0F172A]"
                      }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>


              {/* Sekme İçerikleri Konteyneri */}
              <div className="min-h-[500px] w-full space-y-4 sm:space-y-6">
                {/* ======================================================== */}
                {/* MODÜL 0: ANA SAYFA (GENEL BAKIŞ & DUYURULAR & KPI) */}
                {/* ======================================================== */}
                {managerTab === "anasayfa" && (
                  <div className="w-full space-y-4 sm:space-y-6">
                    {/* 1. Üst Özet & Hızlı Aksiyon Kartı */}
                    <div className="bg-white border border-[#E2E8F0] p-3.5 sm:p-4 rounded-2xl shadow-xs">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[#0284C7] bg-[#F1F5F9] px-2 py-0.5 rounded-md border border-[#E2E8F0]">
                          Yurt Müdürü Paneli
                        </span>
                      </div>
                      <h2 className="text-lg sm:text-xl font-black text-[#0F172A] mt-1.5">
                        Merhaba, {(yurtSettings.yetkiliAd || currentUser.name || "Aybuke Karahan").replace(/Yurt Müdürü/gi, "").replace(/[()]/g, "").trim() || "Aybuke Karahan"}!
                      </h2>
                    </div>

                    {/* 2. KPI İstatistik Sayaçları */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4">
                      {/* Öğrenci Kapasitesi */}
                      <button
                        type="button"
                        onClick={() => {
                          setManagerTab("ayarlar");
                          setOpenSettingsSections((prev) => ({ ...prev, ogrenciler: true }));
                        }}
                        className="bg-white border border-[#E2E8F0] hover:border-[#0284C7] p-3 sm:p-4.5 rounded-2xl text-left transition-all cursor-pointer group shadow-xs flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between gap-1 w-full">
                          <span className="text-[11px] sm:text-xs font-bold text-[#64748B] truncate">Kayıtlı Öğrenci</span>
                          <svg className="w-3.5 h-3.5 text-[#94A3B8] group-hover:text-[#0284C7] transition-transform group-hover:translate-x-0.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                          </svg>
                        </div>
                        <div className="mt-2 sm:mt-2.5">
                          <div className="flex items-baseline gap-1">
                            <span className="text-lg sm:text-2xl font-black text-[#0F172A]">{students.length}</span>
                            <span className="text-[11px] sm:text-xs text-[#64748B]">/ {yurtSettings.kapasite} Kapasite</span>
                          </div>
                          <div className="w-full bg-[#F1F5F9] h-1.5 rounded-full mt-2 overflow-hidden">
                            <div
                              className="bg-[#0284C7] h-full rounded-full transition-all"
                              style={{
                                width: `${Math.min(100, (students.length / (Number(yurtSettings.kapasite) || 1)) * 100)}%`,
                              }}
                            />
                          </div>
                        </div>
                      </button>

                      {/* Çamaşırhane Aktif */}
                      <button
                        type="button"
                        onClick={() => setManagerTab("camasirhane")}
                        className="bg-white border border-[#E2E8F0] hover:border-[#0284C7] p-3 sm:p-4.5 rounded-2xl text-left transition-all cursor-pointer group shadow-xs flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between gap-1 w-full">
                          <span className="text-[11px] sm:text-xs font-bold text-[#64748B] truncate">Çamaşırhane</span>
                          <svg className="w-3.5 h-3.5 text-[#94A3B8] group-hover:text-[#0284C7] transition-transform group-hover:translate-x-0.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                          </svg>
                        </div>
                        <div className="mt-2 sm:mt-2.5">
                          <div className="flex items-baseline gap-1">
                            <span className="text-lg sm:text-2xl font-black text-[#0F172A]">
                              {liveLaundrySlots.filter((s) => s.durum === "Yıkanıyor").length}
                            </span>
                            <span className="text-[11px] sm:text-xs text-[#64748B]">
                              Çalışıyor • {liveLaundrySlots.filter((s) => s.durum === "Sırada").length} Sırada
                            </span>
                          </div>
                        </div>
                      </button>

                      {/* Açık Arızalar */}
                      <button
                        type="button"
                        onClick={() => setManagerTab("arizalar")}
                        className="bg-white border border-[#E2E8F0] hover:border-[#0284C7] p-3 sm:p-4.5 rounded-2xl text-left transition-all cursor-pointer group shadow-xs flex flex-col justify-between"
                      >
                        <div className="flex items-center justify-between gap-1 w-full">
                          <span className="text-[11px] sm:text-xs font-bold text-[#64748B] truncate">Arıza Talepleri</span>
                          <svg className="w-3.5 h-3.5 text-[#94A3B8] group-hover:text-[#0284C7] transition-transform group-hover:translate-x-0.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
                          </svg>
                        </div>
                        <div className="mt-2 sm:mt-2.5">
                          <div className="flex items-baseline gap-1">
                            <span className={`text-lg sm:text-2xl font-black ${openTickets > 0 ? "text-rose-600" : "text-[#0F172A]"}`}>
                              {openTickets}
                            </span>
                            <span className="text-[11px] sm:text-xs text-[#64748B]">Açık Talep</span>
                          </div>
                          <p className={`text-[10px] sm:text-[11px] mt-1 truncate ${openTickets > 0 ? "text-rose-600 font-medium" : "text-[#64748B]"}`}>
                            {openTickets > 0 ? "Müdahale bekliyor" : "Bekleyen arıza yok"}
                          </p>
                        </div>
                      </button>
                    </div>

                    {/* 3. Günlük Yemeğe Katılım Durumu Kartı (Sadece Aktifken Görünür) */}
                    {yurtSettings.yemekKatilimAktif !== false && (
                      <div className="bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] p-4 sm:p-5 rounded-2xl sm:rounded-3xl space-y-3.5 shadow-xs transition-colors">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E2E8F0] dark:border-[#334155]">
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm sm:text-base font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                              Yemek Katılımı
                            </h3>
                            <span className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                              Bugün • {effectiveManagerAttendanceMeal === "kahvalti" ? "Kahvaltı" : "Akşam Yemeği"}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setManagerTab("yemekhane")}
                            className="text-xs font-bold text-[#0284C7] hover:underline cursor-pointer"
                          >
                            Menüye Git →
                          </button>
                        </div>

                        {dailyMenu.gorunumModu === "birlikte" && (
                          <div className="grid grid-cols-2 gap-2 p-1 bg-[#F8FAFC] dark:bg-[#0F172A] rounded-xl border border-[#E2E8F0] dark:border-[#334155]">
                            <button
                              type="button"
                              onClick={() => setAttendanceMealFilter("kahvalti")}
                              className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                                effectiveManagerAttendanceMeal === "kahvalti"
                                  ? "bg-[#0284C7] text-white shadow-2xs"
                                  : "text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]"
                              }`}
                            >
                              Sabah Kahvaltısı ({todayKahvaltiVarCount})
                            </button>
                            <button
                              type="button"
                              onClick={() => setAttendanceMealFilter("aksam")}
                              className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                                effectiveManagerAttendanceMeal === "aksam"
                                  ? "bg-[#0284C7] text-white shadow-2xs"
                                  : "text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]"
                              }`}
                            >
                              Akşam Yemeği ({todayAksamVarCount})
                            </button>
                          </div>
                        )}

                        {/* 2 Sade Sayaç */}
                        <div className="grid grid-cols-2 gap-3">
                          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 flex items-center justify-between">
                            <div>
                              <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 block">
                                Katılacak
                              </span>
                              <span className="text-2xl font-black text-emerald-700 dark:text-emerald-400">
                                {attendingCount}
                              </span>
                            </div>
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                          </div>

                          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/40 flex items-center justify-between">
                            <div>
                              <span className="text-xs font-semibold text-rose-800 dark:text-rose-300 block">
                                Katılmayacak
                              </span>
                              <span className="text-2xl font-black text-rose-700 dark:text-rose-400">
                                {notAttendingCount}
                              </span>
                            </div>
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                          </div>
                        </div>

                        {/* Alt Kısım: Öğrenci Listesi Aç/Kapat */}
                        <div className="pt-1 flex items-center justify-between text-xs">
                          <button
                            type="button"
                            onClick={() => setIsAttendanceListOpen(!isAttendanceListOpen)}
                            className="font-bold text-[#0284C7] hover:underline cursor-pointer"
                          >
                            {isAttendanceListOpen ? "Listeyi Kapat" : `Öğrenci Listesi (${todayMealAttendance.length})`}
                          </button>
                          <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                            Toplam {students.length} öğrenci
                          </span>
                        </div>

                        {/* Açılır Liste */}
                        {isAttendanceListOpen && (
                          <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#334155] grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto">
                            {todayMealAttendance.length === 0 ? (
                              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] italic py-1 col-span-2">
                                Henüz bildirim yapılmadı.
                              </p>
                            ) : (
                              todayMealAttendance.map((att) => (
                                <div
                                  key={att.id}
                                  className="p-2 rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] flex items-center justify-between text-xs"
                                >
                                  <span className="font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                                    {att.studentName}
                                  </span>
                                  <span
                                    className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${att.status === "var"
                                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                        : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                                      }`}
                                  >
                                    {att.status === "var" ? "Katılacak" : "Katılmayacak"}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* 4. YURT DUYURULARI VE PANO BÖLÜMÜ */}
                    <div className="bg-white border border-[#E2E8F0] p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-4">
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                        <h3 className="text-base sm:text-lg font-bold text-[#0F172A]">Duyurular</h3>
                        <button
                          type="button"
                          onClick={openNewAnnouncementModal}
                          className="min-h-[44px] sm:min-h-[36px] px-3.5 py-2 bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold text-xs rounded-xl cursor-pointer transition-colors border border-[#0369A1]"
                        >
                          + Yeni Duyuru Ekle
                        </button>
                      </div>

                      {announcements.length === 0 ? (
                        <div className="p-8 text-center bg-[#F8FAFC] rounded-2xl border border-[#E2E8F0] text-xs text-[#64748B]">
                          Henüz yayınlanmış bir duyuru bulunmuyor. Yeni duyuru eklemek için yukarıdaki butonu kullanabilirsiniz.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                          {announcements.map((a) => (
                            <div
                              key={a.id}
                              className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl space-y-2 hover:border-[#0284C7] transition-all"
                            >
                              <div className="flex justify-between items-center gap-2">
                                <span className="text-[11px] font-medium text-[#64748B]">{a.tarih}</span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openEditAnnouncementModal(a)}
                                    className="px-2.5 py-1 min-h-[44px] sm:min-h-[30px] text-[#0284C7] hover:bg-sky-50 rounded-lg text-xs cursor-pointer font-bold transition-colors"
                                  >
                                    Düzenle
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteAnnouncement(a.id)}
                                    className="px-2 py-1 min-h-[44px] sm:min-h-[30px] text-[#64748B] hover:text-rose-600 hover:bg-rose-50 rounded-lg text-xs cursor-pointer font-bold transition-colors"
                                  >
                                    Sil
                                  </button>
                                </div>
                              </div>
                              <h4 className="text-sm font-bold text-[#0F172A]">{a.baslik}</h4>
                              <p className="text-xs text-[#64748B] leading-relaxed">{a.icerik}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ======================================================== */}
                {/* MODÜL 2: ODA & YATAK YÖNETİMİ (TAM YETKİLİ) */}
                {/* ======================================================== */}
                {managerTab === "odalar" && (
                  <div className="bg-white dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#1E293B] p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-6 shadow-xs">
                    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                      <h3 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">Odalar</h3>

                      <button
                        onClick={() => setIsAddRoomModalOpen(true)}
                        className="px-4 py-2 bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold text-xs rounded-xl shadow cursor-pointer transition-all"
                      >
                        + Yeni Oda
                      </button>
                    </div>

                    {/* Odalar Kart Izgarası */}
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {rooms.length === 0 ? (
                        <div className="col-span-full p-8 text-center bg-[#F8FAFC] dark:bg-[#1E293B] border border-dashed border-[#CBD5E1] dark:border-[#334155] rounded-2xl text-slate-500 dark:text-slate-400 text-xs sm:text-sm">
                          Henüz kayıtlı oda bulunmamaktadır. &ldquo;Yeni Oda Ekle&rdquo; butonu ile oda tanımlayabilirsiniz.
                        </div>
                      ) : (
                        rooms.map((room) => {
                          const roomStudents = students.filter((s) => s.odaNo === room.odaNo);
                          const isFull = room.doluYatak >= room.kapasite;

                          return (
                            <div
                              key={room.id}
                              className="bg-[#F8FAFC] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] p-4 sm:p-5 rounded-2xl space-y-3 relative hover:border-[#0284C7] dark:hover:border-[#38BDF8] transition-all shadow-xs"
                            >
                              <div className="flex justify-between items-start">
                                <div>
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white dark:bg-[#0F172A] text-[#0284C7] dark:text-[#38BDF8] border border-[#E2E8F0] dark:border-[#334155]">
                                    {room.blok} • Kat {room.kat}
                                  </span>
                                  <h4 className="text-lg sm:text-xl font-black text-[#0F172A] dark:text-[#F8FAFC] mt-1">Oda {room.odaNo}</h4>
                                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{room.odaTipi}</p>
                                </div>

                                <div className="flex items-center gap-1.5">
                                  <button
                                    onClick={() => setEditingRoom(room)}
                                    className="px-2.5 py-1 bg-white hover:bg-[#F1F5F9] dark:bg-[#0F172A] dark:hover:bg-[#162032] text-slate-700 dark:text-slate-200 border border-[#E2E8F0] dark:border-[#334155] font-bold rounded-lg text-xs cursor-pointer transition-colors"
                                    title="Oda özelliklerini ve kapasitesini düzenle"
                                  >
                                    Düzenle
                                  </button>
                                  <button
                                    onClick={() => handleDeleteRoom(room.id, room.odaNo)}
                                    className="px-2 py-1 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/60 text-rose-600 dark:text-rose-300 font-bold rounded-lg text-xs cursor-pointer transition-all border border-rose-200 dark:border-rose-900"
                                    title="Odayı sil"
                                  >
                                    Sil
                                  </button>
                                </div>
                              </div>

                              {/* Doluluk Barı */}
                              <div>
                                <div className="flex justify-between text-xs text-[#64748B] dark:text-[#94A3B8] mb-1">
                                  <span>Doluluk: <strong className="text-[#0F172A] dark:text-[#F8FAFC]">{room.doluYatak} / {room.kapasite} Yatak</strong></span>
                                  <span className="text-[#0F172A] dark:text-[#F8FAFC] font-semibold">{room.odaTipi}</span>
                                </div>
                                <div className="w-full bg-[#E2E8F0] dark:bg-[#334155] h-2 rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all ${isFull ? "bg-rose-500" : "bg-[#0284C7]"
                                      }`}
                                    style={{ width: `${Math.min(100, (room.doluYatak / (room.kapasite || 1)) * 100)}%` }}
                                  />
                                </div>
                              </div>

                              {/* YATAK VE ÖĞRENCİ DETAYI */}
                              <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#334155] space-y-2">
                                <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] block">
                                  Yatak Durumu ({room.kapasite} Yataklı):
                                </span>

                                <div className="space-y-1.5">
                                  {Array.from({ length: room.kapasite }).map((_, idx) => {
                                    const bedNo = String(idx + 1);
                                    const studentInBed = roomStudents.find((s) => s.yatakNo === bedNo);

                                    return (
                                      <div
                                        key={bedNo}
                                        className="p-2 rounded-xl bg-white dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] flex items-center justify-between text-xs"
                                      >
                                        <div className="flex items-center gap-2">
                                          <span className="w-6 h-6 rounded-md bg-[#F1F5F9] dark:bg-[#1E293B] text-[#0284C7] dark:text-[#38BDF8] flex items-center justify-center text-[10px] font-bold">
                                            Y{bedNo}
                                          </span>
                                          {studentInBed ? (
                                            <div>
                                              <span className="font-bold text-[#0F172A] dark:text-[#F8FAFC] block">{studentInBed.adSoyad}</span>
                                              <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">{studentInBed.kullaniciAdi || studentInBed.eposta || ""}</span>
                                            </div>
                                          ) : (
                                            <span className="text-slate-400 dark:text-slate-500 italic">Boş Yatak</span>
                                          )}
                                        </div>

                                        {studentInBed ? (
                                          <button
                                            onClick={() => setEditingStudent(studentInBed)}
                                            className="text-[11px] text-[#0284C7] dark:text-[#38BDF8] hover:underline font-semibold cursor-pointer"
                                            title="Öğrencinin odasını/yatağını değiştir"
                                          >
                                            Taşı
                                          </button>
                                        ) : (
                                          <button
                                            onClick={() => {
                                              setNewStudent({ ...newStudent, odaNo: room.odaNo, yatakNo: bedNo });
                                              setIsAddStudentModalOpen(true);
                                            }}
                                            className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline font-semibold cursor-pointer"
                                          >
                                            + Öğrenci Ver
                                          </button>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          );
                        }))}
                    </div>
                  </div>
                )}

                {/* ======================================================== */}
                {/* MODÜL 5: YEMEKHANE MENÜSÜ & KALORİ YÖNETİMİ */}
                {/* ======================================================== */}
                {managerTab === "yemekhane" && (
                  <div className="w-full space-y-4">
                    {/* Menü Girişi Formu */}
                    <div className="bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] p-5 sm:p-7 rounded-2xl sm:rounded-3xl space-y-5 shadow-xs transition-colors">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0] dark:border-[#334155]">
                        <div>
                          <h3 className="text-base sm:text-lg font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                            Menü Girişi
                          </h3>
                          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                            Tarih: {formatTurkishDate(dailyMenu.tarih || getTodayDateKey())}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            00:00 Otomatik Sıfırlama Aktif
                          </span>
                        </div>
                      </div>

                      <form onSubmit={handleSaveMenu} className="space-y-4 text-xs">
                        {/* 1. YEMEK GİRİŞ ALANLARI */}
                        <div className="space-y-4">
                          <div className="flex items-center pb-2 border-b border-[#E2E8F0] dark:border-[#334155]">
                            <div className="inline-flex items-center gap-1 bg-[#F8FAFC] dark:bg-[#0F172A] p-1 rounded-xl border border-[#E2E8F0] dark:border-[#334155] shadow-xs">
                              <button
                                type="button"
                                onClick={() => handleSelectMealMode("kahvalti")}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${dailyMenu.gorunumModu === "tek" && dailyMenu.aktifOgun === "kahvalti"
                                    ? "bg-[#0284C7] text-white border border-[#0369A1] shadow-xs"
                                    : "text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] hover:bg-white dark:hover:bg-[#1E293B]"
                                  }`}
                              >
                                Kahvaltı
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSelectMealMode("aksam")}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${dailyMenu.gorunumModu === "tek" && dailyMenu.aktifOgun === "aksam"
                                    ? "bg-[#0284C7] text-white border border-[#0369A1] shadow-xs"
                                    : "text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] hover:bg-white dark:hover:bg-[#1E293B]"
                                  }`}
                              >
                                Akşam Yemeği
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSelectMealMode("birlikte")}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${dailyMenu.gorunumModu === "birlikte"
                                    ? "bg-[#0284C7] text-white border border-[#0369A1] shadow-xs"
                                    : "text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] hover:bg-white dark:hover:bg-[#1E293B]"
                                  }`}
                              >
                                İkisi de
                              </button>
                            </div>
                          </div>

                          {/* Yemek Alanları */}
                          <div className={dailyMenu.gorunumModu === "birlikte" ? "grid grid-cols-1 md:grid-cols-2 gap-4" : "space-y-4"}>
                            {/* Kahvaltı Bloğu: Birlikte modunda veya Tekli modda Kahvaltı seçiliyse görünür */}
                            {(dailyMenu.gorunumModu === "birlikte" || dailyMenu.aktifOgun === "kahvalti") && (
                              <div className="p-4 bg-[#F8FAFC] dark:bg-[#0F172A] rounded-2xl border border-[#E2E8F0] dark:border-[#334155] space-y-3">
                                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                                  <label className="text-[#64748B] dark:text-[#94A3B8] font-bold flex items-center gap-1.5">
                                    Sabah Kahvaltısı Menüsü & Saati
                                  </label>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs text-[#64748B] dark:text-[#94A3B8] font-medium">Saat:</span>
                                    <span className="text-xs font-mono font-semibold text-[#0F172A] dark:text-[#F1F5F9] tracking-wide">
                                      {dailyMenu.kahvaltiSaat}
                                    </span>
                                  </div>
                                </div>
                                <textarea
                                  rows={3}
                                  value={dailyMenu.kahvalti}
                                  onChange={(e) => {
                                    const nextText = e.target.value;
                                    setDailyMenu((prev) => ({
                                      ...prev,
                                      kahvalti: nextText,
                                      kahvaltiKalori: "",
                                    }));
                                    scheduleAutoCalorie("kahvalti", nextText);
                                  }}
                                  onBlur={() => {
                                    if (dailyMenu.kahvalti.trim() && !dailyMenu.kahvaltiKalori.trim()) {
                                      const t = autoCalorieTimersRef.current.kahvalti;
                                      if (t) clearTimeout(t);
                                      void autoCalculateMealCalorie("kahvalti", dailyMenu.kahvalti);
                                    }
                                  }}
                                  placeholder="Kahvaltı içeriğini girin (Enter ile alt alta listeleyebilirsiniz)..."
                                  style={{ minHeight: "92px", height: "92px" }}
                                  className="w-full bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 py-2.5 text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20 leading-relaxed resize-none shadow-2xs transition-colors"
                                />
                                <div className="flex items-center gap-2 pt-1">
                                  <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] shrink-0">
                                    Kalori:
                                  </span>
                                  <input
                                    type="text"
                                    value={dailyMenu.kahvaltiKalori}
                                    onChange={(e) =>
                                      setDailyMenu({ ...dailyMenu, kahvaltiKalori: e.target.value })
                                    }
                                    placeholder={
                                      isCalculatingCalories
                                        ? "Hesaplanıyor..."
                                        : "Otomatik hesaplanır (örn: 620 kcal)"
                                    }
                                    className="w-full bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-lg px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0284C7] min-h-[36px]"
                                  />
                                </div>
                              </div>
                            )}

                            {/* Akşam Yemeği Bloğu: Birlikte modunda veya Tekli modda Akşam Yemeği seçiliyse görünür */}
                            {(dailyMenu.gorunumModu === "birlikte" || dailyMenu.aktifOgun === "aksam") && (
                              <div className="p-4 bg-[#F8FAFC] dark:bg-[#0F172A] rounded-2xl border border-[#E2E8F0] dark:border-[#334155] space-y-3">
                                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
                                  <label className="text-[#64748B] dark:text-[#94A3B8] font-bold flex items-center gap-1.5">
                                    Akşam Yemeği Menüsü & Saati
                                  </label>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs text-[#64748B] dark:text-[#94A3B8] font-medium">Saat:</span>
                                    <span className="text-xs font-mono font-semibold text-[#0F172A] dark:text-[#F1F5F9] tracking-wide">
                                      {dailyMenu.aksamSaat}
                                    </span>
                                  </div>
                                </div>
                                <textarea
                                  rows={3}
                                  value={dailyMenu.aksam}
                                  onChange={(e) => {
                                    const nextText = e.target.value;
                                    setDailyMenu((prev) => ({
                                      ...prev,
                                      aksam: nextText,
                                      aksamKalori: "",
                                    }));
                                    scheduleAutoCalorie("aksam", nextText);
                                  }}
                                  onBlur={() => {
                                    if (dailyMenu.aksam.trim() && !dailyMenu.aksamKalori.trim()) {
                                      const t = autoCalorieTimersRef.current.aksam;
                                      if (t) clearTimeout(t);
                                      void autoCalculateMealCalorie("aksam", dailyMenu.aksam);
                                    }
                                  }}
                                  placeholder="Akşam menüsü içeriğini girin (Enter ile alt alta listeleyebilirsiniz)..."
                                  style={{ minHeight: "92px", height: "92px" }}
                                  className="w-full bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 py-2.5 text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20 leading-relaxed resize-none shadow-2xs transition-colors"
                                />
                                <div className="flex items-center gap-2 pt-1">
                                  <span className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] shrink-0">
                                    Kalori:
                                  </span>
                                  <input
                                    type="text"
                                    value={dailyMenu.aksamKalori}
                                    onChange={(e) =>
                                      setDailyMenu({ ...dailyMenu, aksamKalori: e.target.value })
                                    }
                                    placeholder={
                                      isCalculatingCalories
                                        ? "Hesaplanıyor..."
                                        : "Otomatik hesaplanır (örn: 880 kcal)"
                                    }
                                    className="w-full bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-lg px-2.5 py-1.5 text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0284C7] min-h-[36px]"
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* BUTONLAR: KAYDET VE SIFIRLA */}
                        <div className="flex flex-col sm:flex-row items-center gap-3 pt-2">
                          <button
                            type="submit"
                            disabled={isCalculatingCalories}
                            className="w-full sm:flex-1 py-3 bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold rounded-xl cursor-pointer shadow-xs transition-colors flex items-center justify-center gap-2 border border-[#0369A1] disabled:opacity-60 min-h-[44px]"
                          >
                            {isCalculatingCalories ? "Kalori Hesaplanıyor ve Kaydediliyor..." : "Menüyü Kaydet ve Yayınla"}
                          </button>
                          <button
                            type="button"
                            onClick={handleManualResetMenu}
                            className="w-full sm:w-auto px-4 py-3 bg-[#F8FAFC] dark:bg-[#0F172A] hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 font-bold rounded-xl cursor-pointer transition-colors border border-[#E2E8F0] dark:border-[#334155] hover:border-rose-300 dark:hover:border-rose-800/40 text-center"
                          >
                            Günün Menüsünü Sıfırla
                          </button>
                        </div>
                      </form>

                      {/* Ayarlar Hızlı Geçiş Kutusu */}
                      <div className="p-3 bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] rounded-xl flex items-center justify-between text-xs">
                        <span className="text-[#64748B] dark:text-[#94A3B8]">Servis saatleri ve gösterim ayarları:</span>
                        <button
                          type="button"
                          onClick={() => setManagerTab("ayarlar")}
                          className="text-[#0F172A] dark:text-[#38BDF8] font-bold hover:underline cursor-pointer"
                        >
                          Yurt Ayarları →
                        </button>
                      </div>
                    </div>

                    {/* Geçmiş Yemek Menüleri Panosu */}
                    <PastMenusPanel
                      yurtId={currentUser?.selectedYurtId || yurtlar[0]?.id}
                      refreshKey={pastMenusRefreshKey}
                      onStatusToast={showToast}
                      onMenuChanged={({ id, tarih, kahvalti, aksam, deleted }) => {
                        const todayKey = getTodayDateKey();
                        const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id;
                        if (tarih === todayKey && !id.includes("_arsiv_")) {
                          const nextMenu = deleted
                            ? getResetDailyMenu(dailyMenu)
                            : {
                                ...dailyMenu,
                                kahvalti,
                                aksam,
                              };
                          setDailyMenu(nextMenu);
                          if (typeof window !== "undefined") {
                            localStorage.setItem("yurtify_menu", JSON.stringify(nextMenu));
                            if (targetYurtId) {
                              localStorage.setItem(`yurtify_${targetYurtId}_menu`, JSON.stringify(nextMenu));
                            }
                          }
                        }
                        broadcastPortalSync(targetYurtId);
                      }}
                    />

                    {/* Yapay Zeka Mutfak Stok, Tarif & Katılım Bazlı Gider Planlayıcı */}
                    <KitchenAiPlanner
                      stockItems={kitchenStock}
                      onAddStockItem={handleAddKitchenStock}
                      onUpdateStockItem={handleUpdateKitchenStock}
                      onSeedDefaultStock={handleSeedDefaultKitchenStock}
                      onUpdateStockQuantity={handleUpdateKitchenStockQuantity}
                      onDeleteStockItem={handleDeleteKitchenStock}
                      onDeductStockBulk={handleDeductKitchenStockBulk}
                      onApplyMenuToForm={handleApplyAiMenuToForm}
                      mealAttendance={mealAttendance}
                      todayVarCount={attendingCount}
                      totalStudents={students.length}
                      showToast={showToast}
                    />

                    {/* Günün Menü Değerlendirmeleri ve Öğrenci Yorumları (Sadece Aktifken Görünür) */}
                    {yurtSettings.yemekDegerlendirmeAktif !== false && (
                    <div className="bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] p-4 sm:p-5 rounded-2xl space-y-3 shadow-xs transition-colors">
                      {(() => {
                        const todayKey = getTodayDateKey();
                        const todayRatings = mealRatings.filter((r) => r.date === todayKey);
                        const avgScore = todayRatings.length > 0
                          ? (todayRatings.reduce((acc, r) => acc + r.rating, 0) / todayRatings.length).toFixed(1)
                          : "0.0";
                        const satisfiedCount = todayRatings.filter((r) => r.rating >= 4).length;
                        const satisfactionRate = todayRatings.length > 0
                          ? Math.round((satisfiedCount / todayRatings.length) * 100)
                          : 0;

                        return (
                          <div className="space-y-3">
                            <div className="flex items-center justify-between pb-2 border-b border-[#E2E8F0] dark:border-[#334155]">
                              <div>
                                <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">
                                  Yemek Değerlendirmeleri
                                </h4>
                                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                                  Günün menüsüne ait öğrenci puan ve geri bildirimleri
                                </p>
                              </div>
                              {todayRatings.length > 0 && (
                                <span className="text-[11px] font-semibold text-[#0284C7] dark:text-[#38BDF8] bg-sky-50 dark:bg-sky-950/40 px-2.5 py-1 rounded-lg border border-sky-200 dark:border-sky-800/40">
                                  {todayRatings.length} Yorum
                                </span>
                              )}
                            </div>

                            {/* Kompakt 3'lü İstatistik Şeridi (Mobilde dikey taşma yapmaz) */}
                            <div className="grid grid-cols-3 gap-2 p-2.5 bg-[#F8FAFC] dark:bg-[#0F172A] rounded-xl border border-[#E2E8F0] dark:border-[#334155] text-center">
                              <div>
                                <span className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8] block">Ortalama</span>
                                <span className="text-sm sm:text-base font-black text-[#0F172A] dark:text-[#F1F5F9]">
                                  {avgScore} <span className="text-[10px] font-normal text-[#64748B]">/ 5</span>
                                </span>
                              </div>
                              <div className="border-x border-[#E2E8F0] dark:border-[#334155]">
                                <span className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8] block">Katılım</span>
                                <span className="text-sm sm:text-base font-black text-[#0F172A] dark:text-[#F1F5F9]">
                                  {todayRatings.length} <span className="text-[10px] font-normal text-[#64748B]">öğrenci</span>
                                </span>
                              </div>
                              <div>
                                <span className="text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8] block">Memnuniyet</span>
                                <span className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400">
                                  %{satisfactionRate}
                                </span>
                              </div>
                            </div>

                            {/* Yorumlar Listesi veya Sade Bilgi Metni */}
                            {todayRatings.length === 0 ? (
                              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] italic text-center py-2">
                                Bugün için henüz değerlendirme yapılmadı.
                              </p>
                            ) : (
                              <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                                {todayRatings.map((r) => (
                                  <div
                                    key={r.id}
                                    className="p-2.5 rounded-xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] space-y-1 text-xs"
                                  >
                                    <div className="flex items-center justify-between">
                                      <div className="flex items-center gap-1.5 font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                                        <span>{r.studentName}</span>
                                        {r.odaNo && (
                                          <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                                            (Oda {r.odaNo})
                                          </span>
                                        )}
                                      </div>
                                      <span className="font-bold text-amber-600 dark:text-amber-400 text-xs">
                                        {r.rating} / 5
                                      </span>
                                    </div>
                                    {r.comment && (
                                      <p className="text-stone-700 dark:text-stone-300 text-[11.5px] leading-relaxed pt-0.5">
                                        &ldquo;{r.comment}&rdquo;
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                    )}
                  </div>
                )}

                {/* ======================================================== */}
                {/* MODÜL 5.5: ÇAMAŞIRHANE SIRASI VE REZERVASYON TAKVİMİ */}
                {/* ======================================================== */}
                {managerTab === "camasirhane" && (() => {
                  const timeSlots = [
                    "08:00 - 09:30",
                    "09:30 - 11:00",
                    "11:00 - 12:30",
                    "13:00 - 14:30",
                    "14:30 - 16:00",
                    "16:00 - 17:30",
                    "17:30 - 19:00",
                    "19:00 - 20:30",
                    "20:30 - 22:00",
                  ];

                  // Türkçe Tarih Formatlayıcı
                  const formatLaundryTurkishDate = (dateStr: string) => {
                    if (!dateStr) return "";
                    const parts = dateStr.split("-").map(Number);
                    if (parts.length !== 3) return dateStr;
                    const [y, m, d] = parts;
                    const dateObj = new Date(y, m - 1, d);
                    const dayNames = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
                    const monthNames = [
                      "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
                      "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"
                    ];
                    const dayOfWeek = dayNames[dateObj.getDay()] || "";
                    const monthName = monthNames[m - 1] || "";
                    return `${d} ${monthName} ${y} – ${dayOfWeek}`;
                  };

                  // Aylık Takvim Hesaplamaları
                  const turkishMonthNames = [
                    "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
                    "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"
                  ];

                  const currentMonthLabel = `${turkishMonthNames[laundryViewMonth]} ${laundryViewYear}`;

                  // Ayın toplam gün sayısı
                  const daysInCurrentMonth = new Date(laundryViewYear, laundryViewMonth + 1, 0).getDate();
                  // Ayın 1. gününün haftanın hangi günü olduğu (0: Pazartesi ... 6: Pazar)
                  const firstDayWeekday = (new Date(laundryViewYear, laundryViewMonth, 1).getDay() + 6) % 7;
                  // Bir önceki ayın toplam gün sayısı
                  const daysInPreviousMonth = new Date(laundryViewYear, laundryViewMonth, 0).getDate();

                  const prevM = laundryViewMonth === 0 ? 11 : laundryViewMonth - 1;
                  const prevY = laundryViewMonth === 0 ? laundryViewYear - 1 : laundryViewYear;
                  const prevMonthDays = [];
                  for (let i = firstDayWeekday - 1; i >= 0; i--) {
                    const dayNum = daysInPreviousMonth - i;
                    const dateStr = `${prevY}-${String(prevM + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
                    prevMonthDays.push({
                      dateStr,
                      dayNum,
                      isCurrentMonth: false,
                      year: prevY,
                      month: prevM,
                    });
                  }

                  const currentMonthDays = [];
                  for (let d = 1; d <= daysInCurrentMonth; d++) {
                    const dateStr = `${laundryViewYear}-${String(laundryViewMonth + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                    currentMonthDays.push({
                      dateStr,
                      dayNum: d,
                      isCurrentMonth: true,
                      year: laundryViewYear,
                      month: laundryViewMonth,
                    });
                  }

                  const totalSoFar = prevMonthDays.length + currentMonthDays.length;
                  const trailingDaysNeeded = (7 - (totalSoFar % 7)) % 7;
                  const nextM = laundryViewMonth === 11 ? 0 : laundryViewMonth + 1;
                  const nextY = laundryViewMonth === 11 ? laundryViewYear + 1 : laundryViewYear;
                  const nextMonthDays = [];
                  for (let d = 1; d <= trailingDaysNeeded; d++) {
                    const dateStr = `${nextY}-${String(nextM + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                    nextMonthDays.push({
                      dateStr,
                      dayNum: d,
                      isCurrentMonth: false,
                      year: nextY,
                      month: nextM,
                    });
                  }

                  const calendarCells = [...prevMonthDays, ...currentMonthDays, ...nextMonthDays];

                  // Bugünün tarihi
                  const todayObj = new Date();
                  const todayDateStr = `${todayObj.getFullYear()}-${String(todayObj.getMonth() + 1).padStart(2, "0")}-${String(todayObj.getDate()).padStart(2, "0")}`;

                  const goToPrevMonth = () => {
                    if (laundryViewMonth === 0) {
                      setLaundryViewYear((y) => y - 1);
                      setLaundryViewMonth(11);
                    } else {
                      setLaundryViewMonth((m) => m - 1);
                    }
                  };

                  const goToNextMonth = () => {
                    if (laundryViewMonth === 11) {
                      setLaundryViewYear((y) => y + 1);
                      setLaundryViewMonth(0);
                    } else {
                      setLaundryViewMonth((m) => m + 1);
                    }
                  };

                  const goToToday = () => {
                    const now = new Date();
                    setLaundryViewYear(now.getFullYear());
                    setLaundryViewMonth(now.getMonth());
                    const nowStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
                    setSelectedLaundryDate(nowStr);
                  };

                  const daySlots = liveLaundrySlots.filter((s) => normalizeDateStr(s.tarih) === selectedLaundryDate);
                  const filteredSlots = daySlots.filter((s) => {
                    if (laundryMachineFilter === "all") return true;
                    if (laundryMachineFilter === "yikama") return s.makineNo.includes("Makine") || laundryMachines.find(m => m.id === s.makineNo)?.tur === "yikama";
                    if (laundryMachineFilter === "kurutma") return s.makineNo.includes("Kurutma") || laundryMachines.find(m => m.id === s.makineNo)?.tur === "kurutma";
                    return s.makineNo === laundryMachineFilter;
                  });

                  const activeWashingCount = liveLaundrySlots.filter(s => normalizeDateStr(s.tarih) === selectedLaundryDate && s.durum === "Yıkanıyor").length;
                  const inQueueCount = liveLaundrySlots.filter(s => normalizeDateStr(s.tarih) === selectedLaundryDate && s.durum === "Sırada").length;

                  // Seçili günün haftalık gün şeridi (iOS Takvim Tarzı: Pazartesi - Pazar)
                  const [selY, selM, selD] = selectedLaundryDate.split("-").map(Number);
                  const selectedDateObj = new Date(selY, selM - 1, selD);
                  const dayOfWeekIdx = (selectedDateObj.getDay() + 6) % 7; // 0: Pzt ... 6: Paz
                  const mondayDateObj = new Date(selY, selM - 1, selD - dayOfWeekIdx);

                  const weekStripDays = [];
                  const shortDayNames = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
                  for (let i = 0; i < 7; i++) {
                    const dObj = new Date(mondayDateObj.getFullYear(), mondayDateObj.getMonth(), mondayDateObj.getDate() + i);
                    const dateStr = `${dObj.getFullYear()}-${String(dObj.getMonth() + 1).padStart(2, "0")}-${String(dObj.getDate()).padStart(2, "0")}`;
                    const slotsCount = liveLaundrySlots.filter(s => normalizeDateStr(s.tarih) === dateStr && s.durum !== "İptal").length;
                    const activeCount = liveLaundrySlots.filter(s => normalizeDateStr(s.tarih) === dateStr && s.durum === "Yıkanıyor").length;
                    const queueCount = liveLaundrySlots.filter(s => normalizeDateStr(s.tarih) === dateStr && s.durum === "Sırada").length;
                    weekStripDays.push({
                      dateStr,
                      dayNum: dObj.getDate(),
                      dayName: shortDayNames[i],
                      isToday: dateStr === todayDateStr,
                      isSelected: dateStr === selectedLaundryDate,
                      slotsCount,
                      activeCount,
                      queueCount,
                    });
                  }

                  const timelineHours = [
                    "08:00",
                    "09:00",
                    "10:00",
                    "11:00",
                    "12:00",
                    "13:00",
                    "14:00",
                    "15:00",
                    "16:00",
                    "17:00",
                    "18:00",
                    "19:00",
                    "20:00",
                    "21:00",
                    "22:00",
                  ];

                  const currentHourNum = todayObj.getHours();

                  const getSlotsForHour = (hourStr: string) => {
                    const hourNum = parseInt(hourStr.split(":")[0], 10);
                    return filteredSlots.filter((slot) => {
                      const { startMinutes } = parseSlotMinutes(slot.saatAraligi);
                      const startHour = Math.floor(startMinutes / 60);
                      return startHour === hourNum;
                    });
                  };

                  // ========================================================
                  // CANLI / ŞU ANKİ SIRA VE MAKİNE DURUMU HESAPLAMALARI
                  // ========================================================
                  const allActiveSlots = liveLaundrySlots.filter(
                    (s) => s.durum === "Yıkanıyor" || s.durum === "Sırada"
                  );

                  const currentDisplayedQueue = allActiveSlots;

                  const activeWashingNow = currentDisplayedQueue.filter((s) => s.durum === "Yıkanıyor");
                  const waitingQueueList = currentDisplayedQueue.filter((s) => s.durum === "Sırada");

                  const freeMachinesList = laundryMachines.filter(
                    (m) =>
                      !liveLaundrySlots.some(
                        (s) =>
                          (resolveMachineName(s.makineNo, laundryMachines) === cleanMachineName(m.name || m.id) ||
                            s.makineNo === m.id) &&
                          s.durum === "Yıkanıyor"
                      )
                  );

                  const allSortedLaundrySlots = [...liveLaundrySlots].sort((a, b) => {
                    const dateDiff = normalizeDateStr(b.tarih).localeCompare(normalizeDateStr(a.tarih));
                    if (dateDiff !== 0) return dateDiff;
                    return parseSlotMinutes(b.saatAraligi).startMinutes - parseSlotMinutes(a.saatAraligi).startMinutes;
                  });

                  const filteredLaundryHistoryList = allSortedLaundrySlots.filter((slot) => {
                    if (laundryListStatusFilter === "all") return true;
                    return slot.durum === laundryListStatusFilter;
                  });

                  return (
                    <div className="space-y-4">
                      {/* ======================================================== */}
                      {/* ŞU ANKİ DURUM PANOSU: YIKANIYOR - SIRADA - BOŞTA         */}
                      {/* ======================================================== */}
                      <div className="bg-white dark:bg-[#1E293B] rounded-2xl sm:rounded-3xl border border-[#E2E8F0] dark:border-[#334155] p-4 sm:p-5 shadow-xs space-y-4 transition-all">
                        {/* Pano Üst Başlık */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0] dark:border-[#334155]">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                            <h4 className="text-sm sm:text-base font-black text-[#0F172A] dark:text-[#F1F5F9] tracking-tight">
                              Şu Anki Durum Panosu
                            </h4>
                            <span className="text-[11px] font-bold text-[#64748B] dark:text-[#94A3B8] hidden sm:inline">
                              • {activeWashingNow.length} Yıkanıyor • {waitingQueueList.length} Sırada • {freeMachinesList.length} Boşta
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setNewLaundry((p) => ({
                                  ...p,
                                  tarih: selectedLaundryDate,
                                  makineNo: cleanMachineName(laundryMachines[0]?.name || laundryMachines[0]?.id || "Makine 1"),
                                }));
                                setIsAddLaundryModalOpen(true);
                              }}
                              className="px-3.5 py-1 bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold text-xs rounded-xl shadow-xs transition-all cursor-pointer whitespace-nowrap active:scale-95 border border-[#0369A1] min-h-[36px]"
                            >
                              + Sıra Ekle
                            </button>
                          </div>
                        </div>

                        {/* 3 Ana Blok: Yıkanıyor / Sırada / Boşta */}
                        <div className="space-y-3.5">
                          {/* 1. YIKANIYOR BLOĞU */}
                          <div className="p-3.5 sm:p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800/40 bg-emerald-50/60 dark:bg-emerald-950/25 space-y-3">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-emerald-600 animate-pulse" />
                                <span className="text-xs sm:text-sm font-black text-emerald-900 dark:text-emerald-300 uppercase tracking-wider">
                                  Yıkanıyor
                                </span>
                              </div>
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700/60">
                                {activeWashingNow.length} Makine Aktif
                              </span>
                            </div>

                            {activeWashingNow.length === 0 ? (
                              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] py-1 italic">
                                Şu anda yıkamada olan makine bulunmuyor.
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                {activeWashingNow.map((slot) => (
                                  <div
                                    key={slot.id}
                                    className="p-3 bg-white dark:bg-[#1E293B] rounded-xl border border-emerald-200 dark:border-emerald-800/60 shadow-2xs flex flex-col justify-between gap-2.5"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <div className="min-w-0">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="font-bold text-xs text-[#0F172A] dark:text-[#F1F5F9] truncate">
                                            {resolveMachineName(slot.makineNo, laundryMachines)}
                                          </span>
                                        </div>
                                        <p className="font-semibold text-xs text-[#0F172A] dark:text-[#F1F5F9] mt-0.5 truncate">
                                          {slot.ogrenciAd}
                                        </p>
                                        <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8]">
                                          Oda {slot.odaNo}
                                        </p>
                                      </div>
                                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-[#F1F5F9] dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F1F5F9] border border-[#E2E8F0] dark:border-[#334155] shrink-0">
                                        {slot.saatAraligi}
                                      </span>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => handleUpdateLaundryStatus(slot.id, "Tamamlandı")}
                                      className="w-full py-1.5 px-2 bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold text-xs rounded-lg transition-colors cursor-pointer text-center"
                                    >
                                      Yıkamayı Bitir
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* 2. SIRADA BLOĞU */}
                          <div className="p-3.5 sm:p-4 rounded-2xl border border-[#0284C7]/30 dark:border-sky-800/40 bg-[#F0F9FF] dark:bg-sky-950/20 space-y-3">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-[#0284C7] dark:bg-sky-400" />
                                <span className="text-xs sm:text-sm font-black text-[#0369A1] dark:text-sky-300 uppercase tracking-wider">
                                  Sırada
                                </span>
                              </div>
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#0284C7]/15 dark:bg-sky-900/40 text-[#0369A1] dark:text-sky-300 border border-[#0284C7]/30 dark:border-sky-700/60">
                                {waitingQueueList.length} Öğrenci
                              </span>
                            </div>

                            {waitingQueueList.length === 0 ? (
                              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] py-1 italic">
                                Sırada bekleyen öğrenci bulunmuyor.
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                {waitingQueueList.map((slot, idx) => (
                                  <div
                                    key={slot.id}
                                    className="p-2.5 sm:p-3 bg-white dark:bg-[#1E293B] rounded-xl border border-[#0284C7]/20 dark:border-sky-800/40 shadow-2xs flex items-center justify-between gap-2"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className="w-5 h-5 rounded-md bg-[#0284C7] text-white text-[10px] font-black flex items-center justify-center shrink-0">
                                        #{idx + 1}
                                      </span>
                                      <span className="font-bold text-xs text-[#0F172A] dark:text-[#F1F5F9] truncate">
                                        {slot.ogrenciAd}
                                      </span>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => handleDeleteLaundry(slot.id)}
                                      className="w-6 h-6 flex items-center justify-center text-[#64748B] dark:text-[#94A3B8] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded-lg transition-colors cursor-pointer text-xs font-bold shrink-0"
                                      title="Sirayi Sil"
                                    >
                                      <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                                      </svg>
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* 3. BOŞTA BLOĞU */}
                          <div className="p-3.5 sm:p-4 rounded-2xl border border-[#E2E8F0] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0F172A]/50 space-y-3">
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-[#64748B] dark:bg-[#94A3B8]" />
                                <span className="text-xs sm:text-sm font-black text-[#0F172A] dark:text-[#F1F5F9] uppercase tracking-wider">
                                  Boşta
                                </span>
                              </div>
                              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-white dark:bg-[#1E293B] text-[#64748B] dark:text-[#94A3B8] border border-[#E2E8F0] dark:border-[#334155]">
                                {freeMachinesList.length} Makine Müsait
                              </span>
                            </div>

                            {freeMachinesList.length === 0 ? (
                              <p className="text-xs text-[#64748B] dark:text-[#94A3B8] py-1 italic">
                                Şu anda tüm makineler kullanımda.
                              </p>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                {freeMachinesList.map((m) => {
                                  const nextQueueSlot = liveLaundrySlots.find(
                                    (s) =>
                                      (resolveMachineName(s.makineNo, laundryMachines) === cleanMachineName(m.name || m.id) ||
                                        s.makineNo === m.id) &&
                                      s.durum === "Sırada"
                                  );

                                  return (
                                    <div
                                      key={m.id}
                                      className="p-3 bg-white dark:bg-[#1E293B] rounded-xl border border-[#E2E8F0] dark:border-[#334155] shadow-2xs flex items-center justify-between gap-2"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                                        <div className="min-w-0">
                                          <p className="font-bold text-xs text-[#0F172A] dark:text-[#F1F5F9] truncate">
                                            {m.name}
                                          </p>
                                          <p className="text-[10px] text-[#64748B] dark:text-[#94A3B8] truncate">
                                            {m.tur === "kurutma" || m.id.includes("Kurutma") ? "Kurutma" : "Yıkama"} • {m.tip}
                                          </p>
                                          {nextQueueSlot && (
                                            <p className="text-[9px] font-semibold text-[#0284C7] dark:text-sky-400 truncate">
                                              Sıradaki: {nextQueueSlot.ogrenciAd}
                                            </p>
                                          )}
                                        </div>
                                      </div>

                                      <button
                                        type="button"
                                        onClick={() => {
                                          setNewLaundry((p) => ({
                                            ...p,
                                            tarih: selectedLaundryDate,
                                            makineNo: cleanMachineName(m.name || m.id),
                                          }));
                                          setIsAddLaundryModalOpen(true);
                                        }}
                                        className="px-2.5 py-1.5 bg-[#F1F5F9] dark:bg-[#0F172A] hover:bg-[#0284C7] hover:text-white dark:hover:bg-[#0284C7] dark:hover:text-white text-[#0284C7] dark:text-sky-300 font-bold text-xs rounded-lg border border-[#E2E8F0] dark:border-[#334155] transition-colors cursor-pointer shrink-0"
                                      >
                                        + Sıra Ver
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* ======================================================== */}
                      {/* GÖRÜNÜM 1: AYLIK TAKVİM (iOS Month View - Doğru Proje Teması) */}
                      {/* ======================================================== */}
                      {laundryCalendarView === "month" && (
                        <div className="bg-white rounded-3xl border border-[#E2E8F0] shadow-xs overflow-hidden animate-ios-month p-4 sm:p-6 transition-all duration-300">
                          {/* iOS Takvim Üst Navigasyon Çubuğu */}
                          <div className="flex items-center justify-between pb-4 border-b border-[#E2E8F0]">
                            <div className="flex items-center gap-3">
                              <h2 className="text-xl sm:text-2xl font-black text-[#0F172A] tracking-tight">
                                {currentMonthLabel}
                              </h2>
                              <div className="flex items-center gap-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl p-0.5 shadow-xs">
                                <button
                                  type="button"
                                  onClick={goToPrevMonth}
                                  className="w-7 h-7 flex items-center justify-center text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg transition-colors cursor-pointer text-xs font-bold active:scale-90"
                                  title="Önceki Ay"
                                >
                                  &lt;
                                </button>
                                <button
                                  type="button"
                                  onClick={goToNextMonth}
                                  className="w-7 h-7 flex items-center justify-center text-[#64748B] hover:text-[#0F172A] hover:bg-[#F1F5F9] rounded-lg transition-colors cursor-pointer text-xs font-bold active:scale-90"
                                  title="Sonraki Ay"
                                >
                                  &gt;
                                </button>
                              </div>
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={goToToday}
                                className="px-3 py-1.5 text-xs font-bold text-[#64748B] bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded-xl transition-colors cursor-pointer active:scale-95"
                              >
                                Bugün
                              </button>

                              <select
                                value={laundryMachineFilter}
                                onChange={(e) => setLaundryMachineFilter(e.target.value)}
                                className="bg-[#F8FAFC] border border-[#E2E8F0] rounded-xl px-2.5 py-1.5 text-xs text-[#0F172A] focus:outline-none font-bold cursor-pointer transition-colors"
                              >
                                <option value="all">Tüm Makineler</option>
                                <option value="yikama">Sadece Çamaşır</option>
                                <option value="kurutma">Sadece Kurutma</option>
                              </select>
                            </div>
                          </div>

                          {/* iOS Hafta Günleri Başlıkları (PZT SAL ÇAR PER CUM CMT PAZ) */}
                          <div className="grid grid-cols-7 text-center pt-3 pb-2 border-b border-[#E2E8F0]/60">
                            {["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"].map((dName, idx) => (
                              <div
                                key={dName}
                                className={`text-[11px] sm:text-xs font-bold uppercase tracking-wider ${idx >= 5 ? "text-[#64748B]" : "text-[#64748B]"
                                  }`}
                              >
                                {dName}
                              </div>
                            ))}
                          </div>

                          {/* iOS Minimalist Gün Izgarası (Akıcı Geçişli Dokunma Hedefleri) */}
                          <div className="grid grid-cols-7 gap-y-2 pt-3">
                            {calendarCells.map((cell) => {
                              const slotsForDay = liveLaundrySlots.filter(
                                (s) => normalizeDateStr(s.tarih) === cell.dateStr && s.durum !== "İptal"
                              );
                              const isToday = cell.dateStr === todayDateStr;
                              const isSelected = selectedLaundryDate === cell.dateStr;
                              const activeWashingOnDay = slotsForDay.filter((s) => s.durum === "Yıkanıyor").length;
                              const inQueueOnDay = slotsForDay.filter((s) => s.durum === "Sırada").length;

                              return (
                                <button
                                  key={cell.dateStr}
                                  type="button"
                                  onClick={() => {
                                    setSelectedLaundryDate(cell.dateStr);
                                    if (!cell.isCurrentMonth) {
                                      setLaundryViewYear(cell.year);
                                      setLaundryViewMonth(cell.month);
                                    }
                                    setLaundryCalendarView("day");
                                  }}
                                  className="group flex flex-col items-center justify-center py-2 sm:py-2.5 rounded-2xl cursor-pointer transition-transform duration-150 active:scale-90"
                                >
                                  {/* Gün Yuvarlak Rozeti */}
                                  <div
                                    className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-xs sm:text-sm transition-all duration-200 select-none ${isSelected
                                        ? "bg-[#0284C7] text-white font-black shadow-md ring-4 ring-[#0284C7]/40"
                                        : isToday
                                          ? "bg-sky-100 text-[#0284C7] font-black border-2 border-[#0284C7] shadow-xs"
                                          : cell.isCurrentMonth
                                            ? "text-[#0F172A] font-bold group-hover:bg-[#F1F5F9]"
                                            : "text-[#94A3B8] font-normal"
                                      }`}
                                  >
                                    {cell.dayNum}
                                  </div>

                                  {/* iOS Tarzı Etkinlik Noktaları (Tema Uyumlu) */}
                                  <div className="h-2 flex items-center justify-center gap-1 mt-1">
                                    {slotsForDay.length > 0 ? (
                                      <>
                                        {activeWashingOnDay > 0 && (
                                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                                        )}
                                        {inQueueOnDay > 0 && (
                                          <span className="w-1.5 h-1.5 rounded-full bg-[#0284C7]" />
                                        )}
                                        {activeWashingOnDay === 0 && inQueueOnDay === 0 && (
                                          <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? "bg-[#0284C7]" : "bg-[#64748B]"}`} />
                                        )}
                                      </>
                                    ) : (
                                      <span className="w-1.5 h-1.5 opacity-0" />
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* ======================================================== */}
                      {/* GÖRÜNÜM 2: GÜNLÜK ÇİZELGE (iOS Day View - Doğru Proje Teması) */}
                      {/* (Tarihe tıklandığında hafta şeridi üste kayar, saatler altından çıkar) */}
                      {/* ======================================================== */}
                      {laundryCalendarView === "day" && (
                        <div className="bg-white rounded-3xl border border-[#E2E8F0] shadow-xs overflow-hidden transition-all duration-300">
                          {/* iOS Üst Başlık: < [Ay] Geri Butonu + Bugün & Filtre */}
                          <div className="flex items-center justify-between p-3.5 sm:p-4 border-b border-[#E2E8F0] bg-[#F8FAFC]">
                            <button
                              type="button"
                              onClick={() => setLaundryCalendarView("month")}
                              className="flex items-center gap-1.5 text-[#64748B] hover:text-[#0F172A] font-black text-sm sm:text-base cursor-pointer px-2.5 py-1 -ml-1 rounded-xl hover:bg-[#F1F5F9] transition-all duration-150 active:scale-95"
                            >
                              <span className="text-lg leading-none font-black text-[#0284C7]">&lt;</span>
                              <span>{turkishMonthNames[laundryViewMonth]} {laundryViewYear}</span>
                            </button>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={goToToday}
                                className="px-3 py-1.5 text-xs font-bold text-[#64748B] bg-white hover:bg-[#F1F5F9] border border-[#E2E8F0] rounded-xl transition-colors cursor-pointer active:scale-95"
                              >
                                Bugün
                              </button>

                              <select
                                value={laundryMachineFilter}
                                onChange={(e) => setLaundryMachineFilter(e.target.value)}
                                className="bg-white border border-[#E2E8F0] rounded-xl px-2.5 py-1.5 text-xs text-[#0F172A] focus:outline-none font-bold cursor-pointer"
                              >
                                <option value="all">Tüm Makineler</option>
                                <option value="yikama">Sadece Çamaşır</option>
                                <option value="kurutma">Sadece Kurutma</option>
                              </select>
                            </div>
                          </div>

                          {/* iOS Hafta Şeridi: Üste Kayan Hafta (animate-ios-week) */}
                          <div className="bg-[#F8FAFC] border-b border-[#E2E8F0] px-2 sm:px-4 py-2.5 animate-ios-week">
                            <div className="grid grid-cols-7 gap-1 text-center">
                              {weekStripDays.map((wd) => (
                                <button
                                  key={wd.dateStr}
                                  type="button"
                                  onClick={() => setSelectedLaundryDate(wd.dateStr)}
                                  className="group flex flex-col items-center justify-center py-1 sm:py-1.5 rounded-xl cursor-pointer transition-transform duration-150 active:scale-90"
                                >
                                  <span
                                    className={`text-[10px] sm:text-[11px] font-bold uppercase tracking-wider ${wd.isSelected ? "text-[#0284C7] font-black" : "text-[#64748B]"
                                      }`}
                                  >
                                    {wd.dayName}
                                  </span>
                                  <span
                                    className={`mt-1 w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-xs sm:text-sm transition-all duration-200 select-none ${wd.isSelected
                                        ? "bg-[#0284C7] text-white font-black shadow-md ring-2 ring-[#0284C7]"
                                        : wd.isToday
                                          ? "text-[#0284C7] font-black border-2 border-[#0284C7] bg-sky-100"
                                          : "text-[#0F172A] font-bold hover:bg-[#F1F5F9]"
                                      }`}
                                  >
                                    {wd.dayNum}
                                  </span>
                                  <div className="h-1.5 mt-1 flex items-center justify-center gap-0.5">
                                    {wd.slotsCount > 0 && (
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full transition-colors duration-200 ${wd.isSelected ? "bg-[#0284C7]" : wd.activeCount > 0 ? "bg-emerald-600" : "bg-[#0284C7]"
                                          }`}
                                      />
                                    )}
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Hafta Şeridinin Altından Çıkan Saatlik Çizelge (animate-ios-hours + animate-ios-day-switch) */}
                          <div className="p-4 sm:p-6 animate-ios-hours space-y-4">
                            <div key={selectedLaundryDate} className="animate-ios-day-switch space-y-4">
                              {/* Tarih Başlığı (Proje Teması) */}
                              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 pb-3 border-b border-[#E2E8F0]">
                                <div>
                                  <h3 className="text-lg sm:text-xl font-black text-[#0F172A] tracking-tight flex items-center gap-2">
                                    <span>{formatLaundryTurkishDate(selectedLaundryDate)}</span>
                                    {selectedLaundryDate === todayDateStr && (
                                      <span className="text-[11px] font-bold text-[#0284C7] bg-sky-100 px-2.5 py-0.5 rounded-full border border-sky-300">
                                        Bugün
                                      </span>
                                    )}
                                  </h3>
                                  <p className="text-xs text-[#64748B] mt-0.5">
                                    Bu tarihte toplam {daySlots.length} çamaşır ve kurutma sırası kayıtlı.
                                  </p>
                                </div>

                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                                    {activeWashingCount} Yıkanıyor
                                  </span>
                                  <span className="text-xs font-bold text-[#64748B] bg-[#F1F5F9] px-2.5 py-1 rounded-lg border border-[#E2E8F0]">
                                    {inQueueCount} Sırada
                                  </span>
                                </div>
                              </div>

                              {/* iOS Dikey Saatler Çizelgesi (Proje Teması) */}
                              <div className="space-y-0 relative">
                                {timelineHours.map((hourStr) => {
                                  const slotsInThisHour = getSlotsForHour(hourStr);
                                  const isCurrentHour =
                                    selectedLaundryDate === todayDateStr &&
                                    parseInt(hourStr.slice(0, 2), 10) === currentHourNum;

                                  return (
                                    <div
                                      key={hourStr}
                                      className="relative flex items-start gap-2 sm:gap-4 group min-h-[64px]"
                                    >
                                      {/* Sol Saat Etiketi */}
                                      <div className="w-12 sm:w-14 text-right pt-0.5 shrink-0">
                                        <span className="font-mono text-xs font-bold text-[#64748B]">
                                          {hourStr}
                                        </span>
                                      </div>

                                      {/* Sağ Çizelge Çizgisi ve İçerik */}
                                      <div className="flex-1 relative pt-2 pb-2 border-t border-[#E2E8F0]">
                                        {/* Canlı Şu An Zaman Çizgisi (Amber / Karamel) */}
                                        {isCurrentHour && (
                                          <div className="absolute left-0 right-0 z-20 flex items-center pointer-events-none -top-1.5">
                                            <div className="w-2.5 h-2.5 rounded-full bg-[#0284C7] -ml-1.5 ring-2 ring-[#0284C7] shadow-xs" />
                                            <div className="h-[2px] bg-[#0284C7] flex-1 shadow-xs" />
                                          </div>
                                        )}

                                        {/* Saatteki Randevu Kartları (Tema Kartları) */}
                                        {slotsInThisHour.length > 0 ? (
                                          <div className="space-y-2">
                                            {slotsInThisHour.map((booking) => (
                                              <div
                                                key={booking.id}
                                                className={`p-3 rounded-2xl border-l-4 shadow-xs transition-all ${booking.durum === "Yıkanıyor"
                                                    ? "bg-emerald-50/90 border-emerald-600 text-[#0F172A] border-t border-r border-b border-emerald-200"
                                                    : booking.durum === "Sırada"
                                                      ? "bg-[#F8FAFC] border-[#0284C7] text-[#0F172A] border-t border-r border-b border-[#E2E8F0]"
                                                      : "bg-[#F1F5F9] border-[#64748B] text-[#0F172A] border-t border-r border-b border-[#E2E8F0]"
                                                  }`}
                                              >
                                                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 pb-1">
                                                  <div className="flex items-center gap-2 flex-wrap">
                                                    <span className="font-black text-sm text-[#0F172A]">
                                                      {booking.ogrenciAd}
                                                    </span>
                                                    <span className="text-[10px] px-2 py-0.5 rounded-lg bg-white font-bold border border-[#E2E8F0] text-[#64748B]">
                                                      Oda {booking.odaNo}
                                                    </span>
                                                    <span className="text-[10px] px-2 py-0.5 rounded-lg bg-white font-bold border border-[#E2E8F0] text-[#64748B]">
                                                      {resolveMachineName(booking.makineNo, laundryMachines)}
                                                    </span>
                                                  </div>

                                                  <div className="flex items-center gap-1.5 self-end sm:self-auto">
                                                    <span
                                                      className={`text-[10px] font-black px-2.5 py-0.5 rounded-lg border ${booking.durum === "Yıkanıyor"
                                                          ? "bg-emerald-600 text-white border-emerald-700"
                                                          : booking.durum === "Sırada"
                                                            ? "bg-[#0284C7] text-[#0F172A] border-[#0284C7]"
                                                            : "bg-[#E2E8F0] text-[#64748B] border-[#CBD5E1]"
                                                        }`}
                                                    >
                                                      {booking.durum}
                                                    </span>
                                                  </div>
                                                </div>

                                                <div className="pt-1.5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                                                  <div className="text-xs text-[#64748B]">
                                                    <span className="font-bold text-[#64748B]">Saat Aralığı:</span> {booking.saatAraligi}
                                                  </div>

                                                  <div className="flex items-center gap-1.5">
                                                    {booking.durum === "Sırada" && (
                                                      <button
                                                        type="button"
                                                        onClick={() => handleUpdateLaundryStatus(booking.id, "Yıkanıyor")}
                                                        className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer transition-all active:scale-95 shadow-xs"
                                                      >
                                                        Başlat
                                                      </button>
                                                    )}

                                                    {booking.durum === "Yıkanıyor" && (
                                                      <button
                                                        type="button"
                                                        onClick={() => handleUpdateLaundryStatus(booking.id, "Tamamlandı")}
                                                        className="px-2.5 py-1 rounded-xl bg-[#0369A1] hover:bg-[#0284C7] text-white font-bold text-[11px] cursor-pointer transition-all active:scale-95 shadow-xs"
                                                      >
                                                        Bitir
                                                      </button>
                                                    )}

                                                    <button
                                                      type="button"
                                                      onClick={() => handleDeleteLaundry(booking.id)}
                                                      className="px-2 py-1 rounded-xl hover:bg-[#F1F5F9] text-[#64748B] font-bold text-[11px] cursor-pointer transition-all"
                                                      title="Sırayı Sil / İptal Et"
                                                    >
                                                      Sil
                                                    </button>
                                                  </div>
                                                </div>
                                              </div>
                                            ))}
                                          </div>
                                        ) : (
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const matchedTimeSlot =
                                                timeSlots.find((ts) => ts.startsWith(hourStr.slice(0, 2))) ||
                                                `${hourStr} - ${parseInt(hourStr.slice(0, 2), 10) + 1}:30`;
                                              openQuickAddLaundry(
                                                cleanMachineName(laundryMachines[0]?.name || laundryMachines[0]?.id || "Makine 1"),
                                                matchedTimeSlot,
                                                selectedLaundryDate
                                              );
                                            }}
                                            className="w-full py-2 px-3 rounded-xl border border-dashed border-[#E2E8F0] hover:border-[#0284C7] hover:bg-[#F8FAFC] flex items-center justify-between text-[#64748B] hover:text-[#0F172A] transition-all cursor-pointer group text-xs"
                                          >
                                            <span className="text-[11px] text-[#64748B] group-hover:text-[#0F172A] font-medium">Müsait saat dilimi</span>
                                            <span className="text-[11px] font-bold text-[#0284C7] opacity-0 group-hover:opacity-100 transition-opacity">
                                              + Sıra Ver
                                            </span>
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* ======================================================== */}
                      {/* TÜM ATILAN ÇAMAŞIRLAR LİSTESİ (TAKVİMİN ALTINDA)         */}
                      {/* ======================================================== */}
                      <div className="bg-white dark:bg-[#1E293B] rounded-2xl sm:rounded-3xl border border-[#E2E8F0] dark:border-[#334155] p-4 sm:p-6 shadow-xs space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0] dark:border-[#334155]">
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <h4 className="text-sm sm:text-base font-black text-[#0F172A] dark:text-[#F1F5F9] tracking-tight">
                              Tüm Atılan Çamaşırlar
                            </h4>
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F1F5F9] dark:bg-[#0F172A] text-[#0284C7] dark:text-sky-300 border border-[#E2E8F0] dark:border-[#334155]">
                              {filteredLaundryHistoryList.length} Kayıt
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            {(
                              [
                                { key: "all", label: "Tümü" },
                                { key: "Yıkanıyor", label: "Yıkanıyor" },
                                { key: "Sırada", label: "Sırada" },
                                { key: "Tamamlandı", label: "Tamamlandı" },
                                { key: "İptal", label: "İptal" },
                              ] as const
                            ).map((item) => {
                              const active = laundryListStatusFilter === item.key;
                              return (
                                <button
                                  key={item.key}
                                  type="button"
                                  onClick={() => setLaundryListStatusFilter(item.key)}
                                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer min-h-[44px] sm:min-h-[36px] ${
                                    active
                                      ? "bg-[#0284C7] text-white border-[#0369A1]"
                                      : "bg-[#F8FAFC] dark:bg-[#0F172A] text-[#64748B] dark:text-[#94A3B8] border-[#E2E8F0] dark:border-[#334155] hover:text-[#0F172A] dark:hover:text-[#F1F5F9]"
                                  }`}
                                >
                                  {item.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {filteredLaundryHistoryList.length === 0 ? (
                          <div className="p-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8] bg-[#F8FAFC] dark:bg-[#0F172A] rounded-2xl border border-dashed border-[#E2E8F0] dark:border-[#334155]">
                            Seçilen filtreye uygun çamaşır kaydı bulunmuyor.
                          </div>
                        ) : (
                          <div className="space-y-2.5">
                            {filteredLaundryHistoryList.map((slot) => (
                              <div
                                key={slot.id}
                                className="p-3.5 sm:p-4 rounded-2xl bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors hover:border-[#0284C7]/50"
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-black text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9]">
                                      {slot.ogrenciAd}
                                    </span>
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] text-[#64748B] dark:text-[#94A3B8]">
                                      Oda {slot.odaNo}
                                    </span>
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-lg bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] text-[#0284C7] dark:text-sky-300">
                                      {resolveMachineName(slot.makineNo, laundryMachines)}
                                    </span>
                                    <span
                                      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                                        slot.durum === "Yıkanıyor"
                                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
                                          : slot.durum === "Sırada"
                                            ? "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-800"
                                            : slot.durum === "İptal"
                                              ? "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800"
                                              : "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700"
                                      }`}
                                    >
                                      {slot.durum}
                                    </span>
                                  </div>

                                  <div className="text-[11px] sm:text-xs text-[#64748B] dark:text-[#94A3B8] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <span>
                                      Tarih: <strong className="text-[#0F172A] dark:text-[#F1F5F9]">{formatLaundryTurkishDate(normalizeDateStr(slot.tarih)) || slot.tarih}</strong>
                                    </span>
                                    <span>•</span>
                                    <span>
                                      Saat: <strong className="font-mono text-[#0F172A] dark:text-[#F1F5F9]">{slot.saatAraligi}</strong>
                                    </span>
                                    {slot.not && (
                                      <>
                                        <span>•</span>
                                        <span className="truncate max-w-full">{slot.not}</span>
                                      </>
                                    )}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 shrink-0">
                                  {slot.durum === "Sırada" && (
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateLaundryStatus(slot.id, "Yıkanıyor")}
                                      className="inline-flex items-center justify-center px-3.5 py-2 min-h-[44px] sm:min-h-[36px] rounded-xl bg-emerald-600 hover:bg-emerald-700 border border-emerald-700 text-white font-bold text-xs leading-none cursor-pointer transition-all active:scale-95 shadow-xs"
                                    >
                                      Başlat
                                    </button>
                                  )}
                                  {slot.durum === "Yıkanıyor" && (
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateLaundryStatus(slot.id, "Tamamlandı")}
                                      className="inline-flex items-center justify-center px-3.5 py-2 min-h-[44px] sm:min-h-[36px] rounded-xl bg-[#0284C7] hover:bg-[#0369A1] border border-[#0369A1] text-white font-bold text-xs leading-none cursor-pointer transition-all active:scale-95 shadow-xs"
                                    >
                                      Bitir
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteLaundry(slot.id)}
                                    className="inline-flex items-center justify-center px-3.5 py-2 min-h-[44px] sm:min-h-[36px] rounded-xl bg-white hover:bg-rose-50 dark:bg-rose-950/30 dark:hover:bg-rose-900/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800/60 hover:border-rose-300 font-bold text-xs leading-none cursor-pointer transition-all active:scale-95 shadow-2xs"
                                    title="Kaydı Sil / İptal Et"
                                  >
                                    Sil
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {managerTab === "arizalar" && (
                  <div className="bg-white border border-[#E2E8F0] p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-4">
                    <h3 className="text-base sm:text-lg font-bold text-[#0F172A]">Arıza ve Bakım</h3>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                      {maintenanceTickets.length === 0 ? (
                        <div className="col-span-full p-8 text-center bg-[#F8FAFC] rounded-2xl border border-dashed border-[#E2E8F0] text-stone-500 text-xs sm:text-sm">
                          Kayıtlı aktif arıza bildirimi bulunmamaktadır.
                        </div>
                      ) : (
                        maintenanceTickets.map((m) => (
                          <div
                            key={m.id}
                            className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl space-y-2.5 hover:border-[#0284C7] transition-all"
                          >
                            <div className="flex justify-between items-center">
                              <span className="px-2.5 py-0.5 rounded-lg bg-[#F1F5F9] text-[#0284C7] font-bold text-xs border border-[#E2E8F0]">
                                Oda {m.odaNo}
                              </span>
                            </div>

                            <h4 className="text-sm font-bold text-[#0F172A]">{m.baslik}</h4>
                            <div className="text-xs text-[#64748B]">
                              {m.kategori} • Bildiren: {m.bildiren}
                            </div>

                            <div className="pt-2.5 border-t border-[#E2E8F0] flex justify-between items-center">
                              <span
                                className={`text-xs font-bold ${m.durum === "Çözüldü"
                                    ? "text-[#0284C7]"
                                    : m.durum === "İnceleniyor"
                                      ? "text-[#0284C7]"
                                      : "text-rose-600"
                                  }`}
                              >
                                {m.durum}
                              </span>

                              <button
                                onClick={() => handleToggleMaintenanceStatus(m.id)}
                                className="px-3 py-1.5 bg-white hover:bg-[#F1F5F9] text-[#0F172A] hover:text-[#0284C7] border border-[#E2E8F0] text-xs font-semibold rounded-lg cursor-pointer transition-colors shadow-xs"
                              >
                                Durumu İlerlet →
                              </button>
                            </div>

                            {/* Öğrenci Onarım Memnuniyet Durumu */}
                            {m.durum === "Çözüldü" && (
                              <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#334155] flex items-center justify-between text-xs">
                                <span className="text-[#64748B] dark:text-[#94A3B8] font-medium">Öğrenci Memnuniyeti:</span>
                                {m.memnuniyet === "evet" ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                    <svg className="w-3 h-3 text-emerald-600 dark:text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                      <polyline points="20 6 9 17 4 12" />
                                    </svg>
                                    Memnun Kaldı
                                  </span>
                                ) : m.memnuniyet === "hayir" ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                                    <svg className="w-3 h-3 text-rose-600 dark:text-rose-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                                      <line x1="18" y1="6" x2="6" y2="18" />
                                      <line x1="6" y1="6" x2="18" y2="18" />
                                    </svg>
                                    Sorun Devam Ediyor
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-400 border border-stone-200 dark:border-stone-700">
                                    Değerlendirme Bekleniyor
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        )))}
                    </div>
                  </div>
                )}

                {/* ======================================================== */}
                {/* MODÜL 7: DUYURULAR PANOSU */}
                {/* ======================================================== */}
                {managerTab === "duyurular" && (
                  <div className="bg-white border border-[#E2E8F0] p-4 sm:p-6 rounded-2xl sm:rounded-3xl space-y-4">
                    <div className="flex justify-between items-center">
                      <h3 className="text-base sm:text-lg font-bold text-[#0F172A]">Duyurular</h3>
                      <button
                        type="button"
                        onClick={openNewAnnouncementModal}
                        className="min-h-[44px] sm:min-h-[36px] px-4 py-2 bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold text-xs rounded-xl cursor-pointer transition-colors border border-[#0369A1]"
                      >
                        + Yeni Duyuru
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {announcements.map((a) => (
                        <div key={a.id} className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl space-y-2 hover:border-[#0284C7] transition-all">
                          <div className="flex justify-between items-center gap-2">
                            <span className="text-[11px] font-medium text-[#64748B]">{a.tarih}</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditAnnouncementModal(a)}
                                className="px-2.5 py-1 min-h-[44px] sm:min-h-[30px] text-[#0284C7] hover:bg-sky-50 rounded-lg text-xs cursor-pointer font-bold transition-colors"
                              >
                                Düzenle
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteAnnouncement(a.id)}
                                className="px-2 py-1 min-h-[44px] sm:min-h-[30px] text-[#64748B] hover:text-rose-600 hover:bg-rose-50 rounded-lg text-xs cursor-pointer font-bold transition-colors"
                              >
                                Sil
                              </button>
                            </div>
                          </div>
                          <h4 className="text-sm font-bold text-[#0F172A]">{a.baslik}</h4>
                          <p className="text-xs text-[#64748B]">{a.icerik}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* ======================================================== */}
                {/* MODÜL 8: YURT AYARLARI (YEMEKHANE & ÇAMAŞIRHANE AYARLARI DAHİL) */}
                {/* ======================================================== */}
                {managerTab === "ayarlar" && (
                  <div className="w-full space-y-4 sm:space-y-5">
                    {/* 1. YÖNETİCİ GİRİŞİ & ŞİFRE AYARLARI (AŞAĞIYA AÇILIR BUTON KART) */}
                    <div className="bg-white border border-[#E2E8F0] rounded-2xl sm:rounded-3xl overflow-hidden shadow-xs transition-all">
                      <button
                        type="button"
                        onClick={() => toggleSettingsSection("guvenlik")}
                        className="w-full p-4 sm:p-6 flex items-center justify-between gap-3 text-left transition-colors hover:bg-[#F8FAFC]/60 cursor-pointer"
                      >
                        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                          <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${openSettingsSections.guvenlik ? "bg-[#0284C7] text-white" : "bg-[#F1F5F9] text-[#0284C7]"
                            }`}>
                            <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                            </svg>
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm sm:text-base font-black text-[#0F172A] truncate">
                              Yönetici Girişi & Şifre Ayarları
                            </h3>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center bg-[#F8FAFC] border border-[#E2E8F0] transition-transform duration-300 ${openSettingsSections.guvenlik ? "rotate-180 bg-[#F1F5F9]" : ""
                            }`}>
                            <svg className="w-4 h-4 text-[#0F172A]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                            </svg>
                          </div>
                        </div>
                      </button>

                    {openSettingsSections.guvenlik && (
                      <div className="border-t border-[#E2E8F0] p-5 sm:p-8 animate-accordion-down space-y-5 bg-white">
                        <form onSubmit={handleSaveAdminSecuritySettings} className="space-y-4 text-xs">
                          {/* Giriş Bilgileri Kartı */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="text-[#64748B] font-semibold block mb-1">
                                Kullanıcı Adı
                              </label>
                              <input
                                type="text"
                                required
                                value={yurtSettings.adminKullaniciAdi ?? ""}
                                onChange={(e) => setYurtSettings({ ...yurtSettings, adminKullaniciAdi: e.target.value })}
                                className="w-full bg-[#F8FAFC] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 py-2 text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20 font-medium transition-colors"
                                placeholder="Örn: mudur veya aybuke"
                              />
                            </div>

                            <div>
                              <label className="text-[#64748B] font-semibold block mb-1">
                                E-posta
                              </label>
                              <input
                                type="email"
                                required
                                value={yurtSettings.adminEposta ?? ""}
                                onChange={(e) => setYurtSettings({ ...yurtSettings, adminEposta: e.target.value })}
                                className="w-full bg-[#F8FAFC] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 py-2 text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20 font-medium transition-colors"
                                placeholder="Örn: aybuke@gmail.com"
                              />
                            </div>
                          </div>

                          {/* Güvenli Şifre Değiştirme Kartı */}
                          <div className="p-4 bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] rounded-2xl space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-[#0F172A] dark:text-[#F1F5F9] block">
                                Şifre Değiştir
                              </span>
                              <button
                                type="button"
                                onClick={() => setShowAdminPassword(!showAdminPassword)}
                                className="text-[11px] font-semibold text-[#0284C7] hover:text-[#0369A1] dark:text-[#38BDF8] flex items-center gap-1 cursor-pointer"
                              >
                                {showAdminPassword ? "Şifreleri Gizle" : "Şifreleri Göster"}
                              </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                              <div>
                                <label className="text-[#64748B] dark:text-[#94A3B8] font-medium block mb-1">Mevcut Şifre</label>
                                <input
                                  type={showAdminPassword ? "text" : "password"}
                                  value={adminPasswordForm.mevcutSifre}
                                  onChange={(e) => setAdminPasswordForm({ ...adminPasswordForm, mevcutSifre: e.target.value })}
                                  placeholder="Mevcut şifreniz..."
                                  className="w-full bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 py-2 text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20 font-medium transition-colors"
                                />
                              </div>
                              <div>
                                <label className="text-[#64748B] dark:text-[#94A3B8] font-medium block mb-1">Yeni Şifre</label>
                                <input
                                  type={showAdminPassword ? "text" : "password"}
                                  value={adminPasswordForm.yeniSifre}
                                  onChange={(e) => setAdminPasswordForm({ ...adminPasswordForm, yeniSifre: e.target.value })}
                                  placeholder="Yeni şifre belirleyin..."
                                  className="w-full bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 py-2 text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20 font-medium transition-colors"
                                />
                              </div>
                              <div>
                                <label className="text-[#64748B] dark:text-[#94A3B8] font-medium block mb-1">Yeni Şifre (Tekrar)</label>
                                <input
                                  type={showAdminPassword ? "text" : "password"}
                                  value={adminPasswordForm.yeniSifreTekrar}
                                  onChange={(e) => setAdminPasswordForm({ ...adminPasswordForm, yeniSifreTekrar: e.target.value })}
                                  placeholder="Yeni şifreyi doğrulayın..."
                                  className="w-full bg-white dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] rounded-xl px-3 py-2 text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:border-[#0284C7] focus:ring-2 focus:ring-[#0284C7]/20 font-medium transition-colors"
                                />
                              </div>
                            </div>
                            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                              Şifrenizi değiştirmek istemiyorsanız şifre alanlarını boş bırakabilirsiniz.
                            </p>
                          </div>

                            {adminAuthStatus && (
                              <div
                                className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 ${
                                  adminAuthStatus.type === "success"
                                    ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                                    : "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800"
                                }`}
                              >
                                {adminAuthStatus.type === "success" ? (
                                  <svg className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                  </svg>
                                ) : (
                                  <svg className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                                  </svg>
                                )}
                                <span>{adminAuthStatus.message}</span>
                              </div>
                            )}

                            <button
                              type="submit"
                              className={`w-full py-3 font-bold rounded-xl cursor-pointer shadow-xs transition-all text-xs border min-h-[44px] flex items-center justify-center gap-2 ${
                                adminAuthSaved
                                  ? "bg-emerald-600 text-white border-emerald-700"
                                  : "bg-[#0284C7] hover:bg-[#0369A1] text-white border-[#0369A1] active:scale-[0.99]"
                              }`}
                            >
                              {adminAuthSaved ? (
                                <>
                                  <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                  </svg>
                                  <span>Ayarlar Başarıyla Kaydedildi!</span>
                                </>
                              ) : (
                                <span>Yönetici Giriş ve Şifre Ayarlarını Kaydet</span>
                              )}
                            </button>
                          </form>
                        </div>
                      )}
                    </div>



                    {/* 3. ÖĞRENCİLER (AŞAĞIYA AÇILIR BUTON KART) */}
                    <div className="bg-white border border-[#E2E8F0] rounded-2xl sm:rounded-3xl overflow-hidden shadow-xs transition-all">
                      <button
                        type="button"
                        onClick={() => toggleSettingsSection("ogrenciler")}
                        className="w-full p-4 sm:p-6 flex items-center justify-between gap-3 text-left transition-colors hover:bg-[#F8FAFC]/60 cursor-pointer"
                      >
                        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                          <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${openSettingsSections.ogrenciler ? "bg-[#0284C7] text-white" : "bg-[#F1F5F9] text-[#0284C7]"
                            }`}>
                            <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
                            </svg>
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm sm:text-base font-black text-[#0F172A] truncate">
                              Öğrenciler
                            </h3>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center bg-[#F8FAFC] border border-[#E2E8F0] transition-transform duration-300 ${openSettingsSections.ogrenciler ? "rotate-180 bg-[#F1F5F9]" : ""
                            }`}>
                            <svg className="w-4 h-4 text-[#0F172A]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                            </svg>
                          </div>
                        </div>
                      </button>

                      {openSettingsSections.ogrenciler && (
                        <div className="border-t border-[#E2E8F0] p-4 sm:p-6 animate-accordion-down space-y-4 bg-white">
                          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
                            <div className="flex items-center gap-2">
                              <h4 className="text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">Kayıtlı Öğrenci Listesi</h4>
                              <span className="text-[11px] font-semibold text-[#0284C7] dark:text-[#38BDF8] bg-[#F1F5F9] dark:bg-[#1E293B] px-2 py-0.5 rounded-md border border-[#E2E8F0] dark:border-[#334155]">
                                {filteredStudents.length} / {yurtSettings.kapasite} Kapasite
                              </span>
                            </div>

                            <div className="flex flex-col xs:flex-row items-stretch xs:items-center gap-2 w-full sm:w-auto">
                              <input
                                type="text"
                                placeholder="Öğrenci veya Oda ara..."
                                value={studentSearch}
                                onChange={(e) => setStudentSearch(e.target.value)}
                                className="bg-[#F8FAFC] dark:bg-[#0F172A] border border-[#E2E8F0] dark:border-[#334155] text-xs text-[#0F172A] dark:text-[#F1F5F9] placeholder-[#94A3B8] rounded-xl px-3 py-2 w-full sm:w-44 focus:outline-none focus:border-[#0284C7]"
                              />

                              <div className="flex items-center gap-2 w-full xs:w-auto">
                                <button
                                  type="button"
                                  onClick={() => setIsCapacityModalOpen(true)}
                                  className="flex-1 xs:flex-none px-3.5 py-2 bg-white dark:bg-[#1E293B] hover:bg-[#F1F5F9] dark:hover:bg-[#334155] text-[#0284C7] dark:text-[#38BDF8] border border-[#0284C7]/40 dark:border-[#38BDF8]/40 font-bold text-xs rounded-xl cursor-pointer transition-all shrink-0 text-center flex items-center justify-center gap-1.5 min-h-[44px] shadow-2xs active:scale-95"
                                  title="Yurt kapasitesini manuel belirle"
                                >
                                  <svg className="w-4 h-4 text-[#0284C7] dark:text-[#38BDF8]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                                  </svg>
                                  <span>Kapasite Belirle ({yurtSettings.kapasite})</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => setIsAddStudentModalOpen(true)}
                                  className="flex-1 xs:flex-none px-4 py-2 bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold text-xs rounded-xl cursor-pointer transition-all shrink-0 text-center border border-[#0369A1] min-h-[44px] flex items-center justify-center gap-1 shadow-2xs active:scale-95"
                                >
                                  <span>+ Yeni Öğrenci</span>
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Mobil Kart Görünümü */}
                          <div className="sm:hidden space-y-4">
                            {filteredStudents.length === 0 ? (
                              <div className="p-6 text-center text-xs text-[#64748B] bg-[#F8FAFC] rounded-2xl border border-[#E2E8F0]">
                                Kayıtlı öğrenci bulunamadı.
                              </div>
                            ) : (
                              groupedStudentsByFloor.map((group) => (
                                <div key={group.floor} className="space-y-2.5">
                                  <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[#F1F5F9] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155]">
                                    <span className="text-xs font-black text-[#0F172A] dark:text-[#F1F5F9] tracking-tight">
                                      {group.label}
                                    </span>
                                    <span className="text-[11px] font-bold text-[#0284C7] dark:text-[#38BDF8]">
                                      {group.items.length} Öğrenci
                                    </span>
                                  </div>

                                  {group.items.map((std) => (
                                    <div
                                      key={std.id}
                                      className="bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 rounded-2xl space-y-2.5 shadow-xs"
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                          <h4 className="font-bold text-[#0F172A] text-sm truncate">{std.adSoyad}</h4>
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                          <span className="px-2.5 py-1 rounded-lg bg-[#0284C7] text-white font-bold text-xs border border-[#0369A1]">
                                            Oda {std.odaNo}
                                          </span>
                                          <span className="px-2 py-1 rounded-lg bg-white text-[#64748B] font-bold text-xs border border-[#E2E8F0]">
                                            Yatak {std.yatakNo}
                                          </span>
                                        </div>
                                      </div>

                                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
                                        <button
                                          type="button"
                                          onClick={() => setSelectedStudentForDetail(std)}
                                          className="flex-1 min-h-[44px] py-1.5 px-2 bg-white hover:bg-[#F1F5F9] text-[#0F172A] font-bold rounded-lg text-xs border border-[#E2E8F0] transition-colors cursor-pointer text-center"
                                        >
                                          Detay
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setEditingStudent(std)}
                                          className="flex-1 min-h-[44px] py-1.5 px-2 bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold rounded-lg text-xs transition-colors cursor-pointer text-center border border-[#0369A1]"
                                        >
                                          Düzenle
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteStudent(std.id, std.adSoyad)}
                                          className="min-h-[44px] py-1.5 px-3 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg text-xs transition-colors cursor-pointer border border-rose-200"
                                        >
                                          Sil
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ))
                            )}
                          </div>

                          {/* Masaüstü Tablo Görünümü */}
                          <div className="hidden sm:block overflow-x-auto">
                            <table className="w-full text-left text-xs min-w-[500px]">
                              <thead className="bg-[#F8FAFC] text-[#64748B] uppercase tracking-wider text-[10px]">
                                <tr>
                                  <th className="p-3 rounded-l-xl">Öğrenci</th>
                                  <th className="p-3">Oda / Yatak</th>
                                  <th className="p-3">E-Posta</th>
                                  <th className="p-3 rounded-r-xl text-right">İşlemler</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#E2E8F0]">
                                {filteredStudents.length === 0 ? (
                                  <tr>
                                    <td colSpan={4} className="p-8 text-center text-[#64748B]">
                                      Kayıtlı öğrenci bulunamadı.
                                    </td>
                                  </tr>
                                ) : (
                                  groupedStudentsByFloor.flatMap((group) => [
                                    <tr key={`floor-${group.floor}`} className="bg-[#F1F5F9]">
                                      <td colSpan={4} className="px-3 py-2">
                                        <div className="flex items-center justify-between">
                                          <span className="text-xs font-black text-[#0F172A] tracking-tight">
                                            {group.label}
                                          </span>
                                          <span className="text-[11px] font-bold text-[#0284C7]">
                                            {group.items.length} Öğrenci
                                          </span>
                                        </div>
                                      </td>
                                    </tr>,
                                    ...group.items.map((std) => (
                                      <tr key={std.id} className="hover:bg-[#F8FAFC] transition-colors">
                                        <td className="p-3">
                                          <div className="font-bold text-[#0F172A] text-sm">{std.adSoyad}</div>
                                        </td>
                                        <td className="p-3">
                                          <div className="inline-flex items-center gap-1.5">
                                            <span className="px-2.5 py-1 rounded-lg bg-[#0284C7] text-white font-bold border border-[#0369A1]">
                                              Oda {std.odaNo}
                                            </span>
                                            <span className="px-2 py-1 rounded-lg bg-[#F8FAFC] text-[#64748B] font-bold border border-[#E2E8F0]">
                                              Yatak {std.yatakNo}
                                            </span>
                                          </div>
                                        </td>
                                        <td className="p-3">
                                          <div className="text-[#0F172A] font-medium">{std.eposta}</div>
                                        </td>
                                        <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                                          <button
                                            type="button"
                                            onClick={() => setEditingStudent(std)}
                                            className="px-2.5 py-1 bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold rounded-lg text-[11px] cursor-pointer transition-colors border border-[#0369A1]"
                                            title="Tüm bilgilerini ve oda/yatağını düzenle"
                                          >
                                            Düzenle
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setSelectedStudentForDetail(std)}
                                            className="px-2.5 py-1 bg-[#F8FAFC] hover:bg-[#E2E8F0] text-[#0F172A] font-medium rounded-lg text-[11px] cursor-pointer border border-[#E2E8F0] transition-colors"
                                          >
                                            Kart
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteStudent(std.id, std.adSoyad)}
                                            className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-lg text-[11px] cursor-pointer transition-colors border border-rose-200"
                                          >
                                            Sil
                                          </button>
                                        </td>
                                      </tr>
                                    )),
                                  ])
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 2. YEMEKHANE MENÜ & SERVİS AYARLARI (AŞAĞIYA AÇILIR BUTON KART) */}
                    <div className="bg-white border border-[#E2E8F0] rounded-2xl sm:rounded-3xl overflow-hidden shadow-xs transition-all">
                      <button
                        type="button"
                        onClick={() => toggleSettingsSection("yemekhane")}
                        className="w-full p-4 sm:p-6 flex items-center justify-between gap-3 text-left transition-colors hover:bg-[#F8FAFC]/60 cursor-pointer"
                      >
                        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                          <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${openSettingsSections.yemekhane ? "bg-[#0284C7] text-white" : "bg-[#F1F5F9] text-[#0284C7]"
                            }`}>
                            <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                            </svg>
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm sm:text-base font-black text-[#0F172A] truncate">
                              Yemekhane Ayarları
                            </h3>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center bg-[#F8FAFC] border border-[#E2E8F0] transition-transform duration-300 ${openSettingsSections.yemekhane ? "rotate-180 bg-[#F1F5F9]" : ""
                            }`}>
                            <svg className="w-4 h-4 text-[#0F172A]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                            </svg>
                          </div>
                        </div>
                      </button>

                      {openSettingsSections.yemekhane && (
                        <div className="border-t border-[#E2E8F0] p-5 sm:p-8 animate-accordion-down space-y-4 text-xs bg-white">
                          {/* A. BUGÜNÜN GEÇERLİ YEMEK SAATİ TARİFESİ SEÇİCİ */}
                          <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl space-y-2.5">
                            <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-1.5">
                              <label className="text-xs font-bold text-[#0F172A] flex items-center gap-1.5">
                                Bugünün Yemek Saati Tarifesi
                              </label>
                              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-md bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0] self-start sm:self-auto">
                                Geçerli: {dailyMenu.gunTipi === "haftasonu" ? "Hafta Sonu" : "Hafta İçi"}
                              </span>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                              {/* 1. Hafta İçi Kartı */}
                              <div
                                onClick={() => handleToggleGunTipi("haftaici")}
                                className={`p-3 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${dailyMenu.gunTipi === "haftaici" || !dailyMenu.gunTipi || dailyMenu.gunTipi === "ozelgun"
                                    ? "bg-white border-2 border-[#0284C7] shadow-xs"
                                    : "bg-white border-[#E2E8F0] hover:border-[#0284C7]"
                                  }`}
                              >
                                <div className="flex items-center justify-between">
                                  <div>
                                    <div className="font-bold text-xs text-[#0F172A]">Hafta İçi</div>
                                    <div className="text-[10px] text-[#64748B]">Pzt - Cuma</div>
                                  </div>
                                  {dailyMenu.gunTipi === "haftaici" || !dailyMenu.gunTipi || dailyMenu.gunTipi === "ozelgun" ? (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#0284C7] text-white border border-[#0369A1]">
                                      Geçerli
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleGunTipi("haftaici");
                                      }}
                                      className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#F8FAFC] text-[#64748B] hover:bg-[#0284C7] hover:text-[#0F172A] transition-colors"
                                    >
                                      Seç
                                    </button>
                                  )}
                                </div>

                                <div className="space-y-2 pt-2 border-t border-[#E2E8F0]" onClick={(e) => e.stopPropagation()}>
                                  <div className="space-y-1">
                                    <span className="text-[11px] font-semibold text-[#64748B] block">Kahvaltı</span>
                                    <button
                                      type="button"
                                      onClick={() => openTimePicker("haftaici", "kahvalti", "Hafta İçi • Sabah Kahvaltısı")}
                                      className="w-full py-1.5 px-2 bg-[#F8FAFC] hover:bg-white border border-[#E2E8F0] hover:border-[#0284C7] rounded-xl text-xs text-[#0F172A] text-center font-mono font-bold whitespace-nowrap cursor-pointer transition-all shadow-xs"
                                    >
                                      {formatDisplayHours(dailyMenu.saatler?.haftaici?.kahvalti || "07:30 - 10:00")}
                                    </button>
                                  </div>
                                  <div className="space-y-1">
                                    <span className="text-[11px] font-semibold text-[#64748B] block">Akşam</span>
                                    <button
                                      type="button"
                                      onClick={() => openTimePicker("haftaici", "aksam", "Hafta İçi • Akşam Yemeği")}
                                      className="w-full py-1.5 px-2 bg-[#F8FAFC] hover:bg-white border border-[#E2E8F0] hover:border-[#0284C7] rounded-xl text-xs text-[#0F172A] text-center font-mono font-bold whitespace-nowrap cursor-pointer transition-all shadow-xs"
                                    >
                                      {formatDisplayHours(dailyMenu.saatler?.haftaici?.aksam || "18:00 - 20:30")}
                                    </button>
                                  </div>
                                </div>
                              </div>

                              {/* 2. Hafta Sonu Kartı */}
                              <div
                                onClick={() => handleToggleGunTipi("haftasonu")}
                                className={`p-3 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between gap-2.5 ${dailyMenu.gunTipi === "haftasonu"
                                    ? "bg-white border-2 border-[#0284C7] shadow-xs"
                                    : "bg-white border-[#E2E8F0] hover:border-[#0284C7]"
                                  }`}
                              >
                                <div className="flex items-center justify-between">
                                  <div>
                                    <div className="font-bold text-xs text-[#0F172A]">Hafta Sonu</div>
                                    <div className="text-[10px] text-[#64748B]">Cmt - Pazar</div>
                                  </div>
                                  {dailyMenu.gunTipi === "haftasonu" ? (
                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#0284C7] text-white border border-[#0369A1]">
                                      Geçerli
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleGunTipi("haftasonu");
                                      }}
                                      className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#F8FAFC] text-[#64748B] hover:bg-[#0284C7] hover:text-[#0F172A] transition-colors"
                                    >
                                      Seç
                                    </button>
                                  )}
                                </div>

                                <div className="space-y-2 pt-2 border-t border-[#E2E8F0]" onClick={(e) => e.stopPropagation()}>
                                  <div className="space-y-1">
                                    <span className="text-[11px] font-semibold text-[#64748B] block">Kahvaltı</span>
                                    <button
                                      type="button"
                                      onClick={() => openTimePicker("haftasonu", "kahvalti", "Hafta Sonu • Sabah Kahvaltısı")}
                                      className="w-full py-1.5 px-2 bg-[#F8FAFC] hover:bg-white border border-[#E2E8F0] hover:border-[#0284C7] rounded-xl text-xs text-[#0F172A] text-center font-mono font-bold whitespace-nowrap cursor-pointer transition-all shadow-xs"
                                    >
                                      {formatDisplayHours(dailyMenu.saatler?.haftasonu?.kahvalti || "08:30 - 11:30")}
                                    </button>
                                  </div>
                                  <div className="space-y-1">
                                    <span className="text-[11px] font-semibold text-[#64748B] block">Akşam</span>
                                    <button
                                      type="button"
                                      onClick={() => openTimePicker("haftasonu", "aksam", "Hafta Sonu • Akşam Yemeği")}
                                      className="w-full py-1.5 px-2 bg-[#F8FAFC] hover:bg-white border border-[#E2E8F0] hover:border-[#0284C7] rounded-xl text-xs text-[#0F172A] text-center font-mono font-bold whitespace-nowrap cursor-pointer transition-all shadow-xs"
                                    >
                                      {formatDisplayHours(dailyMenu.saatler?.haftasonu?.aksam || "18:30 - 21:00")}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* B. ÖĞRENCİ ETKİLEŞİM AYARLARI */}
                          <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl space-y-2.5">
                            <label className="text-xs font-bold text-[#0F172A] block">
                              Öğrenci Özellikleri
                            </label>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                              {/* 1. Katılım Bildirimi */}
                              <button
                                type="button"
                                onClick={() => handleToggleYemekSetting("yemekKatilimAktif")}
                                className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 text-left ${
                                  yurtSettings.yemekKatilimAktif !== false
                                    ? "bg-white border-2 border-[#0284C7] shadow-xs"
                                    : "bg-white border-[#E2E8F0] hover:border-[#0284C7]"
                                }`}
                              >
                                <div>
                                  <div className="font-bold text-xs text-[#0F172A]">
                                    Katılacak / Katılmayacak Bildirimi
                                  </div>
                                  <div className="text-[10px] text-[#64748B] mt-0.5">
                                    Öğrenci katılım tercihi
                                  </div>
                                </div>

                                <div
                                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                                    yurtSettings.yemekKatilimAktif !== false ? "bg-[#0284C7]" : "bg-stone-300"
                                  }`}
                                >
                                  <span
                                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                                      yurtSettings.yemekKatilimAktif !== false ? "translate-x-5" : "translate-x-0"
                                    }`}
                                  />
                                </div>
                              </button>

                              {/* 2. Yemek Değerlendirme */}
                              <button
                                type="button"
                                onClick={() => handleToggleYemekSetting("yemekDegerlendirmeAktif")}
                                className={`p-3.5 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 text-left ${
                                  yurtSettings.yemekDegerlendirmeAktif !== false
                                    ? "bg-white border-2 border-[#0284C7] shadow-xs"
                                    : "bg-white border-[#E2E8F0] hover:border-[#0284C7]"
                                }`}
                              >
                                <div>
                                  <div className="font-bold text-xs text-[#0F172A]">
                                    Yemek Değerlendirme
                                  </div>
                                  <div className="text-[10px] text-[#64748B] mt-0.5">
                                    Öğrenci puan ve yorumları
                                  </div>
                                </div>

                                <div
                                  className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                                    yurtSettings.yemekDegerlendirmeAktif !== false ? "bg-[#0284C7]" : "bg-stone-300"
                                  }`}
                                >
                                  <span
                                    className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                                      yurtSettings.yemekDegerlendirmeAktif !== false ? "translate-x-5" : "translate-x-0"
                                    }`}
                                  />
                                </div>
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 3. ÇAMAŞIRHANE & MAKİNE KAPASİTE AYARLARI (AŞAĞIYA AÇILIR BUTON KART) */}
                    <div className="bg-white border border-[#E2E8F0] rounded-2xl sm:rounded-3xl overflow-hidden shadow-xs transition-all">
                            <button
                              type="button"
                              onClick={() => toggleSettingsSection("camasirhane")}
                              className="w-full p-4 sm:p-6 flex items-center justify-between gap-3 text-left transition-colors hover:bg-[#F8FAFC]/60 cursor-pointer"
                            >
                              <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                                <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${openSettingsSections.camasirhane ? "bg-[#0284C7] text-white" : "bg-[#F1F5F9] text-[#0284C7]"
                                  }`}>
                                  <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4h16v16H4V4zm8 12a4 4 0 100-8 4 4 0 000 8zm-5-9h.01M10 7h.01" />
                                  </svg>
                                </div>
                                <div className="min-w-0">
                                  <h3 className="text-sm sm:text-base font-black text-[#0F172A] truncate">
                                    Çamaşırhane ve Makine Ayarları
                                  </h3>
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <div className={`w-8 h-8 rounded-xl flex items-center justify-center bg-[#F8FAFC] border border-[#E2E8F0] transition-transform duration-300 ${openSettingsSections.camasirhane ? "rotate-180 bg-[#F1F5F9]" : ""
                                  }`}>
                                  <svg className="w-4 h-4 text-[#0F172A]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                                  </svg>
                                </div>
                              </div>
                            </button>

                            {openSettingsSections.camasirhane && (
                              <div className="border-t border-[#E2E8F0] p-5 sm:p-8 animate-accordion-down space-y-5 text-xs bg-white">
                                {/* Günlük Maksimum Çamaşır Atma Limiti (Kişi Başı ve Yurt Başı) */}
                                <div className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl space-y-3">
                                  {/* Kapsam Seçici Sekmeler (Kişi Başı vs Yurt Başı) */}
                                  <div className="flex items-center gap-1.5 p-1 bg-white border border-[#E2E8F0] rounded-xl">
                                    <button
                                      type="button"
                                      onClick={() => setSettingsLaundryScope("kisi")}
                                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer text-center min-h-[38px] ${settingsLaundryScope === "kisi"
                                          ? "bg-[#0284C7] text-white shadow-xs"
                                          : "text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC]"
                                        }`}
                                    >
                                      Kişi Başı Limit ({dailyLaundryLimit === 0 ? "Sınırsız" : `${dailyLaundryLimit} Yıkama`})
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSettingsLaundryScope("yurt")}
                                      className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer text-center min-h-[38px] ${settingsLaundryScope === "yurt"
                                          ? "bg-[#0284C7] text-white shadow-xs"
                                          : "text-[#64748B] hover:text-[#0F172A] hover:bg-[#F8FAFC]"
                                        }`}
                                    >
                                      Yurt Başı Toplam ({dailyDormLaundryLimit === 0 ? "Sınırsız" : `${dailyDormLaundryLimit} Yıkama`})
                                    </button>
                                  </div>

                                  {settingsLaundryScope === "kisi" && (
                                    <div className="space-y-3">
                                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div>
                                          <span className="font-bold text-sm text-[#0F172A] block">
                                            Öğrenci Başına Günlük Hak
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => handleSetDailyLaundryLimit(Math.max(0, dailyLaundryLimit - 1))}
                                            disabled={dailyLaundryLimit <= 0}
                                            className="w-10 h-10 rounded-xl bg-white hover:bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A] font-black text-base flex items-center justify-center transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer active:scale-95 shadow-xs"
                                            title="Kişi başı limiti 1 azalt"
                                            aria-label="Kişi başı limiti 1 azalt"
                                          >
                                            -
                                          </button>
                                          <div className="min-w-[120px] text-center px-3 py-1 bg-white border border-[#0284C7]/40 rounded-xl shadow-xs flex flex-col items-center justify-center focus-within:ring-2 focus-within:ring-[#0284C7]/20 focus-within:border-[#0284C7]">
                                            <div className="flex items-center justify-center gap-1 w-full">
                                              <input
                                                type="number"
                                                min={0}
                                                max={999}
                                                value={dailyLaundryLimit === 0 ? "" : dailyLaundryLimit}
                                                placeholder="0"
                                                onChange={(e) => {
                                                  const val = e.target.value === "" ? 0 : parseInt(e.target.value, 10);
                                                  handleSetDailyLaundryLimit(isNaN(val) ? 0 : Math.max(0, val));
                                                }}
                                                className="w-14 text-center font-black text-sm text-[#0284C7] bg-transparent focus:outline-none p-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                title="Manuel sayı girin (0: Sınırsız)"
                                              />
                                              <span className="text-[11px] font-bold text-[#64748B]">Yıkama</span>
                                            </div>
                                            <span className="text-[10px] text-[#64748B] font-medium block">
                                              {dailyLaundryLimit === 0 ? "0: Sınırsız" : "Günlük / Kişi"}
                                            </span>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => handleSetDailyLaundryLimit(dailyLaundryLimit + 1)}
                                            className="w-10 h-10 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white font-black text-base flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-xs border border-[#0369A1]"
                                            title="Kişi başı limiti 1 artır"
                                            aria-label="Kişi başı limiti 1 artır"
                                          >
                                            +
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}

                                  {settingsLaundryScope === "yurt" && (
                                    <div className="space-y-3">
                                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                        <div>
                                          <span className="font-bold text-sm text-[#0F172A] block">
                                            Yurt Geneli Günlük Toplam Kapasite
                                          </span>
                                        </div>
                                        <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const step = dailyDormLaundryLimit <= 5 ? 1 : 5;
                                              handleSetDailyDormLaundryLimit(Math.max(0, dailyDormLaundryLimit - step));
                                            }}
                                            disabled={dailyDormLaundryLimit <= 0}
                                            className="w-10 h-10 rounded-xl bg-white hover:bg-[#F1F5F9] border border-[#E2E8F0] text-[#0F172A] font-black text-base flex items-center justify-center transition-all disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer active:scale-95 shadow-xs"
                                            title="Yurt toplam limitini azalt"
                                            aria-label="Yurt toplam limitini azalt"
                                          >
                                            -
                                          </button>
                                          <div className="min-w-[120px] text-center px-3 py-1 bg-white border border-[#0284C7]/40 rounded-xl shadow-xs flex flex-col items-center justify-center focus-within:ring-2 focus-within:ring-[#0284C7]/20 focus-within:border-[#0284C7]">
                                            <div className="flex items-center justify-center gap-1 w-full">
                                              <input
                                                type="number"
                                                min={0}
                                                max={9999}
                                                value={dailyDormLaundryLimit === 0 ? "" : dailyDormLaundryLimit}
                                                placeholder="0"
                                                onChange={(e) => {
                                                  const val = e.target.value === "" ? 0 : parseInt(e.target.value, 10);
                                                  handleSetDailyDormLaundryLimit(isNaN(val) ? 0 : Math.max(0, val));
                                                }}
                                                className="w-16 text-center font-black text-sm text-[#0284C7] bg-transparent focus:outline-none p-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                                title="Manuel sayı girin (0: Sınırsız)"
                                              />
                                              <span className="text-[11px] font-bold text-[#64748B]">Yıkama</span>
                                            </div>
                                            <span className="text-[10px] text-[#64748B] font-medium block">
                                              {dailyDormLaundryLimit === 0 ? "0: Sınırsız" : "Günlük / Yurt"}
                                            </span>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const step = dailyDormLaundryLimit < 5 ? 1 : 5;
                                              handleSetDailyDormLaundryLimit(dailyDormLaundryLimit + step);
                                            }}
                                            className="w-10 h-10 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white font-black text-base flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-xs border border-[#0369A1]"
                                            title="Yurt toplam limitini artır"
                                            aria-label="Yurt toplam limitini artır"
                                          >
                                            +
                                          </button>
                                        </div>
                                      </div>
                                    </div>
                                  )}

                                  {/* Limit Kaydetme Butonu */}
                                  <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#334155]">
                                    <button
                                      type="button"
                                      onClick={handleSaveLaundryLimits}
                                      className={`w-full py-2.5 px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs min-h-[44px] ${laundryLimitSaved
                                          ? "bg-emerald-600 text-white border border-emerald-700"
                                          : "bg-[#0284C7] hover:bg-[#0369A1] text-white border border-[#0369A1] active:scale-[0.99]"
                                        }`}
                                    >
                                      {laundryLimitSaved ? (
                                        <>
                                          <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                                          </svg>
                                          <span>Limit Ayarları Başarıyla Kaydedildi!</span>
                                        </>
                                      ) : (
                                        <>
                                          <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                                            <path strokeLinecap="round" strokeLinejoin="round" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
                                          </svg>
                                          <span>Çamaşırhane Limitini Kaydet</span>
                                        </>
                                      )}
                                    </button>
                                  </div>
                                </div>

                                {/* Mevcut Makineler Listesi */}
                                <div className="space-y-2">
                                  <div className="flex justify-between items-center text-xs">
                                    <span className="font-bold text-[#0F172A]">Mevcut Makineler ({laundryMachines.length})</span>
                                  </div>

                                  <div className="max-h-56 overflow-y-auto space-y-1.5 p-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl">
                                    {laundryMachines.map((m) => (
                                      <div
                                        key={m.id}
                                        className="p-2.5 bg-white border border-[#E2E8F0] rounded-xl flex items-center justify-between text-xs"
                                      >
                                        <div className="flex items-center gap-2">
                                          <span
                                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${m.tur === "kurutma" || m.id.includes("Kurutma")
                                                ? "bg-[#0284C7]/20 text-[#64748B] border border-[#0284C7]"
                                                : "bg-[#F1F5F9] text-[#0F172A] border border-[#E2E8F0]"
                                              }`}
                                          >
                                            {m.tur === "kurutma" || m.id.includes("Kurutma") ? "Kurutma" : "Yıkama"}
                                          </span>
                                          <div>
                                            <span className="font-bold text-[#0F172A] block">{m.name}</span>
                                            <span className="text-[10px] text-[#64748B]">{m.tip}</span>
                                          </div>
                                        </div>

                                        <button
                                          type="button"
                                          onClick={() => handleDeleteMachine(m.id)}
                                          disabled={laundryMachines.length <= 1}
                                          className="text-[11px] text-[#64748B] hover:text-rose-600 font-semibold px-2 py-1 rounded cursor-pointer transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                                          title="Bu makineyi kaldır"
                                        >
                                          Sil
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                </div>

                                {/* Özel Yeni Makine Tanımlama Formu */}
                                <form onSubmit={handleAddCustomMachine} className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-2xl space-y-3 text-xs">
                                  <span className="font-bold text-[#0F172A] block text-xs">
                                    + Yeni Makine Ekle
                                  </span>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <div>
                                      <label className="text-[11px] text-[#64748B] block mb-1">Makine Adı:</label>
                                      <input
                                        type="text"
                                        required
                                        placeholder="Örn: Makine 7"
                                        value={newCustomMachine.name}
                                        onChange={(e) => setNewCustomMachine({ ...newCustomMachine, name: e.target.value })}
                                        className="w-full bg-white border border-[#E2E8F0] rounded-xl p-2 text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                                      />
                                    </div>

                                    <div>
                                      <label className="text-[11px] text-[#64748B] block mb-1">Konum:</label>
                                      <input
                                        type="text"
                                        placeholder="Örn: A Blok, Zemin Kat"
                                        value={newCustomMachine.blok}
                                        onChange={(e) => setNewCustomMachine({ ...newCustomMachine, blok: e.target.value })}
                                        className="w-full bg-white border border-[#E2E8F0] rounded-xl p-2 text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                                      />
                                    </div>
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                    <div>
                                      <label className="text-[11px] text-[#64748B] block mb-1">Makine Türü:</label>
                                      <select
                                        value={newCustomMachine.tur}
                                        onChange={(e) => setNewCustomMachine({ ...newCustomMachine, tur: e.target.value as "yikama" | "kurutma" })}
                                        className="w-full bg-white border border-[#E2E8F0] rounded-xl p-2 text-[#0F172A] focus:outline-none focus:border-[#0284C7] font-medium"
                                      >
                                        <option value="yikama">Çamaşır Yıkama Makinesi</option>
                                        <option value="kurutma">Kurutma Makinesi</option>
                                      </select>
                                    </div>

                                    <div>
                                      <label className="text-[11px] text-[#64748B] block mb-1">Kapasite (kg) (İsteğe Bağlı):</label>
                                      <input
                                        type="number"
                                        min="1"
                                        max="50"
                                        placeholder="Örn: 9"
                                        value={newCustomMachine.kapasiteKg}
                                        onChange={(e) => setNewCustomMachine({ ...newCustomMachine, kapasiteKg: e.target.value.replace(/^0+/, "") })}
                                        className="w-full bg-white border border-[#E2E8F0] rounded-xl p-2 text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                                      />
                                    </div>
                                  </div>

                                  <button
                                    type="submit"
                                    className="w-full py-2.5 bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold rounded-xl cursor-pointer transition-colors text-xs border border-[#0369A1] shadow-xs"
                                  >
                                    + Yeni Makineyi Filoya Ekle
                                  </button>
                                </form>
                              </div>
                            )}
                    </div>

                    {/* ANLIK BİLDİRİM AYARLARI */}
                    <NotificationPermissionCard
                      yurtId={currentUser?.selectedYurtId || yurtlar[0]?.id}
                      userRole={currentUser?.role || "yonetici"}
                      userIdentifier={currentUser?.details || currentUser?.name || "yonetici"}
                      userName={currentUser?.name}
                      onStatusToast={showToast}
                    />

                    {/* TEMA AYARLARI (AŞAĞIYA AÇILIR BUTON KART) */}
                    <div className="bg-white border border-[#E2E8F0] rounded-2xl sm:rounded-3xl overflow-hidden shadow-xs transition-all">
                      <button
                        type="button"
                        onClick={() => toggleSettingsSection("tema")}
                        className="w-full p-4 sm:p-6 flex items-center justify-between gap-3 text-left transition-colors hover:bg-[#F8FAFC]/60 cursor-pointer"
                      >
                        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                          <div className={`w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 transition-colors ${openSettingsSections.tema ? "bg-[#0284C7] text-white" : "bg-[#F1F5F9] text-[#0284C7]"}`}>
                            <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
                            </svg>
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm sm:text-base font-black text-[#0F172A] truncate">
                              Görünüm &amp; Tema Ayarları
                            </h3>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className={`w-8 h-8 rounded-xl flex items-center justify-center bg-[#F8FAFC] border border-[#E2E8F0] transition-transform duration-300 ${openSettingsSections.tema ? "rotate-180 bg-[#F1F5F9]" : ""}`}>
                            <svg className="w-4 h-4 text-[#0F172A]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
                            </svg>
                          </div>
                        </div>
                      </button>

                      {openSettingsSections.tema && (
                        <div className="border-t border-[#E2E8F0] p-5 sm:p-8 animate-accordion-down bg-white">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {/* Aydınlık Mod Seçeneği */}
                        <button
                          type="button"
                          onClick={() => selectTheme("light")}
                          className={`p-3 rounded-xl sm:rounded-2xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-3 min-h-[48px] active:scale-[0.99] ${themeMode === "light"
                              ? "border-[#0284C7] bg-[#F1F5F9] dark:bg-[#162032]"
                              : "border-[#E2E8F0] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0F172A] hover:border-[#CBD5E1] dark:hover:border-[#475569] hover:bg-white dark:hover:bg-[#1E293B]"
                            }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${themeMode === "light"
                                ? "bg-[#0284C7] text-white"
                                : "bg-white dark:bg-[#1E293B] text-[#64748B] dark:text-[#94A3B8] border border-[#E2E8F0] dark:border-[#334155]"
                              }`}>
                              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="12" r="5" />
                                <line x1="12" y1="1" x2="12" y2="3" />
                                <line x1="12" y1="21" x2="12" y2="23" />
                                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
                                <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                                <line x1="1" y1="12" x2="3" y2="12" />
                                <line x1="21" y1="12" x2="23" y2="12" />
                                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
                                <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                              </svg>
                            </div>
                            <span className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">Aydınlık</span>
                          </div>

                          {themeMode === "light" ? (
                            <span className="w-5 h-5 rounded-full bg-[#0284C7] text-white flex items-center justify-center shrink-0">
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                              </svg>
                            </span>
                          ) : (
                            <span className="w-5 h-5 rounded-full border-2 border-[#CBD5E1] dark:border-[#475569] shrink-0" />
                          )}
                        </button>

                        {/* Karanlık Mod Seçeneği */}
                        <button
                          type="button"
                          onClick={() => selectTheme("dark")}
                          className={`p-3 rounded-xl sm:rounded-2xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-3 min-h-[48px] active:scale-[0.99] ${themeMode === "dark"
                              ? "border-[#0284C7] bg-[#F1F5F9] dark:bg-[#162032]"
                              : "border-[#E2E8F0] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0F172A] hover:border-[#CBD5E1] dark:hover:border-[#475569] hover:bg-white dark:hover:bg-[#1E293B]"
                            }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${themeMode === "dark"
                                ? "bg-[#0284C7] text-white"
                                : "bg-white dark:bg-[#1E293B] text-[#64748B] dark:text-[#94A3B8] border border-[#E2E8F0] dark:border-[#334155]"
                              }`}>
                              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                              </svg>
                            </div>
                            <span className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9]">Karanlık</span>
                          </div>

                          {themeMode === "dark" ? (
                            <span className="w-5 h-5 rounded-full bg-[#0284C7] text-white flex items-center justify-center shrink-0">
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                              </svg>
                            </span>
                          ) : (
                            <span className="w-5 h-5 rounded-full border-2 border-[#CBD5E1] dark:border-[#475569] shrink-0" />
                          )}
                        </button>

                        {/* Sistem Varsayılanı Seçeneği */}
                        <button
                          type="button"
                          onClick={() => selectTheme("system")}
                          className={`p-3 rounded-xl sm:rounded-2xl border text-left transition-colors cursor-pointer flex items-center justify-between gap-3 min-h-[48px] active:scale-[0.99] ${themeMode === "system"
                              ? "border-[#0284C7] bg-[#F1F5F9] dark:bg-[#162032]"
                              : "border-[#E2E8F0] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#0F172A] hover:border-[#CBD5E1] dark:hover:border-[#475569] hover:bg-white dark:hover:bg-[#1E293B]"
                            }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${themeMode === "system"
                                ? "bg-[#0284C7] text-white"
                                : "bg-white dark:bg-[#1E293B] text-[#64748B] dark:text-[#94A3B8] border border-[#E2E8F0] dark:border-[#334155]"
                              }`}>
                              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                                <line x1="8" y1="21" x2="16" y2="21" />
                                <line x1="12" y1="17" x2="12" y2="21" />
                              </svg>
                            </div>
                            <div className="min-w-0">
                              <span className="text-xs sm:text-sm font-bold text-[#0F172A] dark:text-[#F1F5F9] block truncate">Sistem</span>
                              <span className="text-[10px] text-[#64748B] dark:text-[#94A3B8] block truncate">Varsayılan</span>
                            </div>
                          </div>

                          {themeMode === "system" ? (
                            <span className="w-5 h-5 rounded-full bg-[#0284C7] text-white flex items-center justify-center shrink-0">
                              <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                              </svg>
                            </span>
                          ) : (
                            <span className="w-5 h-5 rounded-full border-2 border-[#CBD5E1] dark:border-[#475569] shrink-0" />
                          )}
                        </button>
                      </div>
                        </div>
                      )}
                    </div>

                    {/* Çıkış Yap Butonu */}
                    <button
                      type="button"
                      onClick={handleLogout}
                      className="w-full py-3 px-4 rounded-2xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/30 dark:hover:bg-rose-900/40 text-rose-600 dark:text-rose-400 font-bold text-xs sm:text-sm border border-rose-200 dark:border-rose-900/50 transition-colors cursor-pointer text-center min-h-[44px]"
                    >
                      Çıkış Yap
                    </button>
                  </div>
                )}
              </div>

              {/* MODALLAR (MODÜLER BİLEŞENLER) */}
              <AddRoomModal
                isOpen={isAddRoomModalOpen}
                newRoom={newRoom}
                setNewRoom={setNewRoom}
                onClose={() => setIsAddRoomModalOpen(false)}
                onSubmit={handleAddRoom}
              />

              <EditRoomModal
                editingRoom={editingRoom}
                setEditingRoom={setEditingRoom}
                onSubmit={handleUpdateRoom}
              />

              <AddStudentModal
                isOpen={isAddStudentModalOpen}
                newStudent={newStudent}
                setNewStudent={setNewStudent}
                onClose={() => setIsAddStudentModalOpen(false)}
                onSubmit={handleAddStudent}
              />

              <SetCapacityModal
                isOpen={isCapacityModalOpen}
                currentCapacity={yurtSettings.kapasite}
                totalStudents={students.length}
                onClose={() => setIsCapacityModalOpen(false)}
                onSave={handleUpdateCapacity}
              />

              <EditStudentModal
                editingStudent={editingStudent}
                setEditingStudent={setEditingStudent}
                onSubmit={handleEditStudent}
              />

              <StudentDetailModal
                student={selectedStudentForDetail}
                onClose={() => setSelectedStudentForDetail(null)}
                onEdit={(student) => {
                  setSelectedStudentForDetail(null);
                  setEditingStudent(student);
                }}
              />

              <AddLaundryModal
                isOpen={isAddLaundryModalOpen}
                laundryMachines={laundryMachines}
                rooms={rooms}
                students={students}
                newLaundry={newLaundry}
                setNewLaundry={setNewLaundry}
                onClose={() => setIsAddLaundryModalOpen(false)}
                onSubmit={handleSaveLaundry}
              />

              <ManageMachinesModal
                isOpen={isManageMachinesModalOpen}
                laundryMachines={laundryMachines}
                newCustomMachine={newCustomMachine}
                setNewCustomMachine={setNewCustomMachine}
                onQuickSetCount={handleQuickSetCount}
                onDeleteMachine={handleDeleteMachine}
                onAddCustomMachine={handleAddCustomMachine}
                dailyLaundryLimit={dailyLaundryLimit}
                onSetDailyLaundryLimit={handleSetDailyLaundryLimit}
                dailyDormLaundryLimit={dailyDormLaundryLimit}
                onSetDailyDormLaundryLimit={handleSetDailyDormLaundryLimit}
                onClose={() => setIsManageMachinesModalOpen(false)}
              />

              <AddMaintenanceModal
                isOpen={isAddMaintenanceModalOpen}
                newMaintenance={newMaintenance}
                setNewMaintenance={setNewMaintenance}
                onClose={() => setIsAddMaintenanceModalOpen(false)}
                onSubmit={handleAddMaintenance}
              />

              <AddAnnouncementModal
                isOpen={isAddAnnouncementModalOpen}
                isEditing={Boolean(editingAnnouncementId)}
                newAnnouncement={newAnnouncement}
                setNewAnnouncement={setNewAnnouncement}
                onClose={() => {
                  setIsAddAnnouncementModalOpen(false);
                  setEditingAnnouncementId(null);
                  setNewAnnouncement({ baslik: "", icerik: "" });
                }}
                onSubmit={handleAddAnnouncement}
              />
            </div>
          );
        })()}

        {/* ========================================================= */}
        {/* C. ÖĞRENCİ PANELİ */}
        {/* ========================================================= */}
        {currentUser.role === "ogrenci" && (
          <StudentPortalView
            key={`${currentUser.selectedYurtId || "default"}-${currentUser.name}-${todayMealDateKey}`}
            currentUser={currentUser}
            activeTab={studentTab}
            onTabChange={setStudentTab}
            yurtSettings={yurtSettings}
            yurtlar={yurtlar}
            dailyMenu={dailyMenu}
            announcements={announcements}
            maintenanceTickets={maintenanceTickets}
            onDeleteMaintenanceTicket={handleDeleteMaintenanceTicket}
            rooms={rooms}
            students={students}
            mealAttendance={mealAttendance}
            onSaveMealAttendance={handleSaveMealAttendance}
            mealRatings={mealRatings}
            onSaveMealRating={handleSaveMealRating}
            onRateMaintenanceTicket={handleRateMaintenanceTicket}
            laundrySlots={liveLaundrySlots}
            laundryMachines={laundryMachines}
            onAddLaundrySlot={(slot) => {
              const { formattedRange } = parseSlotMinutes(slot.saatAraligi);
              const dynamicStatus = getDynamicSlotStatus({
                tarih: slot.tarih,
                saatAraligi: formattedRange,
                durum: slot.durum,
              });
              const normalizedSlot = {
                ...slot,
                makineNo: resolveMachineName(slot.makineNo, laundryMachines),
                saatAraligi: formattedRange,
                durum: dynamicStatus,
              };

              const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
              const currentSlots = getLatestLaundrySlots(targetYurtId);
              normalizedSlot.yurtId = targetYurtId;
              const updated = [normalizedSlot, ...currentSlots.filter((s) => s.id !== normalizedSlot.id)];
              const { updatedSlots } = syncSlotsWithCurrentTime(updated);
              setLaundrySlots(updatedSlots);
              persistLaundrySlots(targetYurtId, updatedSlots);

              trackGAEvent("laundry_reservation_created", {
                machine: normalizedSlot.makineNo,
                slot: normalizedSlot.saatAraligi,
                date: normalizedSlot.tarih,
                room: normalizedSlot.odaNo,
                yurt_id: targetYurtId,
              });

              recordUserActivity({
                userId: normalizedSlot.ogrenciAd || "Öğrenci",
                userName: normalizedSlot.ogrenciAd || "Öğrenci",
                userRole: "ogrenci",
                roomNo: normalizedSlot.odaNo,
                yurtName: currentUser?.selectedYurtName || yurtSettings.ad,
                actionType: "laundry_booking",
                actionTitle: "Çamaşır Randevusu Aldı",
                actionDetail: `Makine: ${normalizedSlot.makineNo} • Saat: ${normalizedSlot.saatAraligi} • Tarih: ${normalizedSlot.tarih}`,
                gaEventName: "laundry_reservation_created",
              });

              void portalMutate("laundry_book", {
                yurtId: targetYurtId,
                row: {
                  id: normalizedSlot.id,
                  yurt_id: targetYurtId,
                  ogrenci_ad: normalizedSlot.ogrenciAd,
                  oda_no: normalizedSlot.odaNo,
                  makine_no: normalizedSlot.makineNo,
                  tarih: normalizedSlot.tarih,
                  saat_araligi: normalizedSlot.saatAraligi,
                  program: normalizedSlot.program,
                  durum: normalizedSlot.durum,
                  not_bilgisi: normalizedSlot.not || null,
                },
              });

              sendPushNotification({
                yurtId: targetYurtId,
                targetRole: "yonetici",
                category: "laundry_booking",
                title: `Yeni Çamaşırhane Sırası (${normalizedSlot.makineNo})`,
                body: `${normalizedSlot.ogrenciAd} (Oda ${normalizedSlot.odaNo}) • ${normalizedSlot.tarih} ${normalizedSlot.saatAraligi}${normalizedSlot.not?.includes("Yedek") ? " (Yedek)" : ""}`,
                url: "/",
              });
            }}
            onCancelLaundrySlot={(slotId) => {
              const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
              cancelAndPromoteLaundrySlot(slotId, targetYurtId);
            }}
            onUpdateStudentPassword={(studentName, newPass) => {
              const updated = students.map((s) =>
                s.adSoyad.trim().toLowerCase() === studentName.trim().toLowerCase()
                  ? { ...s, sifre: newPass, geciciSifreMi: false, geciciSifreSonKullanma: null }
                  : s
              );
              setStudents(updated);
              if (typeof window !== "undefined") {
                localStorage.setItem("yurtify_students", JSON.stringify(updated));
              }

              const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
              void portalMutate("student_update_password", {
                yurtId: targetYurtId,
                studentName: studentName.trim(),
                fields: { sifre: newPass },
              });
            }}
            onUpdateStudentProfile={(studentName, updates) => {
              const updated = students.map((s) =>
                s.adSoyad.trim().toLowerCase() === studentName.trim().toLowerCase()
                  ? {
                    ...s,
                    ...(updates.kullaniciAdi ? { kullaniciAdi: updates.kullaniciAdi.trim() } : {}),
                    ...(updates.eposta ? { eposta: updates.eposta.trim() } : {}),
                    ...(updates.sifre ? { sifre: updates.sifre, geciciSifreMi: false, geciciSifreSonKullanma: null } : {}),
                  }
                  : s
              );
              setStudents(updated);
              if (typeof window !== "undefined") {
                localStorage.setItem("yurtify_students", JSON.stringify(updated));
              }

              const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
              void portalMutate("student_update_profile", {
                yurtId: targetYurtId,
                studentName: studentName.trim(),
                fields: {
                  ...(updates.kullaniciAdi ? { kullanici_adi: updates.kullaniciAdi.trim() } : {}),
                  ...(updates.eposta ? { eposta: updates.eposta.trim() } : {}),
                  ...(updates.sifre ? { sifre: updates.sifre } : {}),
                },
              });
            }}
            themeMode={themeMode}
            onSelectTheme={(selectedTheme) => selectTheme(selectedTheme)}
            onLogout={handleLogout}
            onAddMaintenanceTicket={(ticket) => {
              let currentMnt = maintenanceTickets;
              if (typeof window !== "undefined") {
                try {
                  const raw = localStorage.getItem("yurtify_maintenance");
                  if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed)) currentMnt = parsed;
                  }
                } catch { }
              }
              const targetYurtId = currentUser?.selectedYurtId || yurtlar[0]?.id || "af81f031-1988-401e-84af-42ac75b4d409";
              ticket.yurtId = targetYurtId;
              const updated = [ticket, ...currentMnt.filter((t) => t.id !== ticket.id)];
              setMaintenanceTickets(updated);
              if (typeof window !== "undefined") {
                localStorage.setItem(`yurtify_${targetYurtId}_maintenance`, JSON.stringify(updated));
                localStorage.setItem("yurtify_maintenance", JSON.stringify(updated));
              }

              void portalMutate("maintenance_create", {
                yurtId: targetYurtId,
                row: {
                  id: ticket.id,
                  yurt_id: targetYurtId,
                  oda_no: ticket.odaNo,
                  baslik: ticket.baslik,
                  kategori: ticket.kategori,
                  oncelik: ticket.oncelik,
                  durum: ticket.durum,
                  bildiren: ticket.bildiren,
                  tarih: ticket.tarih,
                },
              });

              sendPushNotification({
                yurtId: targetYurtId,
                targetRole: "yonetici",
                category: "maintenance",
                title: `Yeni Arıza Bildirimi (Oda ${ticket.odaNo})`,
                body: `${ticket.bildiren || "Öğrenci"}: ${ticket.baslik}`,
                url: "/",
              });
            }}
            showToast={showToast}
          />
        )}
      </main>

      <footer className="ios-bottom-spacer mt-auto border-t border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#0B1220] px-4 py-3 mb-20 md:mb-0 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
        Yurtify • Bilgi & Otomasyon Sistemi
      </footer>
      </div>

      {/* ======================================================== */}
      {/* YÖNETİCİ SABİT ALT GEZİNME ÇUBUĞU (YALNIZCA MOBİLDE) */}
      {/* ======================================================== */}
      {currentUser.role === "yonetici" && (
        <nav
          className="ios-bottom-nav md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md border-t border-[#E2E8F0] dark:border-[#1E293B] shadow-lg px-2 py-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] transform translate-z-0 select-none touch-none"
          aria-label="Yönetici Alt Menü"
        >
          <div className="flex items-center justify-around gap-0.5 max-w-lg mx-auto">
            {managerTabItems.map((tab) => {
              const isActive = managerTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setManagerTab(tab.id)}
                  className={`flex flex-col items-center justify-center flex-1 py-1.5 px-0.5 rounded-xl transition-all cursor-pointer relative min-h-[44px] ${isActive
                      ? "text-[#0284C7] dark:text-[#38BDF8] font-bold bg-[#F1F5F9] dark:bg-[#1E293B]"
                      : "text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] font-medium"
                    }`}
                >
                  <div className="relative">
                    <span className={`w-5 h-5 flex items-center justify-center ${isActive ? "text-[#0284C7] dark:text-[#38BDF8]" : "text-[#64748B] dark:text-[#94A3B8]"}`}>
                      {tab.icon}
                    </span>
                    {tab.id === "arizalar" && openTickets > 0 && (
                      <span className="absolute -top-1 -right-2.5 w-4 h-4 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center shadow-xs">
                        {openTickets}
                      </span>
                    )}
                  </div>
                  <span className="text-[10.5px] mt-0.5 tracking-tight whitespace-nowrap">
                    {tab.shortName || tab.name}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* ======================================================== */}
      {/* ÖĞRENCİ SABİT ALT GEZİNME ÇUBUĞU (YALNIZCA MOBİLDE) */}
      {/* ======================================================== */}
      {currentUser.role === "ogrenci" && (
        <nav
          className="ios-bottom-nav md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white/95 dark:bg-[#0F172A]/95 backdrop-blur-md border-t border-[#E2E8F0] dark:border-[#1E293B] shadow-lg px-2 py-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] transform translate-z-0 select-none touch-none"
          aria-label="Öğrenci Alt Menü"
        >
          <div className="flex items-center justify-around gap-1 max-w-lg mx-auto">
            {[
              {
                id: "anasayfa" as const,
                label: "Ana Sayfa",
                icon: (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6"
                    />
                  </svg>
                ),
              },
              {
                id: "camasirhane" as const,
                label: "Çamaşırhane",
                icon: (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M4 4h16v16H4V4zm8 12a4 4 0 100-8 4 4 0 000 8zm-5-9h.01M10 7h.01"
                    />
                  </svg>
                ),
              },
              {
                id: "ariza" as const,
                label: "Arıza",
                badge: maintenanceTickets.filter(
                  (m) =>
                    m.durum !== "Çözüldü" &&
                    (m.bildiren?.toLowerCase().trim() === currentUser.name?.toLowerCase().trim() ||
                      (currentUser.details && m.odaNo && currentUser.details.includes(m.odaNo)))
                ).length,
                icon: (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z"
                    />
                  </svg>
                ),
              },
              {
                id: "ayarlar" as const,
                label: "Ayarlar",
                icon: (
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"
                    />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  </svg>
                ),
              },
            ].map((tab) => {
              const isActive = studentTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStudentTab(tab.id as StudentTab)}
                  className={`flex flex-col items-center justify-center flex-1 py-1.5 px-1 rounded-xl transition-all cursor-pointer relative min-h-[44px] ${isActive
                      ? "text-[#0284C7] font-bold bg-[#F1F5F9] dark:bg-[#1E293B]"
                      : "text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F1F5F9] font-medium"
                    }`}
                >
                  <div className="relative">
                    <span
                      className={`w-5 h-5 flex items-center justify-center ${isActive ? "text-[#0284C7]" : "text-[#64748B] dark:text-[#94A3B8]"
                        }`}
                    >
                      {tab.icon}
                    </span>
                    {tab.badge !== undefined && tab.badge > 0 && (
                      <span className="absolute -top-1 -right-2.5 w-4 h-4 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center shadow-xs">
                        {tab.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[10.5px] mt-0.5 tracking-tight whitespace-nowrap">
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* ======================================================== */}
      {/* ZAMAN SEÇİCİ MODALI                                      */}
      {/* ======================================================== */}
      <MenuTimePickerModal
        isOpen={timePickerModal.isOpen}
        title={timePickerModal.title}
        startHour={timePickerModal.startHour}
        startMinute={timePickerModal.startMinute}
        endHour={timePickerModal.endHour}
        endMinute={timePickerModal.endMinute}
        onStartHourChange={(h) => setTimePickerModal((p) => ({ ...p, startHour: h }))}
        onStartMinuteChange={(m) => setTimePickerModal((p) => ({ ...p, startMinute: m }))}
        onEndHourChange={(h) => setTimePickerModal((p) => ({ ...p, endHour: h }))}
        onEndMinuteChange={(m) => setTimePickerModal((p) => ({ ...p, endMinute: m }))}
        onClose={() => setTimePickerModal((prev) => ({ ...prev, isOpen: false }))}
        onSave={handleApplyTimePicker}
      />

      {/* Yurt Müdürü Geçici Şifre Zorunlu Değiştirme Modalı */}
      {isManagerTemporaryPasswordActive && (
        <div
          className="fixed inset-0 z-[9999] bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="manager-forced-password-title"
        >
          <div className="w-full max-w-md bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 shadow-2xl relative my-auto">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 flex items-center justify-center text-[#0284C7] dark:text-[#38BDF8] shrink-0">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
              </div>
              <div className="min-w-0">
                <h3
                  id="manager-forced-password-title"
                  className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 leading-tight"
                >
                  Geçici Şifrenizi Değiştiriniz
                </h3>
                <p className="text-[11.5px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Yurt Müdürü Güvenlik Doğrulaması
                </p>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mb-4 leading-relaxed">
              Hesabınıza geçici şifreniz ile giriş yaptınız. Güvenliğiniz için yönetici paneline devam etmeden önce lütfen yeni ve kalıcı bir şifre belirleyiniz.
            </p>

            {managerForcedError && (
              <div className="p-3 mb-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 text-xs font-semibold">
                {managerForcedError}
              </div>
            )}

            <form onSubmit={handleManagerForcedPasswordChange} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Yeni Şifre *
                </label>
                <input
                  type="password"
                  required
                  value={managerForcedNewPass}
                  onChange={(e) => setManagerForcedNewPass(e.target.value)}
                  placeholder="En az 6 karakter"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-hidden focus:border-[#0284C7] focus:ring-1 focus:ring-[#0284C7] min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  Yeni Şifre (Tekrar) *
                </label>
                <input
                  type="password"
                  required
                  value={managerForcedConfirmPass}
                  onChange={(e) => setManagerForcedConfirmPass(e.target.value)}
                  placeholder="Yeni şifrenizi tekrar giriniz"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm focus:outline-hidden focus:border-[#0284C7] focus:ring-1 focus:ring-[#0284C7] min-h-[44px]"
                />
              </div>

              <div className="pt-2 flex flex-col gap-2">
                <button
                  type="submit"
                  disabled={isManagerForcedUpdating}
                  className="w-full py-3 px-4 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] text-white font-bold text-sm shadow-xs transition-colors cursor-pointer text-center min-h-[44px] flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isManagerForcedUpdating ? "Kaydediliyor..." : "Yeni Şifremi Belirle ve Devam Et"}
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 font-semibold text-xs transition-colors cursor-pointer text-center min-h-[44px]"
                >
                  Oturumu Kapat
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
