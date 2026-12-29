-- ==============================================================================
-- YURTIFY - SUPABASE RLS SIKILASTIRMA MIGRASYONU (A01-03 REMEDIATION)
-- ==============================================================================
-- ONEMLI ON KOSUL:
-- Istemci tarafindaki tum veritabanı sorgulari Next.js sunucu API rotalarina
-- (/api/portal/data, /api/portal/mutate, /api/notifications/token) tasinmistir.
-- Bu SQL betigini Supabase SQL Editor'de calistirmadan ONCE asagidaki tek adimin
-- tamamlanmis olmasi gerekir; aksi halde sunucu rotalari anon anahtara duser:
--   1. Vercel Environment Variables ve .env.local ortamina
--      SUPABASE_SERVICE_ROLE_KEY eklenmelidir (Supabase Settings > API).
--
-- Asagidaki komutlar `anon` (genel tarayici) rolunun tablolara dogrudan
-- okuma/yazma yetkisini kaldirir; yalnizca `service_role` (sunucu) tam erisime
-- sahip olur.
-- ==============================================================================

-- 1. Acik (USING true) anonim politikalarini kaldir
DROP POLICY IF EXISTS "yurtlar_tum_erisim" ON public.yurtlar;
DROP POLICY IF EXISTS "ogrenciler_tum" ON public.ogrenciler;
DROP POLICY IF EXISTS "odalar_tum" ON public.odalar;
DROP POLICY IF EXISTS "arizalar_tum" ON public.arizalar;
DROP POLICY IF EXISTS "duyurular_tum" ON public.duyurular;
DROP POLICY IF EXISTS "push_tokens_tum" ON public.push_tokens;
DROP POLICY IF EXISTS "mutfak_stok_tum" ON public.mutfak_stok;
DROP POLICY IF EXISTS "camasirhane_randevular_tum" ON public.camasirhane_randevular;
DROP POLICY IF EXISTS "camasirhane_makineler_tum" ON public.camasirhane_makineler;
DROP POLICY IF EXISTS "yemekhane_menu_tum" ON public.yemekhane_menu;
DROP POLICY IF EXISTS "yemek_katilim_tum" ON public.yemek_katilim;
DROP POLICY IF EXISTS "arizalar_all" ON public.arizalar;
DROP POLICY IF EXISTS "camasirhane_makineler_all" ON public.camasirhane_makineler;
DROP POLICY IF EXISTS "camasirhane_randevular_all" ON public.camasirhane_randevular;
DROP POLICY IF EXISTS "duyurular_all" ON public.duyurular;
DROP POLICY IF EXISTS "odalar_all" ON public.odalar;
DROP POLICY IF EXISTS "ogrenciler_all" ON public.ogrenciler;
DROP POLICY IF EXISTS "yemek_katilim_all" ON public.yemek_katilim;
DROP POLICY IF EXISTS "yemekhane_menu_all" ON public.yemekhane_menu;

-- 2. Tum tablolarda RLS aktif oldugunu garanti et
ALTER TABLE public.yurtlar ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ogrenciler ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.odalar ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.arizalar ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duyurular ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mutfak_stok ENABLE ROW LEVEL SECURITY;

-- 3. Varsayilan olarak `anon` ve `authenticated` istemci rollerini engelle
-- (Tum veri erisimi Next.js sunucu API rotalari uzerinden service_role ile yapilir)
REVOKE ALL ON TABLE public.yurtlar FROM anon, authenticated;
REVOKE ALL ON TABLE public.ogrenciler FROM anon, authenticated;
REVOKE ALL ON TABLE public.odalar FROM anon, authenticated;
REVOKE ALL ON TABLE public.arizalar FROM anon, authenticated;
REVOKE ALL ON TABLE public.duyurular FROM anon, authenticated;
REVOKE ALL ON TABLE public.push_tokens FROM anon, authenticated;
REVOKE ALL ON TABLE public.mutfak_stok FROM anon, authenticated;

DO $$
BEGIN
  EXECUTE 'REVOKE ALL ON TABLE public.camasirhane_randevular FROM anon, authenticated';
  EXECUTE 'REVOKE ALL ON TABLE public.camasirhane_makineler FROM anon, authenticated';
  EXECUTE 'REVOKE ALL ON TABLE public.yemekhane_menu FROM anon, authenticated';
  EXECUTE 'REVOKE ALL ON TABLE public.yemek_katilim FROM anon, authenticated';
EXCEPTION WHEN undefined_table THEN
  NULL;
END $$;
