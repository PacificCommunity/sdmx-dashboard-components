import type { SDMXDimension } from '../types';

// The map's title, legend and tooltip live in OpenLayers controls outside
// React, so they are written through the DOM. Every string they show comes
// from the dashboard config or from the provider's data, so it is written as
// text: a label containing markup must display, never run.

export type MapTooltipRow = { name: string, value: string }

export type MapValueRange = { min: number, max: number }

/**
 * The legend: the value range either side of the colour scheme preview,
 * followed by the indicator name.
 * @param element the legend item element
 * @param range the range of the joined values, null when none is numeric
 * @param previewSrc the colour scheme preview image (a data URL)
 * @param indicatorName the legend concept's value, from the data
 */
export const writeMapLegend = (element: Element, range: MapValueRange | null, previewSrc: string, indicatorName: string) => {
  if (!range) {
    element.replaceChildren()
    return
  }
  const preview = document.createElement('img')
  preview.src = previewSrc
  element.replaceChildren(
    `${Math.floor(range.min).toLocaleString()} `,
    preview,
    ` ${Math.ceil(range.max).toLocaleString()} ${indicatorName}`
  )
}

/**
 * One row per dimension the feature's observation carries a value for.
 * @param dimensions dimension structures from SDMXParser.getDimensions()
 * @param row the observation joined to the feature, if any
 */
export const mapTooltipRows = (dimensions: SDMXDimension[], row: Record<string, unknown> | null | undefined): MapTooltipRow[] =>
  dimensions.flatMap((dimension) => {
    const value = row?.[dimension.id]
    if (value === undefined || value === null || value === '') {
      return []
    }
    return [{ name: dimension.name, value: String(value) }]
  })

/**
 * The tooltip: the feature's value and unit as its header, its dimensions
 * as a two-column table below.
 */
export const writeMapTooltip = (header: Element, content: Element, valueLine: string, rows: MapTooltipRow[], tableClassName: string) => {
  header.textContent = valueLine
  const table = document.createElement('table')
  table.className = tableClassName
  const body = table.createTBody()
  rows.forEach(({ name, value }) => {
    const tableRow = body.insertRow()
    tableRow.insertCell().textContent = name
    tableRow.insertCell().textContent = value
  })
  content.replaceChildren(table)
}
