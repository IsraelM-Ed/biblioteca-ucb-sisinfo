import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabaseConfigured = Boolean(
  url && anonKey && !url.includes('tu-proyecto') && !anonKey.includes('tu-clave'),
)

export const supabase = supabaseConfigured ? createClient(url, anonKey) : null
