"use client"

import { RiMoonLine, RiSunLine } from "@remixicon/react"
import { useTheme } from "next-themes"

import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu"

const THEMES = [
  { value: "dark", label: "Dark", icon: RiMoonLine },
  { value: "light", label: "Light", icon: RiSunLine },
] as const

/** Dark / Light radio items, used in the user menu. */
export function ThemeRadioItems() {
  const { resolvedTheme, setTheme } = useTheme()

  return (
    <DropdownMenuRadioGroup
      value={resolvedTheme ?? "dark"}
      onValueChange={(value) => setTheme(String(value))}
    >
      {THEMES.map(({ value, label, icon: Icon }) => (
        <DropdownMenuRadioItem key={value} value={value} closeOnClick>
          <Icon aria-hidden />
          {label}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  )
}
