"use client";

import { ReactNode, useMemo } from "react";
import { base } from "wagmi/chains";
import { OnchainKitProvider } from "@coinbase/onchainkit";
import { Attribution } from "ox/erc8021";
import "@coinbase/onchainkit/styles.css";

const BUILDER_CODE =
  process.env.NEXT_PUBLIC_BUILDER_CODE ?? "bc_bbuar1y1";

export const BUILDER_DATA_SUFFIX = Attribution.toDataSuffix({
  codes: [BUILDER_CODE],
});

export function RootProvider({ children }: { children: ReactNode }) {
  const config = useMemo(
    () => ({
      appearance: {
        mode: "auto" as const,
      },
      wallet: {
        display: "modal" as const,
        preference: "all" as const,
      },
      dataSuffix: BUILDER_DATA_SUFFIX,
    }),
    []
  );

  return (
    <OnchainKitProvider
      apiKey={process.env.NEXT_PUBLIC_ONCHAINKIT_API_KEY}
      chain={base}
      config={config}
    >
      {children}
    </OnchainKitProvider>
  );
}