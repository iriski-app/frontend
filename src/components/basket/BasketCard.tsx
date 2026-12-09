import { useState } from 'react'
import { getInstrumentDetails } from '../../api/instruments'
import type { BasketItem } from '../../types/basket'
import type { Deal } from '../../types/deal'
import type { InstrumentDetails } from '../../types/instrument'
import { isReady } from '../../utils/basket'
import { formatDv01, formatNumber } from '../../utils/format'
import { formatInstrumentMarketData, missingParameters } from '../../utils/instrument'
import { isValidQuantity } from '../../utils/quantity'
import QuantityInput from '../deal/QuantityInput'
import CalculationDetails from '../risk/CalculationDetails'
import SidePicker from './SidePicker'

function missingReason(item: BasketItem): string | null {
  if (!isReady(item)) {
    return `Расчёт недоступен: ${missingParameters(item.instrument)}`
  }
  return null
}

function formatMetric(value: number | null): string | null {
  return value === null ? null : formatNumber(value)
}

export default function BasketCard({
  item,
  onEdit,
  onRefresh,
  onDelete,
  editing,
  editingOther,
  editWarning,
  mobile,
  onEditingChange,
}: {
  item: BasketItem
  onEdit: (id: string, change: Pick<Deal, 'side' | 'quantity'>) => void
  onRefresh: (id: string, instrument: InstrumentDetails) => void
  onDelete: () => void
  editing: boolean
  editingOther: boolean
  editWarning: string
  mobile: boolean
  onEditingChange: (editing: boolean) => void
}) {
  const [side, setSide] = useState(item.deal.side)
  const [quantity, setQuantity] = useState(String(item.deal.quantity))
  const [refreshing, setRefreshing] = useState(false)
  const [refreshError, setRefreshError] = useState('')
  const details = item.instrument
  const validQuantity = isValidQuantity(quantity)
  const quantityId = `quantity-${item.id}`
  const reason = missingReason(item)
  const position = reason ? null : item.positionResult
  const dv01 = position?.dv01
  const duration = position?.duration_mod ?? details.duration_mod
  const durationEstimated = position?.duration_mod != null && position.duration_estimate
  const calculationDate = position?.market_date
  const hasDifferentCalculationDate =
    calculationDate && calculationDate.slice(0, 10) !== details.trade_date?.slice(0, 10)
  const canEstimate = details.calculation_status === 'estimate_possible' && !reason
  const usedEstimate = position?.duration_estimate || position?.convexity_estimate
  const reviewRequired =
    position?.duration_estimate?.review_required || position?.convexity_estimate?.review_required

  function startEditing() {
    setSide(item.deal.side)
    setQuantity(String(item.deal.quantity))
    onEditingChange(true)
  }

  function save() {
    if (!validQuantity) return
    onEdit(item.id, { side, quantity: Number(quantity) })
    onEditingChange(false)
  }

  async function refresh() {
    setRefreshing(true)
    setRefreshError('')
    try {
      const updated = await getInstrumentDetails(item.deal.isin)
      if (!updated) throw new Error('instrument_not_found')
      onRefresh(item.id, updated)
    } catch {
      setRefreshError('Не удалось обновить данные бумаги')
    } finally {
      setRefreshing(false)
    }
  }

  const editButton = (
    <button
      type="button"
      className="basket-card__edit-button"
      aria-label={`Редактировать ${details.name}`}
      onClick={startEditing}
      disabled={editing || editingOther}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
        <path
          d="m4 20 4.5-1 10.7-10.7a2 2 0 0 0-2.8-2.8L5.7 16.2 4 20Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="m14.8 6.8 2.8 2.8" stroke="currentColor" strokeWidth="2" />
      </svg>
    </button>
  )
  const tradeParameters = editing ? (
    <div className="basket-card__edit">
      <div className="basket-form__field">
        <label htmlFor={quantityId}>Количество бумаг</label>
        <QuantityInput
          id={quantityId}
          value={quantity}
          onChange={setQuantity}
          labelSuffix={`для ${item.instrument.name}`}
          invalid={!validQuantity}
        />
      </div>
      <div className="basket-form__field">
        <span className="basket-form__label">Направление:</span>
        <SidePicker value={side} onChange={setSide} />
      </div>
      <div className="basket-card__edit-actions">
        <button type="button" disabled={!validQuantity} onClick={save}>
          Сохранить
        </button>
        <button type="button" onClick={() => onEditingChange(false)}>
          Отмена
        </button>
      </div>
      {!validQuantity && (
        <p className="basket-form__error" role="alert">
          Укажите положительное целое число
        </p>
      )}
    </div>
  ) : (
    <p className="basket-card__deal">
      {item.deal.side === 'buy' ? 'Покупка' : 'Продажа'} · {item.deal.quantity} бумаг
    </p>
  )

  const market = formatInstrumentMarketData(details)
  const fields: Array<[string, string | null]> = [
    ['Эмитент', details.issuer_name],
    ['Цена бумаги', market.price],
    ['Тип бумаги', details.instrument_type],
    ['Дата погашения', details.maturity_date],
    ['Источник рыночных данных', details.source],
    ['Дата торгов', details.trade_date],
    ['Валюта', details.currency],
    [
      'Номинал',
      details.face_value === null
        ? null
        : `${formatNumber(details.face_value)} ${details.currency ?? ''}`,
    ],
    ['Тип купона', details.coupon_type],
    ['Частота купона', formatMetric(details.coupon_freq)],
    ['Купонная ставка', formatMetric(details.coupon_rate)],
    ['Тип цены', details.price_type],
    ['Накопленный купонный доход', market.accruedInterest],
    ['Модифицированная дюрация', formatMetric(details.duration_mod)],
    ['Выпуклость', formatMetric(details.convexity)],
    ['Доходность к погашению', formatMetric(details.ytm)],
    ['Данные загружены', market.loadedAt],
  ]
  const instrumentDetails = (
    <dl className="basket-card__details">
      {fields.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value || 'Нет данных'}</dd>
        </div>
      ))}
    </dl>
  )
  const refreshButton = (
    <button
      type="button"
      className={`basket-card__refresh ${refreshing ? 'basket-card__refresh--loading' : ''}`}
      onClick={refresh}
      disabled={refreshing}
    >
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M20 11a8 8 0 1 0-2.4 6.6"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path
          d="M20 5v6h-6"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>{refreshing ? 'Обновляем…' : 'Обновить данные'}</span>
    </button>
  )
  const refreshErrorMessage = refreshError && <p role="alert">{refreshError}</p>
  const editAlert = editWarning && (
    <p className="basket-card__edit-warning" role="alert">
      {editWarning}
    </p>
  )
  const positionResult = dv01 != null && (
    <p className={`basket-card__result ${dv01 < 0 ? 'basket-card__result--negative' : ''}`}>
      {mobile ? 'DV01:' : 'Результат:'} {formatDv01(dv01, mobile)}
      {!mobile && hasDifferentCalculationDate && (
        <small className="basket-card__result-date">Расчёт по данным от {calculationDate}</small>
      )}
    </p>
  )
  const calculationDetails = position && (
    <CalculationDetails position={position} showReviewWarning={!mobile} />
  )

  return (
    <article className="basket-card" aria-label={details.name}>
      <div className="basket-card__top">
        <div className="basket-card__heading">
          <h2>{details.name}</h2>
          {mobile && editButton}
          <button
            type="button"
            className="basket-card__delete-button"
            aria-label={`Удалить ${details.name}`}
            onClick={onDelete}
          >
            <img src="/trash.svg" alt="" />
          </button>
        </div>
        <span>{item.deal.isin}</span>
      </div>
      {!mobile && (
        <>
          <div className="basket-card__parameters">
            {tradeParameters}
            {!editing && editButton}
          </div>
          {editAlert}
          {instrumentDetails}
          <div className="basket-card__calculation-row">
            {refreshButton}
            {positionResult}
          </div>
          {refreshErrorMessage}
          {calculationDetails}
        </>
      )}
      {mobile && (
        <div className="basket-card__trade-row">
          {tradeParameters}
          {positionResult}
        </div>
      )}
      {mobile && (
        <p className="basket-card__metric">
          Мод. дюрация: {duration == null ? 'нет данных' : formatNumber(duration)}
          {durationEstimated && ' · оценка ML'}
        </p>
      )}
      {canEstimate && (!mobile || dv01 == null) && (
        <p className="basket-card__warning" role="status">
          Возможен расчёт с оценкой ML. Недостающие метрики будут восстановлены моделью, если оценка
          доступна.
        </p>
      )}
      {mobile && !reason && !canEstimate && dv01 == null && (
        <p className="basket-card__status">Готово к расчёту</p>
      )}
      {mobile && reviewRequired && (
        <p className="basket-card__warning" role="status">
          Оценка требует проверки специалистом
        </p>
      )}
      {mobile && usedEstimate && !reviewRequired && (
        <p className="basket-card__status">В расчёте использована оценка ML</p>
      )}
      {reason && (
        <p className="basket-card__warning" role="status">
          {reason}
        </p>
      )}
      {mobile && editAlert}
      {mobile && (
        <>
          <details className="basket-card__disclosure">
            <summary>Подробнее</summary>
            {instrumentDetails}
            {refreshButton}
            {hasDifferentCalculationDate && <p>Расчёт по данным от {calculationDate}</p>}
            {calculationDetails}
          </details>
          {refreshErrorMessage}
        </>
      )}
    </article>
  )
}
