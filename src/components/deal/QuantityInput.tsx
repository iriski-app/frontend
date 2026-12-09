import { MAX_QUANTITY, normalizeQuantityInput } from '../../utils/quantity'

interface QuantityInputProps {
  id: string
  value: string
  onChange: (value: string) => void
  labelSuffix?: string
  disabled?: boolean
  invalid?: boolean
  describedBy?: string
  placeholder?: string
  onTouch?: () => void
}

export default function QuantityInput({
  id,
  value,
  onChange,
  labelSuffix = 'бумаг',
  disabled = false,
  invalid,
  describedBy,
  placeholder,
  onTouch,
}: QuantityInputProps) {
  function step(delta: number) {
    const current = Number(value)
    const next = Number.isSafeInteger(current)
      ? Math.min(MAX_QUANTITY, Math.max(1, current + delta))
      : 1
    onChange(String(next))
    onTouch?.()
  }

  return (
    <div className="deal-form__stepper">
      <button
        type="button"
        className="deal-form__stepper-button"
        aria-label={`Уменьшить количество ${labelSuffix}`}
        disabled={disabled || value === '1'}
        onClick={() => step(-1)}
      >
        −
      </button>
      <input
        id={id}
        name="quantity"
        inputMode="numeric"
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        onChange={(event) => {
          const next = event.target.value
          if (/^\d*$/.test(next)) onChange(normalizeQuantityInput(next))
        }}
        onBlur={onTouch}
      />
      <button
        type="button"
        className="deal-form__stepper-button"
        aria-label={`Увеличить количество ${labelSuffix}`}
        disabled={disabled || value === String(MAX_QUANTITY)}
        onClick={() => step(1)}
      >
        +
      </button>
    </div>
  )
}
