import { type BBox, type OnSegment, type Polygon, type Position, type Ring, nearestOnSegment, padBox, simplifyLine } from "./geometry.ts";

const GRID_DEGREES = 0.002;

export type Region = { readonly polygons: readonly Polygon[]; readonly toleranceMeters: number };

type Line = { ring: Ring; readonly toleranceMeters: number };
type Grid<T> = Map<string, T[]>;
type Insert = OnSegment & { readonly position: Position };
type Edge = { readonly from: Position; readonly to: Position; readonly inserts: Insert[] };
type Share = { readonly lines: Set<Line>; meters: number };
type SharedEdge = { readonly from: Position; readonly to: Position; readonly share: Share };
type Arc = { readonly lines: Set<Line>; readonly meters: number; readonly positions: Position[]; readonly first: SharedEdge; last: SharedEdge };

const keyOf = ([lon, lat]: Position): string => `${lon} ${lat}`;

const directedKey = (from: Position, to: Position): string => `${keyOf(from)}>${keyOf(to)}`;

const sameLines = (a: Set<Line>, b: Set<Line>): boolean => a.size === b.size && [...a].every((line) => b.has(line));

function addToGrid<T>(grid: Grid<T>, [west, south, east, north]: BBox, value: T): void {
  for (let x = Math.floor(west / GRID_DEGREES); x <= Math.floor(east / GRID_DEGREES); x++) {
    for (let y = Math.floor(south / GRID_DEGREES); y <= Math.floor(north / GRID_DEGREES); y++) {
      const cell = grid.get(`${x} ${y}`);
      if (cell === undefined) grid.set(`${x} ${y}`, [value]);
      else cell.push(value);
    }
  }
}

const nearInGrid = <T>(grid: Grid<T>, [lon, lat]: Position): readonly T[] | undefined =>
  grid.get(`${Math.floor(lon / GRID_DEGREES)} ${Math.floor(lat / GRID_DEGREES)}`);

function withoutRepeatsNorSpikes(ring: Ring): Ring {
  const kept: Position[] = [];
  for (const position of ring) {
    const [last, beforeLast] = [kept.at(-1), kept.at(-2)];
    if (last !== undefined && keyOf(last) === keyOf(position)) continue;
    if (beforeLast !== undefined && keyOf(beforeLast) === keyOf(position)) kept.pop();
    else kept.push(position);
  }
  return kept;
}

function edgesOf(ring: Ring): Edge[] {
  const edges: Edge[] = [];
  let previous: Position | undefined;
  for (const current of ring) {
    if (previous !== undefined) edges.push({ from: previous, to: current, inserts: [] });
    previous = current;
  }
  return edges;
}

function snapVertices(lines: readonly Line[], meters: number): void {
  const anchors: Grid<Position> = new Map();
  const anchorOf = (position: Position): Position => {
    const anchor = nearInGrid(anchors, position)?.find((near) => nearestOnSegment(position, near, near).meters <= meters);
    if (anchor !== undefined) return anchor;
    addToGrid(anchors, padBox([position[0], position[1], position[0], position[1]], meters), position);
    return position;
  };
  for (const line of lines) line.ring = withoutRepeatsNorSpikes(line.ring.map(anchorOf));
}

function insertNearbyVertices(lines: readonly Line[], meters: number): void {
  const lined = lines.map((line) => ({ line, edges: edgesOf(line.ring) }));
  const grid: Grid<Edge> = new Map();
  for (const edge of lined.flatMap(({ edges }) => edges)) {
    const [[x0, y0], [x1, y1]] = [edge.from, edge.to];
    addToGrid(grid, padBox([Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)], meters), edge);
  }
  for (const { line } of lined) {
    for (const position of line.ring) {
      nearInGrid(grid, position)?.forEach((edge) => {
        const onEdge = nearestOnSegment(position, edge.from, edge.to);
        if (onEdge.meters <= meters) edge.inserts.push({ ...onEdge, position });
      });
    }
  }
  for (const { line, edges } of lined) {
    line.ring = withoutRepeatsNorSpikes(
      line.ring.flatMap((position, k) => [position, ...(edges[k]?.inserts ?? []).toSorted((a, b) => a.t - b.t).map((insert) => insert.position)]),
    );
  }
}

function sharedEdges(lines: readonly Line[]): [Line, SharedEdge[]][] {
  const shares = new Map<string, Share>();
  return lines.map((line) => [
    line,
    edgesOf(line.ring).map(({ from, to }): SharedEdge => {
      const share = shares.get(directedKey(to, from)) ?? shares.get(directedKey(from, to)) ?? { lines: new Set(), meters: Infinity };
      shares.set(directedKey(from, to), share);
      share.lines.add(line);
      share.meters = Math.min(share.meters, line.toleranceMeters);
      return { from, to, share };
    }),
  ]);
}

function arcsFrom(edges: readonly SharedEdge[]): Arc[] {
  const arcs: Arc[] = [];
  for (const edge of edges) {
    const current = arcs.at(-1);
    if (current !== undefined && sameLines(current.lines, edge.share.lines)) {
      current.positions.push(edge.to);
      current.last = edge;
    } else arcs.push({ lines: edge.share.lines, meters: edge.share.meters, positions: [edge.from, edge.to], first: edge, last: edge });
  }
  return arcs;
}

function simplifyArcs(lines: readonly Line[]): void {
  const simplified = new Map<string, readonly Position[]>();
  const simplifyArc = ({ positions, meters, first, last }: Arc): readonly Position[] => {
    const simple = simplified.get(directedKey(last.to, last.from))?.toReversed() ?? simplifyLine(positions, meters);
    simplified.set(directedKey(first.from, first.to), simple);
    return simple;
  };
  for (const [line, edges] of sharedEdges(lines)) {
    if (edges.length === 0) continue;
    const lastEdge = edges.reduce((_, edge) => edge);
    const splitAt = edges.findIndex((edge, k) => !sameLines(edge.share.lines, (edges[k - 1] ?? lastEdge).share.lines));
    const keys = edges.map((edge) => keyOf(edge.from));
    const [lowest] = keys.toSorted();
    const start = splitAt >= 0 ? splitAt : keys.findIndex((key) => key === lowest);
    const arcs = arcsFrom([...edges.slice(start), ...edges.slice(0, start)]);
    line.ring = arcs.map(simplifyArc).flatMap((arc, k) => (k === 0 ? arc : arc.slice(1)));
  }
}

export function simplifyRegions<R extends Region>(regions: readonly R[], snapMeters: number): R[] {
  const lines: Line[] = [];
  const line = (ring: Ring, toleranceMeters: number): Line => {
    const created = { ring, toleranceMeters };
    lines.push(created);
    return created;
  };
  const shapes = regions.map((region) => ({
    region,
    polygons: region.polygons.map(({ outer, holes }) => ({
      outer: line(outer, region.toleranceMeters),
      holes: holes.map((hole) => line(hole, region.toleranceMeters)),
    })),
  }));
  snapVertices(lines, snapMeters);
  insertNearbyVertices(lines, snapMeters);
  simplifyArcs(lines);
  return shapes.map(({ region, polygons }) => ({
    ...region,
    polygons: polygons.map(({ outer, holes }) => ({ outer: outer.ring, holes: holes.map((hole) => hole.ring) })),
  }));
}
