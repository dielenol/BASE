"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

const inputClassName =
  "h-11 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-base transition-colors outline-none sm:h-8 pointer-coarse:min-h-11 file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  if (type === "number" && shouldFormatNumberInput(props.max)) {
    return <FormattedNumberInput className={className} {...props} />
  }

  return (
    <input
      type={type}
      data-slot="input"
      className={cn(inputClassName, className)}
      {...props}
    />
  )
}

function shouldFormatNumberInput(max: React.ComponentProps<"input">["max"]) {
  if (max === undefined) return true
  const numericMax = Number(max)
  return !Number.isFinite(numericMax) || Math.abs(numericMax) >= 1_000
}

function FormattedNumberInput({
  className,
  defaultValue,
  disabled,
  form,
  inputMode,
  max,
  min,
  name,
  onChange,
  ref: forwardedRef,
  step,
  value,
  ...props
}: Omit<React.ComponentProps<"input">, "type">) {
  const allowsDecimal = step === "any" || (step !== undefined && !Number.isInteger(Number(step)))
  const allowsNegative = min === undefined || Number(min) < 0
  const initialValue = normalizeNumberValue(defaultValue, allowsDecimal, allowsNegative)
  const [internalValue, setInternalValue] = React.useState(initialValue)
  const controlled = value !== undefined
  const rawValue = controlled
    ? normalizeNumberValue(value, allowsDecimal, allowsNegative)
    : internalValue
  const displayValue = formatNumberValue(rawValue)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const setInputRef = React.useCallback((node: HTMLInputElement | null) => {
    inputRef.current = node
    if (typeof forwardedRef === "function") forwardedRef(node)
    else if (forwardedRef) forwardedRef.current = node
  }, [forwardedRef])

  React.useEffect(() => {
    if (controlled) return
    const currentForm = inputRef.current?.form
    if (!currentForm) return

    function resetValue() {
      setInternalValue(initialValue)
    }

    currentForm.addEventListener("reset", resetValue)
    return () => currentForm.removeEventListener("reset", resetValue)
  }, [controlled, initialValue])

  React.useEffect(() => {
    const currentInput = inputRef.current
    if (!currentInput) return
    currentInput.setCustomValidity(getNumberValidationMessage(rawValue, min, max, step, disabled))
  }, [disabled, max, min, rawValue, step])

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const currentInput = event.currentTarget
    const selectionStart = currentInput.selectionStart ?? currentInput.value.length
    const rawCaretPosition = normalizeNumberValue(
      currentInput.value.slice(0, selectionStart),
      allowsDecimal,
      allowsNegative,
    ).length
    const nextValue = normalizeNumberValue(currentInput.value, allowsDecimal, allowsNegative)
    const nextDisplayValue = formatNumberValue(nextValue)
    const nextCaretPosition = getFormattedCaretPosition(nextDisplayValue, rawCaretPosition)

    if (!controlled) setInternalValue(nextValue)
    currentInput.setCustomValidity(getNumberValidationMessage(nextValue, min, max, step, disabled))

    currentInput.value = nextValue
    onChange?.(event)
    currentInput.value = nextDisplayValue
    currentInput.setSelectionRange(nextCaretPosition, nextCaretPosition)
  }

  return (
    <>
      <input
        {...props}
        ref={setInputRef}
        type="text"
        inputMode={inputMode ?? (allowsDecimal ? "decimal" : "numeric")}
        data-slot="input"
        data-number-input
        disabled={disabled}
        form={form}
        value={displayValue}
        className={cn(inputClassName, className)}
        onChange={handleChange}
      />
      {name && (
        <input
          type="hidden"
          name={name}
          value={getSubmittableNumberValue(rawValue)}
          disabled={disabled}
          form={form}
          readOnly
        />
      )}
    </>
  )
}

function normalizeNumberValue(
  value: React.ComponentProps<"input">["value"] | React.ComponentProps<"input">["defaultValue"],
  allowsDecimal: boolean,
  allowsNegative: boolean,
) {
  const source = Array.isArray(value) ? value[0] : String(value ?? "")
  const withoutSeparators = source.replaceAll(",", "")
  const negative = allowsNegative && withoutSeparators.trimStart().startsWith("-")
  const unsigned = withoutSeparators.replaceAll("-", "")
  const decimalIndex = allowsDecimal ? unsigned.indexOf(".") : -1
  const integerSource = decimalIndex >= 0 ? unsigned.slice(0, decimalIndex) : unsigned
  const fractionSource = decimalIndex >= 0 ? unsigned.slice(decimalIndex + 1) : ""
  const integer = integerSource.replace(/\D/g, "").replace(/^0+(?=\d)/, "")
  const fraction = fractionSource.replace(/\D/g, "")
  const normalizedInteger = decimalIndex >= 0 && !integer ? "0" : integer
  const decimal = decimalIndex >= 0 ? `.${fraction}` : ""
  return `${negative ? "-" : ""}${normalizedInteger}${decimal}`
}

function formatNumberValue(value: string) {
  if (!value || value === "-") return value
  const negative = value.startsWith("-")
  const unsigned = negative ? value.slice(1) : value
  const decimalIndex = unsigned.indexOf(".")
  const integer = decimalIndex >= 0 ? unsigned.slice(0, decimalIndex) : unsigned
  const fraction = decimalIndex >= 0 ? unsigned.slice(decimalIndex) : ""
  const formattedInteger = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
  return `${negative ? "-" : ""}${formattedInteger}${fraction}`
}

function getSubmittableNumberValue(value: string) {
  return value && value !== "-" && Number.isFinite(Number(value)) ? value : ""
}

function getFormattedCaretPosition(formattedValue: string, rawPosition: number) {
  if (rawPosition <= 0) return 0
  let rawCharacterCount = 0
  for (let index = 0; index < formattedValue.length; index += 1) {
    if (formattedValue[index] !== ",") rawCharacterCount += 1
    if (rawCharacterCount === rawPosition) return index + 1
  }
  return formattedValue.length
}

function getNumberValidationMessage(
  value: string,
  min: React.ComponentProps<"input">["min"],
  max: React.ComponentProps<"input">["max"],
  step: React.ComponentProps<"input">["step"],
  disabled: boolean | undefined,
) {
  if (disabled || value === "") return ""
  const numericValue = Number(value)
  if (!Number.isFinite(numericValue)) return "숫자를 입력해주세요."
  if (min !== undefined && numericValue < Number(min)) return `${min} 이상 입력해주세요.`
  if (max !== undefined && numericValue > Number(max)) return `${max} 이하로 입력해주세요.`
  if (step === "any") return ""

  const numericStep = Number(step ?? 1)
  const stepBase = min === undefined ? 0 : Number(min)
  if (numericStep > 0) {
    const stepDifference = Math.abs((numericValue - stepBase) / numericStep)
    if (Math.abs(stepDifference - Math.round(stepDifference)) > 1e-9) {
      return `${numericStep} 단위로 입력해주세요.`
    }
  }
  return ""
}

export { Input }
