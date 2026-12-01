export const defaultDailyMenu = {
  gorunumModu: "birlikte" as "tek" | "birlikte",
  aktifOgun: "kahvalti" as "kahvalti" | "aksam",
  kaloriGoster: true,
  gunTipi: "haftaici" as "haftaici" | "haftasonu" | "ozelgun",
  saatler: {
    haftaici: { kahvalti: "07:30 - 10:00", aksam: "18:00 - 20:30" },
    haftasonu: { kahvalti: "08:30 - 11:30", aksam: "18:30 - 21:00" },
    ozelgun: { kahvalti: "09:00 - 12:00", aksam: "19:00 - 21:30" },
  },
  kahvalti: "",
  kahvaltiSaat: "07:30 - 10:00",
  kahvaltiKalori: "",
  aksam: "",
  aksamSaat: "18:00 - 20:30",
  aksamKalori: "",
  tarih: "",
};
