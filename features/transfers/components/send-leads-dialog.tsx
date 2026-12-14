"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useEffect, useId, useState, useTransition } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"

import { ResponsiveDialog } from "@/components/responsive-dialog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox"
import { DialogFooter } from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import {
  dueWarning,
  leadsText,
  leftOutTexts,
  openDealsWarning,
  sendTitle,
  sentText,
} from "@/lib/transfers/summary"

import { getSendOptions, sendLeads, type SendOptions } from "../actions"
import { sendFormSchema, TRANSFER_NOTE_MAX, type SendFormValues, type SendTarget } from "../schemas"

/** What to send, with the name of the list or of the one lead. */
export type LeadsToSend = SendTarget & { name?: string }

function titleOf(leads: LeadsToSend): string {
  if (leads.name !== undefined) return sendTitle({ name: leads.name })
  return sendTitle({ count: "leadIds" in leads ? leads.leadIds.length : 0 })
}

/**
 * Sends a list, selected leads or one lead to another user (PRD §8). Who can get
 * them and what would be sent are loaded each time it opens.
 */
export function SendLeadsDialog({
  leads,
  onOpenChange,
  onSent,
}: {
  /** What to send; the dialog is open while this is set. Keep it in state. */
  leads: LeadsToSend | null
  onOpenChange: (open: boolean) => void
  onSent?: (leads: LeadsToSend) => void
}) {
  const [sending, startSending] = useTransition()
  // The title stays while the dialog closes, after `leads` went back to null.
  const [shown, setShown] = useState(leads)
  if (leads && leads !== shown) setShown(leads)

  return (
    <ResponsiveDialog
      open={leads !== null}
      onOpenChange={(open) => !sending && onOpenChange(open)}
      title={<span className="break-words">{shown && titleOf(shown)}</span>}
      description={
        shown && "leadIds" in shown && shown.leadIds.length === 1
          ? "The lead stays with you, locked, until the receiver accepts it."
          : "The leads stay with you, locked, until the receiver accepts them."
      }
      className="sm:max-w-lg"
    >
      {leads && (
        <SendLeadsContent
          leads={leads}
          sending={sending}
          startSending={startSending}
          onClose={() => onOpenChange(false)}
          onSent={() => {
            onOpenChange(false)
            onSent?.(leads)
          }}
        />
      )}
    </ResponsiveDialog>
  )
}

type ContentProps = {
  leads: LeadsToSend
  sending: boolean
  startSending: React.TransitionStartFunction
  onClose: () => void
  onSent: () => void
}

/** The target without the name, as the actions expect it. */
function targetOf(leads: LeadsToSend): SendTarget {
  return "listId" in leads ? { listId: leads.listId } : { leadIds: leads.leadIds }
}

function SendLeadsContent(props: ContentProps) {
  const { leads, onClose } = props
  const [options, setOptions] = useState<SendOptions | { error: string } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    getSendOptions(targetOf(leads))
      .then((result) => {
        if (!cancelled) setOptions(result.ok ? result.data : { error: result.error })
      })
      .catch(() => {
        if (!cancelled) setOptions({ error: "Couldn't load the details. Try again." })
      })
    return () => {
      cancelled = true
    }
  }, [leads, attempt])

  if (options === null) return <ContentSkeleton />

  if ("error" in options || options.receivers.length === 0) {
    return (
      <>
        <p className="text-sm text-muted-foreground">
          {"error" in options
            ? options.error
            : "There is nobody to send leads to yet. Other users show up here once they have joined."}
        </p>
        <DialogFooter>
          {"error" in options && (
            <Button
              onClick={() => {
                setOptions(null)
                setAttempt((n) => n + 1)
              }}
            >
              Try again
            </Button>
          )}
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </>
    )
  }

  return <SendLeadsForm {...props} options={options} />
}

function ContentSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-busy aria-label="Loading">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-9 w-full" />
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-20 w-full" />
      <Skeleton className="h-9 w-full sm:w-40 sm:self-end" />
    </div>
  )
}

function SendLeadsForm({
  leads,
  options: { receivers, preview, senderIsAdmin },
  sending,
  startSending,
  onClose,
  onSent,
}: ContentProps & { options: SendOptions }) {
  const id = useId()
  const [formError, setFormError] = useState<string | null>(null)
  const { control, handleSubmit, setError } = useForm<SendFormValues>({
    resolver: zodResolver(sendFormSchema),
    defaultValues: { toUser: receivers.length === 1 ? receivers[0].id : "", note: "" },
  })
  const toUser = useWatch({ control, name: "toUser" })
  const usernames = new Map(receivers.map((receiver) => [receiver.id, receiver.username]))
  const receiver = receivers.find((r) => r.id === toUser) ?? null

  const leftOut = leftOutTexts(preview)
  const warnings = [
    openDealsWarning(preview, { senderIsAdmin, receiver }),
    dueWarning(preview.due, receiver),
  ].filter((warning) => warning !== null)

  const submit = handleSubmit((values) => {
    setFormError(null)
    startSending(async () => {
      try {
        const result = await sendLeads(targetOf(leads), values)
        if (result.ok) {
          toast.success(sentText(result.data.leadCount, usernames.get(values.toUser) ?? "the receiver"))
          onSent()
        } else if (result.field === "toUser" || result.field === "note") {
          setError(result.field, { message: result.error })
        } else {
          setFormError(result.error)
        }
      } catch {
        setFormError("Couldn't send the leads. Try again.")
      }
    })
  })

  return (
    <form onSubmit={submit} noValidate className="contents">
      <FieldGroup className="gap-4">
        <Controller
          name="toUser"
          control={control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${id}-to`}>Send to</FieldLabel>
              <Combobox
                items={receivers.map((r) => r.id)}
                value={field.value || null}
                onValueChange={(next) => field.onChange(next ?? "")}
                itemToStringLabel={(userId) => usernames.get(userId) ?? ""}
                disabled={sending}
              >
                <ComboboxInput
                  id={`${id}-to`}
                  ref={field.ref}
                  onBlur={field.onBlur}
                  placeholder="Search usernames"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={fieldState.invalid}
                  className="w-full"
                />
                <ComboboxContent>
                  <ComboboxEmpty>No user with this name.</ComboboxEmpty>
                  <ComboboxList>
                    {(userId: string) => (
                      <ComboboxItem key={userId} value={userId}>
                        {usernames.get(userId)}
                      </ComboboxItem>
                    )}
                  </ComboboxList>
                </ComboboxContent>
              </Combobox>
              {fieldState.error && <FieldError errors={[fieldState.error]} />}
            </Field>
          )}
        />
        <Controller
          name="note"
          control={control}
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor={`${id}-note`}>Note (optional)</FieldLabel>
              <Textarea
                {...field}
                id={`${id}-note`}
                rows={3}
                maxLength={TRANSFER_NOTE_MAX}
                className="max-h-48 min-h-20"
                disabled={sending}
                aria-invalid={fieldState.invalid}
              />
              {fieldState.error ? (
                <FieldError errors={[fieldState.error]} />
              ) : (
                <FieldDescription>
                  {receiver?.username ?? "The receiver"} sees this before accepting.
                </FieldDescription>
              )}
            </Field>
          )}
        />
      </FieldGroup>

      {(leftOut.length > 0 || warnings.length > 0) && (
        <div className="flex flex-col gap-3">
          {leftOut.length > 0 && (
            <p className="text-sm text-muted-foreground">{leftOut.join(" ")}</p>
          )}
          {warnings.map(({ title, text }) => (
            <Alert key={title}>
              <AlertTitle>{title}</AlertTitle>
              <AlertDescription>{text}</AlertDescription>
            </Alert>
          ))}
        </div>
      )}
      {formError && <FieldError role="alert">{formError}</FieldError>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={sending}>
          Cancel
        </Button>
        <Button type="submit" disabled={sending || preview.sendable === 0}>
          {sending && <Spinner data-icon="inline-start" />}
          {`Send ${leadsText(preview.sendable)}`}
        </Button>
      </DialogFooter>
    </form>
  )
}
