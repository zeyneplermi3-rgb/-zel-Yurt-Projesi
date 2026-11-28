import { createBrowserClient } from "@supabase/ssr";

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://pbqiumuzvzlhkbfvlybq.supabase.co";
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBicWl1bXV6dnpsaGtiZnZseWJxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIyMzU5NzYsImV4cCI6MjEwNzgxMTk3Nn0.2WcRI1qiG2ZU6roq02oyi88i1RT0ACt1tWTynMDDBsg";

export function createClient() {
  if (!supabaseUrl || !supabaseAnonKey) {
    console.warn(
      "Supabase URL veya Anon Key eksik. Lütfen .env.local dosyanıza NEXT_PUBLIC_SUPABASE_URL ve NEXT_PUBLIC_SUPABASE_ANON_KEY değerlerini ekleyin."
    );
  }

  return createBrowserClient(supabaseUrl, supabaseAnonKey);
}
