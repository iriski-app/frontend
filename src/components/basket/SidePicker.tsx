import { useEffect, useId, useRef, useState } from 'react'
import type { DealSide } from '../../types/deal'

export default function SidePicker({
  value,
  onChange,
  disabled = false,
}: {
  value: DealSide
  onChange: (value: DealSide) => void
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    function closeOnOutside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false)
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', closeOnOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  return (
    <div className="basket-side-picker" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="basket-side-picker__trigger"
        aria-label="Направление сделки"
        aria-expanded={open}
        aria-controls={id}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        {value === 'buy' ? 'Покупка' : 'Продажа'}
        <span aria-hidden="true" className="basket-side-picker__arrow" />
      </button>
      {open && (
        <div id={id} className="basket-side-picker__menu">
          {(['buy', 'sell'] as const).map((option) => (
            <button
              key={option}
              type="button"
              className={
                option === value
                  ? 'basket-side-picker__option basket-side-picker__option--selected'
                  : 'basket-side-picker__option'
              }
              aria-pressed={option === value}
              onClick={() => {
                onChange(option)
                setOpen(false)
                trigger.current?.focus()
              }}
            >
              {option === 'buy' ? 'Покупка' : 'Продажа'}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
