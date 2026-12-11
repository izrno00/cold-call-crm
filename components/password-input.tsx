"use client"

import { RiEyeLine, RiEyeOffLine } from "@remixicon/react"
import { useState } from "react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"

/** Password field with a show/hide toggle. Takes the same props as Input. */
export function PasswordInput(
  props: Omit<React.ComponentProps<typeof InputGroupInput>, "type">
) {
  const [visible, setVisible] = useState(false)

  return (
    <InputGroup>
      <InputGroupInput {...props} type={visible ? "text" : "password"} />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-xs"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          onClick={() => setVisible((v) => !v)}
        >
          {visible ? <RiEyeOffLine aria-hidden /> : <RiEyeLine aria-hidden />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}
