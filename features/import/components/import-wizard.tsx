"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { RiArrowLeftLine, RiFileTextLine, RiUploadCloud2Line } from "@remixicon/react"
import Link from "next/link"
import { useEffect, useMemo, useRef, useState, useTransition } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  analyzeRows,
  applyTeamMatches,
  canImport,
  countImport,
  duplicateLookupKeys,
  resolveImport,
  type AnalyzedRow,
  type DuplicateKeyMatch,
  type RowDecision,
} from "@/lib/csv/import-plan"
import { MAX_ROWS, readCsvFile, type CsvReadError } from "@/lib/csv/read"
import { cn } from "@/lib/utils"
import { LIST_NAME_MAX } from "@/features/lists/schemas"

import { checkDuplicates, importLeads } from "../actions"
import { destinationSchema, type DestinationInput } from "../schemas"
import { PreviewTable } from "./preview-table"
import { DownloadTemplateButton } from "./download-template-button"

export type ImportListOption = { id: string; name: string; leadCount: number }

type ParsedFile = { name: string; rows: AnalyzedRow[] }

type DuplicateCheck =
  | { status: "checking" }
  | { status: "done"; matches: DuplicateKeyMatch[] }
  | { status: "error"; error: string }

const number = new Intl.NumberFormat("en-GB")

function readErrorMessage(error: CsvReadError): string {
  switch (error.kind) {
    case "too_large":
      return `This file is ${(error.bytes / 1024 / 1024).toFixed(1)} MB. The limit is 5 MB.`
    case "too_many_rows":
      return `This file has ${number.format(error.rows)} rows. The limit is ${number.format(MAX_ROWS)} per file, so split it into smaller files.`
    case "missing_columns":
      return `Missing columns: ${error.columns.join(", ")}. Use an Outscraper export or the CallScan template.`
    case "empty":
      return "This file has no rows."
    case "unreadable":
      return "This file can't be read as CSV. In Excel, save it as “CSV UTF-8” and try again."
  }
}

/** "osijek-salons.csv" → "osijek-salons", capped to a valid list name. */
function listNameFromFile(fileName: string) {
  const base = fileName.replace(/\.[^.]+$/, "").trim() || fileName
  return base.slice(0, LIST_NAME_MAX)
}

export function ImportWizard({
  lists,
  initialListId,
  username,
}: {
  lists: ImportListOption[]
  initialListId?: string
  username: string
}) {
  const [step, setStep] = useState<"file" | "preview">("file")
  const [file, setFile] = useState<ParsedFile | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [dupCheck, setDupCheck] = useState<DuplicateCheck | null>(null)
  const [toggles, setToggles] = useState<Map<number, boolean>>(new Map())
  const [importError, setImportError] = useState<string | null>(null)
  const [importing, startImport] = useTransition()
  const checkId = useRef(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const form = useForm<DestinationInput>({
    resolver: zodResolver(destinationSchema),
    defaultValues: initialListId
      ? { mode: "existing", name: "", listId: initialListId }
      : { mode: "new", name: "", listId: "" },
  })
  const mode = useWatch({ control: form.control, name: "mode" })

  // Ask before leaving (reload, close tab) once a file is loaded.
  useEffect(() => {
    if (!file) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => window.removeEventListener("beforeunload", onBeforeUnload)
  }, [file])

  function runDuplicateCheck(rows: AnalyzedRow[]) {
    const id = ++checkId.current
    setDupCheck({ status: "checking" })
    checkDuplicates(duplicateLookupKeys(rows))
      .then((result) => {
        if (id !== checkId.current) return
        setDupCheck(
          result.ok
            ? { status: "done", matches: result.data }
            : { status: "error", error: result.error }
        )
      })
      .catch(() => {
        if (id !== checkId.current) return
        setDupCheck({ status: "error", error: "Couldn't check for duplicates. Try again." })
      })
  }

  async function onFile(selected: File | undefined) {
    if (!selected) return
    setFileError(null)
    setImportError(null)
    if (!/\.(csv|txt)$/i.test(selected.name)) {
      setFile(null)
      setFileError("Choose a .csv file (an Outscraper export or the CallScan template).")
      return
    }
    setReading(true)
    try {
      const result = readCsvFile(new Uint8Array(await selected.arrayBuffer()))
      if (!result.ok) {
        setFile(null)
        checkId.current++
        setDupCheck(null)
        setFileError(readErrorMessage(result.error))
        return
      }
      const rows = analyzeRows(result.rows)
      setFile({ name: selected.name, rows })
      setToggles(new Map())
      if (!form.getFieldState("name").isDirty) {
        form.setValue("name", listNameFromFile(selected.name))
      }
      runDuplicateCheck(rows)
    } catch {
      setFile(null)
      setFileError("This file can't be read. Try again.")
    } finally {
      setReading(false)
      if (inputRef.current) inputRef.current.value = ""
    }
  }

  const rows = useMemo(() => {
    if (!file) return []
    return dupCheck?.status === "done"
      ? applyTeamMatches(file.rows, dupCheck.matches)
      : file.rows
  }, [file, dupCheck])

  const isIncluded = (row: AnalyzedRow) =>
    canImport(row) && (toggles.get(row.rowNumber) ?? row.auto === null)

  const decisions = useMemo(() => {
    const map = new Map<number, RowDecision>()
    for (const row of rows) {
      const include =
        canImport(row) && (toggles.get(row.rowNumber) ?? row.auto === null)
      map.set(row.rowNumber, { include, override: include && row.auto !== null })
    }
    return map
  }, [rows, toggles])

  const counts = useMemo(
    () => countImport(rows.length, resolveImport(rows, decisions)),
    [rows, decisions]
  )

  function onToggle(rowNumbers: number[], include: boolean) {
    setToggles((prev) => {
      const next = new Map(prev)
      for (const n of rowNumbers) next.set(n, include)
      return next
    })
  }

  function onPreview() {
    if (!file) {
      setFileError("Choose a CSV file first.")
      return
    }
    setImportError(null)
    setStep("preview")
  }

  function onImport() {
    if (!file) return
    const destination = form.getValues()
    setImportError(null)
    startImport(async () => {
      const result = await importLeads({
        target:
          destination.mode === "new"
            ? { mode: "new", name: destination.name }
            : { mode: "existing", listId: destination.listId },
        fileName: file.name,
        rows: rows.map((row) => ({
          rowNumber: row.rowNumber,
          data: row.data,
          ...decisions.get(row.rowNumber)!,
        })),
      })
      // On success the action redirects to the list.
      if (result && !result.ok) {
        setImportError(result.error)
        toast.error(result.error)
      }
    })
  }

  const listItems = lists.map((l) => ({ value: l.id, label: l.name }))
  const destinationLabel =
    mode === "new"
      ? `New list: ${form.getValues("name")}`
      : `Into: ${lists.find((l) => l.id === form.getValues("listId"))?.name ?? "list"}`

  if (step === "preview" && file) {
    const toImportTab = rows.filter((r) => r.auto === null)
    const skippedTab = rows.filter((r) => r.auto !== null)
    const checking = dupCheck?.status === "checking"

    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <RiFileTextLine aria-hidden className="size-4" />
            <span className="min-w-0 truncate">{file.name}</span>
            <span aria-hidden>·</span>
            <span className="min-w-0 truncate">{destinationLabel}</span>
          </p>
          <p className="font-medium" aria-live="polite">
            {summaryLine(counts)}
          </p>
          {checking && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner className="size-3.5" aria-hidden /> Checking the team’s lists for
              duplicates…
            </p>
          )}
          {dupCheck?.status === "error" && (
            <p className="flex flex-wrap items-center gap-2 text-sm text-destructive">
              {dupCheck.error}
              <Button size="xs" variant="outline" onClick={() => runDuplicateCheck(file.rows)}>
                Retry
              </Button>
            </p>
          )}
        </div>

        <Tabs defaultValue="import">
          <TabsList>
            <TabsTrigger value="import">To import ({toImportTab.length})</TabsTrigger>
            <TabsTrigger value="skipped">Skipped ({skippedTab.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="import">
            <PreviewTable
              rows={toImportTab}
              isIncluded={isIncluded}
              onToggle={onToggle}
              showReason={false}
              checking={checking}
              username={username}
              emptyText="Every row is skipped. Tick rows in Skipped to import them anyway."
            />
          </TabsContent>
          <TabsContent value="skipped">
            <p className="mb-3 text-sm text-muted-foreground">
              Tick a row to import it anyway.
            </p>
            <PreviewTable
              rows={skippedTab}
              isIncluded={isIncluded}
              onToggle={onToggle}
              showReason
              checking={checking}
              username={username}
              emptyText="No rows are skipped."
            />
          </TabsContent>
        </Tabs>

        {importError && (
          <p role="alert" className="text-sm text-destructive">
            {importError}
          </p>
        )}

        <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center justify-end gap-2 bg-background/95 px-1 py-3 backdrop-blur">
          <Button variant="outline" onClick={() => setStep("file")} disabled={importing}>
            <RiArrowLeftLine aria-hidden data-icon="inline-start" />
            Back
          </Button>
          <Button
            onClick={onImport}
            disabled={importing || checking || dupCheck?.status === "error" || counts.toImport === 0}
          >
            {importing && <Spinner aria-hidden data-icon="inline-start" />}
            {importing
              ? "Importing…"
              : `Import ${number.format(counts.toImport)} ${counts.toImport === 1 ? "lead" : "leads"}`}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={form.handleSubmit(onPreview)} noValidate className="max-w-2xl">
      <FieldGroup>
        <Field data-invalid={!!fileError}>
          <FieldLabel htmlFor="import-file">CSV file</FieldLabel>
          <label
            htmlFor="import-file"
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              void onFile(e.dataTransfer.files[0])
            }}
            className={cn(
              "flex cursor-pointer flex-col items-center gap-2 rounded-3xl border border-dashed p-8 text-center transition-colors hover:bg-muted/50 has-focus-visible:ring-3 has-focus-visible:ring-ring/30",
              dragging && "border-primary bg-muted/50",
              fileError && "border-destructive"
            )}
          >
            {reading ? (
              <Spinner className="size-6 text-muted-foreground" aria-label="Reading the file" />
            ) : (
              <RiUploadCloud2Line aria-hidden className="size-6 text-muted-foreground" />
            )}
            {file ? (
              <>
                <span className="font-medium break-all">{file.name}</span>
                <span className="text-sm text-muted-foreground">
                  {number.format(file.rows.length)} rows · Drop or choose another file to
                  replace it
                </span>
              </>
            ) : (
              <>
                <span className="font-medium">Drop a CSV file here, or choose one</span>
                <span className="text-sm text-muted-foreground">
                  An Outscraper export or the CallScan template. Up to{" "}
                  {number.format(MAX_ROWS)} rows and 5 MB.
                </span>
              </>
            )}
            <input
              ref={inputRef}
              id="import-file"
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
          </label>
          {fileError && <FieldError>{fileError}</FieldError>}
          {/* Wrapped: Field stretches its direct children to full width. */}
          <div>
            <DownloadTemplateButton
              variant="link"
              size="sm"
              label="Download blank template"
              className="px-0"
            />
          </div>
        </Field>

        <Controller
          name="mode"
          control={form.control}
          render={({ field }) => (
            <FieldSet>
              <FieldLegend variant="label">Import into</FieldLegend>
              <RadioGroup
                value={field.value}
                onValueChange={(value) => {
                  field.onChange(value)
                  form.clearErrors()
                }}
                className="flex flex-wrap gap-6"
              >
                <Field orientation="horizontal" className="w-auto">
                  <RadioGroupItem value="new" id="import-mode-new" />
                  <FieldLabel htmlFor="import-mode-new" className="font-normal">
                    New list
                  </FieldLabel>
                </Field>
                <Field
                  orientation="horizontal"
                  className="w-auto"
                  data-disabled={lists.length === 0 || undefined}
                >
                  <RadioGroupItem
                    value="existing"
                    id="import-mode-existing"
                    disabled={lists.length === 0}
                  />
                  <FieldLabel htmlFor="import-mode-existing" className="font-normal">
                    Existing list
                  </FieldLabel>
                </Field>
              </RadioGroup>
            </FieldSet>
          )}
        />

        {mode === "new" ? (
          <Controller
            name="name"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="import-list-name">List name</FieldLabel>
                <Input
                  {...field}
                  id="import-list-name"
                  autoComplete="off"
                  maxLength={LIST_NAME_MAX}
                  placeholder="e.g. Osijek salons"
                  aria-invalid={fieldState.invalid}
                />
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />
        ) : (
          <Controller
            name="listId"
            control={form.control}
            render={({ field, fieldState }) => (
              <Field data-invalid={fieldState.invalid}>
                <FieldLabel htmlFor="import-list-id">List</FieldLabel>
                <Select
                  items={listItems}
                  value={field.value || null}
                  onValueChange={(value) => field.onChange(value ?? "")}
                >
                  <SelectTrigger
                    id="import-list-id"
                    className="w-full sm:w-80"
                    aria-invalid={fieldState.invalid}
                  >
                    <SelectValue placeholder="Choose a list" />
                  </SelectTrigger>
                  <SelectContent>
                    {lists.map((list) => (
                      <SelectItem key={list.id} value={list.id}>
                        {list.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>
                  The new leads are added to this list.
                </FieldDescription>
                {fieldState.invalid && <FieldError errors={[fieldState.error]} />}
              </Field>
            )}
          />
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={reading}>
            Preview
          </Button>
          <Button variant="outline" render={<Link href="/lists" />} nativeButton={false}>
            Cancel
          </Button>
        </div>
      </FieldGroup>
    </form>
  )
}

/** "61 rows · 58 to import · 1 duplicate · 2 closed". */
function summaryLine(counts: ReturnType<typeof countImport>) {
  const parts = [
    `${number.format(counts.total)} rows`,
    `${number.format(counts.toImport)} to import`,
  ]
  const add = (n: number, one: string, many = one) => {
    if (n > 0) parts.push(`${number.format(n)} ${n === 1 ? one : many}`)
  }
  add(counts.duplicate, "duplicate", "duplicates")
  add(counts.closed, "closed")
  add(counts.noPhone, "no phone")
  add(counts.noName, "no name")
  add(counts.unticked, "unticked")
  return parts.join(" · ")
}
