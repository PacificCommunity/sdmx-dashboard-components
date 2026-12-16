import { parseDate, periodFrequency } from '../../utils/parseDate';
import type { ChartBuilder, AxisOption } from '../../utils/chartHelpers';
import type { SeriesOption } from 'echarts';
import type { SDMXDimension, SDMXObservation } from '../types';
import {
  applyHoverFocus,
  applySeriesLabels,
  buildCartesianGrid,
  buildCartesianTooltip,
  buildLegend,
  finalizeCartesianAxes,
  paletteColor,
  sortByDimension,
  sortSeriesValues,
} from '../../utils/chartHelpers';
import { SDMXRenderError } from '../../errors';

const DAY_FORMAT = '{yyyy}-{MM}-{dd}';

// axis label (and tooltip) format per SDMX frequency. Daily, business-day and
// weekly periods need the day: with year labels every tick of a short span
// reads the same year.
const TIME_LABEL_FORMATS: Record<string, string> = {
  A: '{yyyy}',
  S: '{MMM} {yyyy}',
  T: '{MMM} {yyyy}',
  Q: '{MMM} {yyyy}',
  M: '{MMM} {yyyy}',
  W: DAY_FORMAT,
  D: DAY_FORMAT,
  B: DAY_FORMAT,
};

// A category axis is ordered by the x dimension's code ids, compared
// numerically: census years and coded groups such as age bands carry their
// order in the id ('2' before '10'), while the response's order and an
// alphabetical sort of the names ('Under 15 years' after '65 years and over')
// are both arbitrary.
const compareCodes = new Intl.Collator(undefined, { numeric: true }).compare;

// the distinct x values of the rows (value names), in code order; a name the
// dimension does not list is compared as its own id
const orderCategories = (data: SDMXObservation[], xAxisConcept: string, xDimension: SDMXDimension | undefined): string[] => {
  const idByName = new Map((xDimension?.values ?? []).map((value) => [value.name, value.id]));
  const names = new Set<string>();
  data.forEach((row) => {
    const name = row[xAxisConcept];
    if (name !== undefined && name !== null) names.add(String(name));
  });
  return Array.from(names).sort((a, b) => compareCodes(idByName.get(a) ?? a, idByName.get(b) ?? b));
};

// a series' points in the axis' category order, so a point's position and
// its place along the line agree; a category the series lacks gets a null
// value, which ECharts draws as a gap
const categoryPoints = (serieData: SDMXObservation[], xAxisConcept: string, categories: string[]): (string | number | null)[][] => {
  const rowsByCategory = new Map<string, SDMXObservation[]>();
  serieData.forEach((row) => {
    const key = String(row[xAxisConcept]);
    const rows = rowsByCategory.get(key);
    if (rows) rows.push(row);
    else rowsByCategory.set(key, [row]);
  });
  return categories.flatMap((category) => {
    const rows = rowsByCategory.get(category);
    return rows ? rows.map((row) => [category, row.value]) : [[category, null]];
  });
};

// a series' points on the time axis, at the timestamp of each period
const timePoints = (serieData: SDMXObservation[]): (string | number | null)[][] => {
  const points: (string | number | null)[][] = sortByDimension(serieData, 'TIME_PERIOD').map((val: SDMXObservation) => {
    const period = val['TIME_PERIOD'];
    return [parseDate(period == null ? '' : String(period)) ?? period, val['value']];
  });
  // the period sort above compares years only; order within a year by
  // timestamp so weekly and daily lines do not zig-zag
  return points.sort((a, b) =>
    typeof a[0] === 'number' && typeof b[0] === 'number' ? a[0] - b[0] : 0);
};

export const buildLine: ChartBuilder = ({ config, numberLocale, datasets }) => {
  const series: SeriesOption[] = [];
  let xAxis: AxisOption = { type: 'category', data: [] };
  let timeAxisFormat: string | undefined;

  datasets.forEach(({ data, dimensions, annotations }) => {
    const xAxisConcept = config.xAxisConcept || 'TIME_PERIOD';
    const legendConcept = config.legend?.concept
      || dimensions.find((d) => d.id !== xAxisConcept)?.id;
    if (!legendConcept) {
      throw new SDMXRenderError('ERR_NO_SERIES_DIMENSION', `No other dimension than ${xAxisConcept} found`);
    }

    const serieDimensions = dimensions.find((d) => d.id === legendConcept);
    const isTimeAxis = xAxisConcept === 'TIME_PERIOD';
    const categories = isTimeAxis ? [] : orderCategories(data, xAxisConcept, dimensions.find((d) => d.id === xAxisConcept));

    if (isTimeAxis) {
      // FREQ is read guardedly: some dataflows have none, and then the
      // period format tells the frequency
      const freqDimension = dimensions.find((d) => d.id === 'FREQ');
      const firstPeriod = data.find((val) => val[xAxisConcept] !== undefined)?.[xAxisConcept];
      const frequency = freqDimension?.values?.[0]?.id
        ?? (firstPeriod !== undefined ? periodFrequency(String(firstPeriod)) : undefined);
      const dateFormat = frequency ? TIME_LABEL_FORMATS[frequency] : undefined;
      // an unknown frequency (hourly, say) keeps ECharts' auto-scaled labels;
      // its tooltips show the full date
      timeAxisFormat = dateFormat ?? DAY_FORMAT;
      // ECharts adds month and year boundary ticks between the regular ones
      // and keeps all labels of a narrow axis: hideOverlap drops the labels
      // that would overlap a label already shown
      xAxis = { type: 'time', axisLabel: dateFormat ? { formatter: dateFormat, hideOverlap: true } : { hideOverlap: true } };
    } else {
      xAxis = { type: 'category', data: categories, axisLabel: { interval: 0 } };
    }

    sortSeriesValues(serieDimensions.values, annotations, (a, b) => a.name.localeCompare(b.name))
      .forEach((serieDimension) => {
        const serieData = data.filter((val: SDMXObservation) => val[legendConcept] === serieDimension.name);
        if (serieData.length === 0) return;
        const points = isTimeAxis
          ? timePoints(serieData)
          : categoryPoints(serieData, xAxisConcept, categories);
        const color = paletteColor(config, legendConcept, serieDimension.id);
        series.push({
          type: 'line',
          name: serieDimension.name,
          data: points,
          itemStyle: color ? { color } : undefined,
          lineStyle: color ? { color } : undefined,
          // clicks on the line itself report a series-click
          triggerEvent: 'line',
        });
      });
  });

  const labeledSeries = applyHoverFocus(applySeriesLabels(series, config, numberLocale, 'line'));
  const axes = finalizeCartesianAxes(xAxis, { type: 'value' });

  return {
    series: labeledSeries,
    xAxis: axes.xAxis,
    yAxis: axes.yAxis,
    grid: buildCartesianGrid(config, labeledSeries),
    tooltip: buildCartesianTooltip(config, numberLocale, timeAxisFormat),
    legend: buildLegend(config),
  };
};
