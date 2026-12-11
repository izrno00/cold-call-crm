"use client"

import { RiComputerLine, RiMoonLine, RiSunLine } from "@remixicon/react"
import { useTheme } from "next-themes"

import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu"

const THEMES = [
  { value: "dark", label: "Dark", icon: RiMoonLine },
  { value: "light", label: "Light", icon: RiSunLine },
  { value: "system", label: "System", icon: RiComputerLine },
] as const

/** Dark / Light / System radio items, used in the header toggle and user menu. */
export function ThemeRadioItems() {
  const { theme, setTheme } = useTheme()

  return (
    <DropdownMenuRadioGroup
      value={theme ?? "dark"}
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
