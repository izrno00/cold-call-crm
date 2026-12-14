"use client"

import { useState } from "react"

import { useTransientState } from "@/hooks/use-transient-open"

import type { SaleRow } from "../queries"
import { SalePanel } from "./sale-panel"
import { SalesTable } from "./sales-table"

/** One page of sales with the side panel that opens from them, to edit, pay or cancel one. */
export function SalesList({
  sales,
  userId,
  timezone,
  showSeller,
  empty,
  children,
}: {
  sales: readonly SaleRow[]
  /** The admin, whose own sales say "You". */
  userId: string
  timezone: string
  /** Off when all of them are one person's. */
  showSeller?: boolean
  /** Shown instead of the table when there are no sales. */
  empty: React.ReactNode
  /** Under the table: the page links. */
  children?: React.ReactNode
}) {
  // The panel closes when the page is hidden (guides/preserving-ui-state.md).
  const [openId, setOpenId] = useTransientState<string | null>(null)
  const opened = sales.find((sale) => sale.id === openId) ?? null
  // It has left the page: it was cancelled, or moved to another month. Without
  // this, the panel would open again on a page that has the sale.
  if (openId !== null && !opened) setOpenId(null)
  // The text stays while the panel slides out.
  const [shown, setShown] = useState<SaleRow | null>(null)
  if (opened && opened !== shown) setShown(opened)

  return (
    <>
      {sales.length === 0 ? (
        empty
      ) : (
        <>
          <SalesTable
            sales={sales}
            userId={userId}
            showSeller={showSeller}
            onOpen={(sale) => setOpenId(sale.id)}
          />
          {children}
        </>
      )}
      {/* Also without sales: it slides out after the last one was cancelled. */}
      <SalePanel
        sale={opened ?? shown}
        open={opened !== null}
        userId={userId}
        timezone={timezone}
        onClose={() => setOpenId(null)}
      />
    </>
  )
}
