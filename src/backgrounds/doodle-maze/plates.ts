// The finished drawings, each one SVG file built by code: the maze on squared paper, and the three
// towers on a clear sheet.
import {drawCells} from './iso';
import {MAZE_VIEW, buildSheet} from './maze';
import {sheet, squaredPaper, type Palette} from './pen';
import {drawTowers} from './towers';

export const mazePlate = (palette: Palette) => sheet(squaredPaper(palette.paper), drawCells(buildSheet(), MAZE_VIEW, palette));

export const towersPlate = (palette: Palette) => sheet('', drawTowers(palette));

export const plateUri = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
