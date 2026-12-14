// Charts live here, built on d3-shape and the shared palette, tooltip and layout helpers.
// Pages use this entry point; never draw ad-hoc SVG charts or import chart libraries.
export {usePalette} from './palette';
export {AreaChart, Spark, Donut, Legend, type Series} from './Charts';
export {FactStrip, type ChartFact} from './FactStrip';
export {LegendItem} from './LegendItem';
export {Beeswarm, type SwarmPoint} from './Beeswarm';
export {Waffle} from './Waffle';
export {MarkerPlot} from './MarkerPlot';
export {Heatmap} from './Heatmap';
export {Bars, type BarColumn} from './Bars';
export {Scatter, ScatterLegend} from './Scatter';
export {NumberTable, type NumberRow} from './NumberTable';
export {SeriesArea, SeriesLine, SeriesBars, SeriesTable, ShareDonut, ShareWaffle, ShareBars, ShareList, NodeList, NodeMarkers} from './views';
export type {SeriesData, ShareData, ShareRow, NodeData, NodePoint} from './views';
