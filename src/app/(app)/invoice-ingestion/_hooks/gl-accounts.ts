"use client";

import * as React from "react";
import { createClient } from "@/utils/supabase/client";

export type GlAccount = {
  code: string;
  name: string;
};

export function useGlAccounts() {
  const supabase = React.useMemo(() => createClient(), []);
  const [items, setItems] = React.useState<GlAccount[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;

    async function run() {
      setLoading(true);
      setError(null);

      const res = await supabase
        .from("v2_gl_accounts")
        .select("gl_account_code, gl_account_name")
        .limit(2000);

      if (cancelled) return;

      if (res.error) {
        setItems([]);
        setLoading(false);
        setError(res.error.message);
        return;
      }

      const mapped = (res.data ?? [])
        .map((row) => ({
          code: String(row.gl_account_code ?? "").trim(),
          name: String(row.gl_account_name ?? "").trim(),
        }))
        .filter((row) => row.code.length > 0 && row.name.length > 0);

      setItems(mapped);
      setLoading(false);
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  return { items, loading, error };
}
