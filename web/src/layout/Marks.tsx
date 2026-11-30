import { memo, useRef } from "react"
import type { Hub, Mark } from "../forms/form.ts"
import type { MapLayout } from "../forms/mapLayout.ts"
import { RULE_CLASS, captionIn, fittedAttributes, labelAttributes, nameAttributes, roomAttributes, type MapMark, type RoomMark } from "./markAttributes.ts"
import { transitionOf, type Motion } from "./staging.ts"

type Props = { marks: readonly Mark[]; scale: number; motion: Motion }

export function Marks({ marks, scale, motion }: Props) {
  const room = marks.find((mark): mark is RoomMark => mark.kind === "room") ?? null
  const lastRoom = useRef(room)
  if (room) lastRoom.current = room
  const drawnRoom = room ?? lastRoom.current
  const map = marks.find((mark): mark is MapMark => mark.kind === "map") ?? null
  const lastMap = useRef(map)
  if (map) lastMap.current = map
  const drawnMap = map ?? lastMap.current
  const axes = marks.filter(mark => mark.kind !== "room" && mark.kind !== "map")
  const drawn = drawnRoom && roomAttributes(drawnRoom, scale)
  const mapped = drawnMap && fittedAttributes(drawnMap.fit, scale)
  return (
    <>
      {drawnMap && mapped && (
        <g className={map ? "map" : "map hidden"} transform={mapped.outer}>
          <g className="map-fit" style={{ transform: mapped.fit, ...transitionOf(motion) }}>
            <g transform={mapped.background}>
              <MapDrawing layout={drawnMap.layout} />
              {drawnMap.empty.map(({ x, y }) => (
                <circle key={`${x} ${y}`} className="map-empty" cx={x} cy={y} r={drawnMap.layout.radius} />
              ))}
              {drawnMap.layout.texts.map(({ at, text, kind }) => (
                <text key={`${kind} ${text}`} className={`map-${kind}`} x={at.x} y={at.y} dominantBaseline={kind === "title" ? "hanging" : "central"} style={{ fontSize: drawnMap.textSize }}>
                  {text}
                </text>
              ))}
            </g>
          </g>
        </g>
      )}
      {drawnRoom && drawn && (
        <g className={room ? "room" : "room hidden"} transform={drawn.outer}>
          <g className="room-fit" style={{ transform: drawn.fit, ...transitionOf(motion) }}>
            <g className="hemicycle-background" transform={drawn.background} dangerouslySetInnerHTML={{ __html: drawnRoom.room }} />
            {drawnRoom.empty.map(seat => (
              <circle key={seat.number} className="empty-seat" {...drawn.seat(seat)} />
            ))}
          </g>
        </g>
      )}
      {axes.length > 0 && <g className="chart-axes">{axes.map(MarkShape)}</g>}
    </>
  )
}

function MarkShape(mark: Mark, index: number) {
  switch (mark.kind) {
    case "room":
    case "map":
      return null
    case "rule":
      return (
        <line
          key={index}
          className={RULE_CLASS[mark.tone]}
          x1={mark.from.x}
          x2={mark.to.x}
          y1={mark.from.y}
          y2={mark.to.y}
        />
      )
    case "tick":
      return (
        <text key={index} x={mark.at.x} y={mark.at.y} textAnchor="end" dominantBaseline="middle" style={{ fontSize: mark.size }}>
          {mark.text}
        </text>
      )
    case "label":
      return <Label key={index} mark={mark} />
  }
}

function Label({ mark }: { mark: Extract<Mark, { kind: "label" }> }) {
  const { at, count, text, title, size, lay } = mark
  const name = nameAttributes(at, lay)
  return (
    <text x={at.x} y={at.y} {...labelAttributes(at, lay)} style={{ fontSize: size }}>
      <title>{title}</title>
      <tspan className="chart-count">{count}</tspan>
      {name ? <tspan {...name}>{text}</tspan> : ` ${text}`}
    </text>
  )
}

const MapDrawing = memo(function MapDrawing({ layout: { frames, land, borders, zoomed } }: { layout: MapLayout }) {
  return (
    <>
      {frames.map(({ left, top, right, bottom }) => (
        <rect key={`${left} ${top}`} className="map-frame" x={left} y={top} width={right - left} height={bottom - top} rx={8} />
      ))}
      <path className="map-land" d={land} />
      <path className="map-borders" d={borders} />
      {zoomed && <rect className="map-zoomed" x={zoomed.left} y={zoomed.top} width={zoomed.right - zoomed.left} height={zoomed.bottom - zoomed.top} rx={4} />}
    </>
  )
})

export function HubCaption({ hub, text }: { hub: Hub; text: string }) {
  const { at, size } = captionIn(hub, text)
  return (
    <text className="hub-caption" x={at.x} y={at.y} textAnchor="middle" dominantBaseline="central" style={{ fontSize: size }}>
      {text}
    </text>
  )
}
