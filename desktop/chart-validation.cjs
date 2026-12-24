'use strict';
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const text = (value, max) => typeof value === 'string' && value.length <= max;
function validChartData(value) {
  if (record(value) && value.connectPoints !== undefined && typeof value.connectPoints !== 'boolean') return false;
  if (!record(value) || value.version !== 1 ||
    !['column','bar','line','area','pie','doughnut','scatter','radar'].includes(value.type) ||
    !['grouped','stacked','percent'].includes(value.variant) ||
    !text(value.title,200) || !text(value.xAxisTitle,120) || !text(value.yAxisTitle,120)) return false;
  if (!Array.isArray(value.categories) || value.categories.length < 1 || value.categories.length > 40 ||
    !value.categories.every(label => text(label,120))) return false;
  if (!Array.isArray(value.series) || value.series.length < 1 || value.series.length > 8 ||
    !value.series.every(series => record(series) && text(series.name,120) && Array.isArray(series.values) &&
      series.values.length === value.categories.length && series.values.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1e12))) return false;
  return ['showLegend','showGrid','showLabels'].every(key => typeof value[key] === 'boolean') &&
    Array.isArray(value.palette) && value.palette.length > 0 && value.palette.length <= 8 &&
    value.palette.every(color => typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color));
}
module.exports = { validChartData };
