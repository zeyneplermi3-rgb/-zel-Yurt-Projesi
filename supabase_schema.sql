-- ==============================================================================
-- ÖZEL YURT PROJESİ - SUPABASE GERÇEK ZAMANLI (REALTIME) VERİTABANI ŞEMASI
-- Bu SQL kodunu Supabase Dashboard > SQL Editor ekranına yapıştırıp "RUN" butonuna basınız.
-- ==============================================================================

-- 1. YURTLAR TABLOSU
CREATE TABLE IF NOT EXISTS public.yurtlar (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ad VARCHAR(255) NOT NULL,
    sehir VARCHAR(100) NOT NULL,
    ilce VARCHAR(100) NOT NULL,
    adres TEXT,
    kapasite INTEGER NOT NULL DEFAULT 100,
    mevcut_ogrenci INTEGER NOT NULL DEFAULT 0,
    yetkili_ad VARCHAR(150) NOT NULL,
    yetkili_tel VARCHAR(50) NOT NULL,
    yetkili_eposta VARCHAR(150) NOT NULL,
    durum VARCHAR(30) NOT NULL DEFAULT 'aktif', -- 'aktif', 'deneme', 'askida'
    yurt_turu VARCHAR(50) NOT NULL DEFAULT 'Kız Öğrenci Yurdu',
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. GÜVENLİK VE TABLO ERİŞİM POLİTİKALARI (RLS - ROW LEVEL SECURITY)
ALTER TABLE public.yurtlar ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "yurtlar_tum_erisim" ON public.yurtlar;
CREATE POLICY "yurtlar_tum_erisim" ON public.yurtlar FOR ALL USING (true) WITH CHECK (true);

-- 3. ÖĞRENCİLER TABLOSU
CREATE TABLE IF NOT EXISTS public.ogrenciler (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    yurt_id UUID REFERENCES public.yurtlar(id) ON DELETE CASCADE,
    ad_soyad VARCHAR(150) NOT NULL,
    telefon VARCHAR(30) NOT NULL,
    eposta VARCHAR(150),
    oda_no VARCHAR(20) NOT NULL,
    yatak_no VARCHAR(10) DEFAULT '1',
    veli_ad VARCHAR(150) NOT NULL,
    veli_tel VARCHAR(30) NOT NULL,
    kayit_tarihi DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 4. ODALAR TABLOSU
CREATE TABLE IF NOT EXISTS public.odalar (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    yurt_id UUID REFERENCES public.yurtlar(id) ON DELETE CASCADE,
    oda_no VARCHAR(20) NOT NULL,
    blok VARCHAR(20) DEFAULT 'A Blok',
    kat INTEGER DEFAULT 1,
    kapasite INTEGER DEFAULT 3,
    dolu_yatak INTEGER DEFAULT 0,
    oda_tipi VARCHAR(50) DEFAULT 'Standart Banyo & Balkonlu',
    durum VARCHAR(30) DEFAULT 'Aktif'
);

-- 5. ARIZA VE TEKNİK DESTEK TALEPLERİ
CREATE TABLE IF NOT EXISTS public.arizalar (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    yurt_id UUID REFERENCES public.yurtlar(id) ON DELETE CASCADE,
    oda_no VARCHAR(20) NOT NULL,
    baslik VARCHAR(200) NOT NULL,
    kategori VARCHAR(50) DEFAULT 'Tesisat', -- 'Tesisat', 'Elektrik', 'İnternet', 'Mobilya', 'Diğer'
    oncelik VARCHAR(20) DEFAULT 'Orta', -- 'Düşük', 'Orta', 'Acil'
    durum VARCHAR(30) DEFAULT 'Açık', -- 'Açık', 'İnceleniyor', 'Çözüldü'
    bildiren VARCHAR(150),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. DUYURULAR PANOSU
CREATE TABLE IF NOT EXISTS public.duyurular (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    yurt_id UUID REFERENCES public.yurtlar(id) ON DELETE CASCADE,
    baslik VARCHAR(255) NOT NULL,
    icerik TEXT NOT NULL,
    oncelik VARCHAR(20) DEFAULT 'Normal', -- 'Normal', 'Önemli', 'Acil'
    tarih DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- RLS & Realtime Genişletmeleri
ALTER TABLE public.ogrenciler ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.odalar ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arizalar ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duyurular ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ogrenciler_tum" ON public.ogrenciler;
DROP POLICY IF EXISTS "odalar_tum" ON public.odalar;
DROP POLICY IF EXISTS "arizalar_tum" ON public.arizalar;
DROP POLICY IF EXISTS "duyurular_tum" ON public.duyurular;

CREATE POLICY "ogrenciler_tum" ON public.ogrenciler FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "odalar_tum" ON public.odalar FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "arizalar_tum" ON public.arizalar FOR ALL USING (true) WITH CHECK (true);
CREATE POLICY "duyurular_tum" ON public.duyurular FOR ALL USING (true) WITH CHECK (true);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND tablename = 'yurtlar'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.yurtlar;
  END IF;

  ALTER PUBLICATION supabase_realtime ADD TABLE public.ogrenciler, public.odalar, public.arizalar, public.duyurular;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- 7. BİLDİRİM CİHAZ ANAHTARLARI (FIREBASE FCM PUSH TOKENS)
CREATE TABLE IF NOT EXISTS public.push_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    yurt_id UUID REFERENCES public.yurtlar(id) ON DELETE CASCADE,
    user_role VARCHAR(30) NOT NULL,
    user_identifier VARCHAR(255) NOT NULL,
    user_name VARCHAR(255),
    fcm_token TEXT NOT NULL UNIQUE,
    platform VARCHAR(30) DEFAULT 'web',
    is_active BOOLEAN NOT NULL DEFAULT true,
    preferences JSONB NOT NULL DEFAULT '{"menu": true, "announcements": true, "laundry_reminder": true, "laundry_finished": true, "laundry_booking": true, "maintenance": true}'::jsonb,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.push_tokens
    ADD COLUMN IF NOT EXISTS preferences JSONB NOT NULL DEFAULT '{"menu": true, "announcements": true, "laundry_reminder": true, "laundry_finished": true, "laundry_booking": true, "maintenance": true}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_push_tokens_yurt_role_active
    ON public.push_tokens (yurt_id, user_role, is_active);

CREATE INDEX IF NOT EXISTS idx_push_tokens_identifier
    ON public.push_tokens (user_identifier);

ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "push_tokens_tum" ON public.push_tokens;
CREATE POLICY "push_tokens_tum" ON public.push_tokens FOR ALL USING (true) WITH CHECK (true);

-- 8. MUTFAK STOK TAKİBİ (YAPAY ZEKA MENÜ VE MALİYET PLANLAYICI)
CREATE TABLE IF NOT EXISTS public.mutfak_stok (
    id TEXT PRIMARY KEY,
    yurt_id UUID REFERENCES public.yurtlar(id) ON DELETE CASCADE,
    malzeme_adi VARCHAR(150) NOT NULL,
    kategori VARCHAR(60) NOT NULL DEFAULT 'Diğer',
    miktar NUMERIC(10, 2) NOT NULL DEFAULT 0,
    birim VARCHAR(20) NOT NULL DEFAULT 'kg',
    kritik_esik NUMERIC(10, 2) NOT NULL DEFAULT 2,
    birim_fiyat NUMERIC(10, 2) NOT NULL DEFAULT 0,
    son_guncelleme TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mutfak_stok_yurt
    ON public.mutfak_stok (yurt_id);

ALTER TABLE public.mutfak_stok ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mutfak_stok_tum" ON public.mutfak_stok;
CREATE POLICY "mutfak_stok_tum" ON public.mutfak_stok FOR ALL USING (true) WITH CHECK (true);

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.mutfak_stok;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;
