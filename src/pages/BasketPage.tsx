import { useCallback, useEffect, useRef, useState } from 'react'
import type { SubmitEvent } from 'react'
import Header from '../components/layout/Header'
import RiskExplanation from '../components/risk/RiskExplanation'
import BasketCard from '../components/basket/BasketCard'
import SidePicker from '../components/basket/SidePicker'
import QuantityInput from '../components/deal/QuantityInput'
import { formatDv01 } from '../utils/format'
import { calculationError as formatCalculationError } from '../utils/calculationError'
import { getInstrumentDetails } from '../api/instruments'
import { calculateRisk } from '../api/riskCalculations'
import { useMobileLayout } from '../hooks/useMobileLayout'
import type { BasketItem, BasketState } from '../types/basket'
import type { Deal, DealSide } from '../types/deal'
import type { InstrumentDetails } from '../types/instrument'
import { isReady, normalizeIsin } from '../utils/basket'
import { isValidIsin } from '../utils/isin'
import { isValidQuantity } from '../utils/quantity'

interface BasketPageProps {
  state: BasketState
  onOpenHome: () => void
  onAdd: (deal: Deal, instrument: InstrumentDetails) => boolean
  onEdit: (id: string, change: Pick<Deal, 'side' | 'quantity'>) => void
  onRefresh: (id: string, instrument: InstrumentDetails) => void
  onRemove: (id: string) => { item: BasketItem; index: number } | null
  onRestore: (item: BasketItem, index: number) => void
  onClear: () => void
  beginCalculation: () => { version: number; items: BasketItem[] }
  applyFreshInstruments: (
    version: number,
    refreshed: Array<{ id: string; instrument: InstrumentDetails }>,
  ) => { version: number; items: BasketItem[] } | null
  finishCalculation: (
    version: number,
    ids: string[],
    result: Awaited<ReturnType<typeof calculateRisk>>,
  ) => boolean
}

const EDIT_REQUIRED_MESSAGE = 'Сохраните изменения или нажмите «Отмена»'

function BasketPage({
  state,
  onOpenHome,
  onAdd,
  onEdit,
  onRefresh,
  onRemove,
  onRestore,
  onClear,
  beginCalculation,
  applyFreshInstruments,
  finishCalculation,
}: BasketPageProps) {
  const mobile = useMobileLayout()
  const [isin, setIsin] = useState('')
  const [side, setSide] = useState<DealSide>('buy')
  const [quantity, setQuantity] = useState('1')
  const [searchIsin, setSearchIsin] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [addError, setAddError] = useState('')
  const [adding, setAdding] = useState(false)
  const [calculating, setCalculating] = useState(false)
  const [calculationError, setCalculationError] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [removed, setRemoved] = useState<Array<{ item: BasketItem; index: number }>>([])
  const [confirmClear, setConfirmClear] = useState(false)
  const cancelClearRef = useRef<HTMLButtonElement>(null)
  const confirmClearRef = useRef<HTMLButtonElement>(null)
  const calculationRun = useRef(0)
  const searchRef = useRef<HTMLDivElement>(null)
  const searchInputRef = useRef<HTMLInputElement>(null)
  const resultRef = useRef<HTMLDivElement>(null)
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())
  const ready = state.items.filter(isReady)
  const searchQuery = searchIsin.trim().toUpperCase()
  const visibleItems = state.items.filter((item) => item.deal.isin.includes(searchQuery))

  const closeSearch = useCallback(() => {
    setSearchOpen(false)
    setSearchIsin('')
  }, [])

  function discardEditForSearch() {
    setEditingId(null)
    setCalculationError((error) => (error === EDIT_REQUIRED_MESSAGE ? '' : error))
  }

  useEffect(() => {
    if (!searchOpen || searchQuery) return

    function onOutsideClick(event: MouseEvent) {
      if (event.target instanceof Node && !searchRef.current?.contains(event.target)) {
        closeSearch()
      }
    }

    document.addEventListener('click', onOutsideClick)
    return () => document.removeEventListener('click', onOutsideClick)
  }, [searchOpen, searchQuery, closeSearch])

  useEffect(
    () => () => {
      for (const timer of timers.current.values()) clearTimeout(timer)
    },
    [],
  )

  useEffect(() => {
    if (!confirmClear) return
    cancelClearRef.current?.focus()
    function onEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setConfirmClear(false)
      if (event.key === 'Tab') {
        if (event.shiftKey && document.activeElement === cancelClearRef.current) {
          event.preventDefault()
          confirmClearRef.current?.focus()
        } else if (!event.shiftKey && document.activeElement === confirmClearRef.current) {
          event.preventDefault()
          cancelClearRef.current?.focus()
        }
      }
    }
    document.addEventListener('keydown', onEscape)
    return () => document.removeEventListener('keydown', onEscape)
  }, [confirmClear])

  function clearBasket() {
    calculationRun.current += 1
    setCalculating(false)
    for (const timer of timers.current.values()) clearTimeout(timer)
    timers.current.clear()
    setRemoved([])
    closeSearch()
    setEditingId(null)
    setCalculationError('')
    onClear()
    setConfirmClear(false)
  }

  async function add(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalized = normalizeIsin(isin)
    if (!isValidIsin(normalized)) {
      setAddError('Введите корректный ISIN')
      return
    }
    if (!isValidQuantity(quantity)) {
      setAddError('Укажите положительное целое количество бумаг')
      return
    }
    if (state.items.some((item) => item.deal.isin === normalized)) {
      setAddError('Бумага с таким ISIN уже есть в корзине')
      return
    }
    setAdding(true)
    setAddError('')
    try {
      const instrument = await getInstrumentDetails(normalized)
      if (!instrument) {
        setAddError('Бумага не найдена')
        return
      }
      if (!onAdd({ isin: normalized, side, quantity: Number(quantity) }, instrument)) {
        setAddError('Бумага с таким ISIN уже есть в корзине')
        return
      }
      setIsin('')
      setQuantity('1')
      setSearchIsin('')
    } catch {
      setAddError('Не удалось загрузить бумагу. Повторите попытку')
    } finally {
      setAdding(false)
    }
  }

  function remove(id: string) {
    if (editingId === id) setEditingId(null)
    const entry = onRemove(id)
    if (!entry) return
    setRemoved((current) => [...current, entry])
    const timer = setTimeout(() => {
      setRemoved((current) => current.filter((value) => value.item.id !== id))
      timers.current.delete(id)
    }, 5000)
    timers.current.set(id, timer)
  }

  function undo(entry: { item: BasketItem; index: number }) {
    clearTimeout(timers.current.get(entry.item.id))
    timers.current.delete(entry.item.id)
    onRestore(entry.item, entry.index)
    setRemoved((current) => current.filter((value) => value.item.id !== entry.item.id))
  }

  function dismissRemoved(id: string) {
    clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setRemoved((current) => current.filter((value) => value.item.id !== id))
  }

  async function calculate() {
    if (editingId) {
      setCalculationError(EDIT_REQUIRED_MESSAGE)
      return
    }
    if (state.items.length === 0) return
    const snapshot = beginCalculation()
    const run = ++calculationRun.current
    let stage: 'refresh' | 'calculate' = 'refresh'
    setCalculating(true)
    setCalculationError('')
    try {
      const refreshed = await Promise.all(
        snapshot.items.map(async (item) => {
          const instrument = await getInstrumentDetails(item.deal.isin)
          if (!instrument) throw new Error('instrument_not_found')
          return { id: item.id, instrument }
        }),
      )
      if (run !== calculationRun.current) return
      const current = applyFreshInstruments(snapshot.version, refreshed)
      if (!current) {
        setCalculationError(
          'Корзина изменилась во время обновления данных. Запустите расчёт ещё раз',
        )
        return
      }
      const readyItems = current.items.filter(isReady)
      if (readyItems.length === 0) {
        setCalculationError('После обновления данных нет бумаг, готовых к расчёту')
        return
      }
      const ids = readyItems.map((item) => item.id)
      stage = 'calculate'
      const result = await calculateRisk(
        readyItems.map((item) => item.deal),
        readyItems.length < current.items.length,
      )
      if (run !== calculationRun.current) return
      if (!finishCalculation(current.version, ids, result)) {
        setCalculationError('Корзина изменилась во время расчёта. Запустите его ещё раз')
      } else {
        requestAnimationFrame(() => {
          if (run !== calculationRun.current) return
          resultRef.current?.scrollIntoView?.({
            behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
              ? 'instant'
              : 'smooth',
            block: 'start',
          })
        })
      }
    } catch (error) {
      if (run !== calculationRun.current) return
      setCalculationError(
        stage === 'refresh'
          ? 'Не удалось обновить данные всех бумаг. Расчёт не выполнен'
          : formatCalculationError(error),
      )
    } finally {
      if (run === calculationRun.current) setCalculating(false)
    }
  }

  return (
    <>
      <Header count={state.items.length} onOpenHome={onOpenHome} />
      <main
        className={`basket-page${state.items.length > 0 && !state.total ? ' basket-page--awaiting-result' : ''}`}
      >
        {import.meta.env.VITE_USE_MOCK_API === 'true' && (
          <p className="basket-page__notice" role="status">
            Демонстрационный режим: показаны тестовые данные и расчёты
          </p>
        )}
        <div className="basket-page__count-row">
          <p className="basket-page__count">Количество сделок в корзине: {state.items.length}</p>
          {state.items.length > 0 && (
            <button
              type="button"
              className="basket-page__clear"
              onClick={() => setConfirmClear(true)}
            >
              Очистить корзину
            </button>
          )}
        </div>
        {confirmClear && (
          <div className="basket-page__dialog-backdrop">
            <div
              className="basket-page__dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="clear-basket-title"
              aria-describedby="clear-basket-description"
            >
              <h2 id="clear-basket-title">Очистить корзину?</h2>
              <p id="clear-basket-description">Все сделки и результат расчёта будут удалены</p>
              <div className="basket-page__dialog-actions">
                <button ref={cancelClearRef} type="button" onClick={() => setConfirmClear(false)}>
                  Отмена
                </button>
                <button ref={confirmClearRef} type="button" onClick={clearBasket}>
                  Очистить
                </button>
              </div>
            </div>
          </div>
        )}
        {state.items.length > 0 && (
          <div
            ref={searchRef}
            className={`basket-page__search ${searchOpen ? 'basket-page__search--open' : ''}`}
          >
            <button
              type="button"
              className="basket-page__search-toggle"
              aria-label="Открыть поиск по ISIN"
              aria-expanded={searchOpen}
              onClick={() => {
                if (!searchOpen) discardEditForSearch()
                setSearchOpen(true)
                window.scrollTo({ top: 0, behavior: 'smooth' })
                requestAnimationFrame(() => searchInputRef.current?.focus({ preventScroll: true }))
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle cx="10.8" cy="10.8" r="6.8" stroke="currentColor" strokeWidth="2" />
                <path
                  d="m16 16 4.5 4.5"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
            </button>
            <input
              ref={searchInputRef}
              type="search"
              value={searchIsin}
              onChange={(event) => {
                discardEditForSearch()
                setSearchIsin(event.target.value.toUpperCase())
              }}
              placeholder="Поиск по ISIN в корзине"
              aria-label="Поиск по ISIN в корзине"
              tabIndex={searchOpen ? 0 : -1}
            />
            {searchOpen && (
              <button
                type="button"
                className="basket-page__search-close"
                aria-label="Закрыть поиск"
                onClick={closeSearch}
              >
                ×
              </button>
            )}
          </div>
        )}
        <form className="basket-add" onSubmit={add} noValidate>
          <h2>Добавить бумагу</h2>
          <div className="basket-form__field">
            <label htmlFor="basket-isin">ISIN</label>
            <input
              id="basket-isin"
              value={isin}
              disabled={adding}
              onChange={(event) => {
                setIsin(event.target.value.toUpperCase())
                setAddError('')
              }}
              maxLength={12}
              placeholder="RU000A100006"
            />
          </div>
          <div className="basket-form__field">
            <span className="basket-form__label">Направление</span>
            <SidePicker value={side} onChange={setSide} disabled={adding} />
          </div>
          <div className="basket-form__field">
            <label htmlFor="basket-quantity">Количество бумаг</label>
            <QuantityInput
              id="basket-quantity"
              value={quantity}
              onChange={setQuantity}
              disabled={adding}
            />
          </div>
          <button type="submit" disabled={adding}>
            {adding ? 'Загрузка...' : 'Добавить'}
          </button>
          {addError && (
            <p className="basket-form__error" role="alert">
              {addError}
            </p>
          )}
        </form>
        {state.items.length === 0 ? (
          <p>Корзина пуста. Добавьте бумагу для расчёта</p>
        ) : visibleItems.length === 0 ? (
          <p className="basket-page__no-results">Совпадений не найдено</p>
        ) : (
          <div className="basket-page__list">
            {visibleItems.map((item) => (
              <BasketCard
                key={item.id}
                item={item}
                onEdit={onEdit}
                onRefresh={onRefresh}
                onDelete={() => remove(item.id)}
                mobile={mobile}
                editing={editingId === item.id}
                editingOther={editingId !== null && editingId !== item.id}
                editWarning={
                  editingId === item.id && calculationError === EDIT_REQUIRED_MESSAGE
                    ? EDIT_REQUIRED_MESSAGE
                    : ''
                }
                onEditingChange={(editing) => {
                  setEditingId(editing ? item.id : null)
                  setCalculationError('')
                }}
              />
            ))}
          </div>
        )}
        {removed.length > 0 && (
          <div className="basket-page__undo-stack" aria-live="polite">
            {removed.map((entry) => (
              <div key={entry.item.id} className="basket-page__undo" role="status">
                <span>{entry.item.instrument.name} удалена из корзины</span>
                <button type="button" onClick={() => undo(entry)}>
                  Вернуть
                </button>
                <button
                  type="button"
                  className="basket-page__undo-close"
                  aria-label={`Закрыть уведомление об удалении ${entry.item.instrument.name}`}
                  onClick={() => dismissRemoved(entry.item.id)}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
        {state.items.length > 0 && ready.length < state.items.length && (
          <p className="basket-page__notice">
            К расчёту готовы {ready.length} из {state.items.length} позиций. Остальные не войдут в
            итог
          </p>
        )}
        <div className="basket-page__summary" ref={mobile ? resultRef : undefined}>
          <button
            type="button"
            className="basket-page__calculate-button"
            aria-label={calculating ? 'Обновление и расчёт...' : 'Рассчитать'}
            onClick={calculate}
            disabled={state.items.length === 0 || calculating}
          >
            <span>{calculating ? 'Обновление и расчёт...' : 'Рассчитать'}</span>
            {!calculating && <small aria-hidden="true">Данные бумаг обновятся автоматически</small>}
          </button>
          {state.total && (
            <div className="basket-page__total" ref={mobile ? undefined : resultRef}>
              <p>Итог: {formatDv01(state.total.value, mobile)}</p>
              <small>
                Сохранённый расчёт · Рассчитано {state.total.included} из {state.total.total}{' '}
                позиций · {new Date(state.total.calculatedAt).toLocaleString('ru-RU')}
              </small>
            </div>
          )}
          {calculationError && calculationError !== EDIT_REQUIRED_MESSAGE && (
            <p role="alert">{calculationError}</p>
          )}
          {state.total && (
            <section
              className="basket-page__explanation"
              aria-labelledby="basket-explanation-title"
            >
              <h2 id="basket-explanation-title">Объяснение результата</h2>
              <p>
                Объяснение относится к рассчитанным {state.total.included} из {state.total.total}{' '}
                позиций.
              </p>
              <RiskExplanation
                key={state.total.calculationId}
                calculationId={state.total.calculationId}
                totalDv01Rub={state.total.value}
                positionLabels={Object.fromEntries(
                  state.items
                    .filter((item) => item.positionResult)
                    .map((item) => [item.positionResult!.id, item.deal.isin]),
                )}
              />
            </section>
          )}
        </div>
      </main>
    </>
  )
}

export default BasketPage
