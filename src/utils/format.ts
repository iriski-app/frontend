const numberFormatter = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 4 })

export function formatNumber(value: number): string {
  return numberFormatter.format(value)
}

export function formatDv01(value: number, mobile: boolean): string {
  const sign = value > 0 || (!mobile && value === 0) ? '+' : ''
  return `${sign}${formatNumber(value)} ${mobile ? '₽/б. п.' : '₽/bp'}`
}
